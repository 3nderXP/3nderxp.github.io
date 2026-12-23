/**
 * Ladeira synthwave (assets/js/terrain.js) desenhada na placa de vídeo, com a mesma fórmula e
 * as mesmas cores da versão em canvas 2D.
 *
 * Cada linha é uma faixa que acompanha o relevo: em cima o traço e o brilho, embaixo a cor de
 * fundo que esconde as linhas de trás. A faixa só desce o bastante pra encostar nas da frente
 * (a da base vai até o fim), em vez de repintar tudo até embaixo 22 vezes.
 */

const POINTS = 128
// Folga acima da crista, em px CSS: cabe o brilho mais largo mesmo na parte íngreme
const ABOVE = 14
// Quanto cada linha cobre pra baixo, em fração da altura
const COVER = .2

const RIDGE_VERTEX = `
precision highp float;

attribute vec3 vertex;      // x (0 a 1), linha, lado (0 em cima, 1 embaixo)

uniform vec2 size;          // px CSS
uniform float time;
uniform float lines;

varying float offset;       // distância vertical até a crista, em px CSS
varying float slant;        // cosseno da inclinação: vira distância perpendicular
varying float depth;

float ridge(float x, float line, float d){
    float s = clamp((x + 0.1) / 1.1, 0.0, 1.0);
    float slope = 0.12 + 0.88 * pow(s * s * (3.0 - 2.0 * s), 1.5);
    float wave = sin(x * 9.0 + time * 1.2 + line * 0.55) * 0.05
               + sin(x * 3.5 - time * 0.7 + line * 0.3) * 0.04;
    return size.y * (0.98 - d * 0.5 - (0.55 - d * 0.25) * slope * (1.0 + wave) - wave * 0.04);
}

void main(){
    float x = vertex.x;
    float line = vertex.y;

    depth = line / (lines - 1.0);

    float y = ridge(x, line, depth);
    float rise = (ridge(x + 0.002, line, depth) - ridge(x - 0.002, line, depth)) / (0.004 * size.x);
    float below = line < 0.5 ? size.y : size.y * ${COVER.toFixed(2)};

    slant = 1.0 / sqrt(1.0 + rise * rise);
    offset = mix(-${ABOVE.toFixed(1)}, below, vertex.z);
    gl_Position = vec4(x * 2.0 - 1.0, 1.0 - (y + offset) / size.y * 2.0, 0.0, 1.0);
}
`

const RIDGE_FRAGMENT = `
precision highp float;

uniform float ratio;        // pixels do canvas por px CSS
uniform vec3 near;
uniform vec3 far;
uniform vec3 background;

varying float offset;
varying float slant;
varying float depth;

// Fração do pixel coberta por um traço desta largura
float stroke(float distance, float width){
    return clamp((width * 0.5 - distance) * ratio + 0.5, 0.0, min(1.0, width * ratio));
}

void main(){
    float signedDistance = offset * slant;
    float distance = abs(signedDistance);
    float width = 1.6 - depth * 0.8;
    float alpha = 1.0 - depth * 0.55;
    vec3 color = mix(near, far, depth);

    float body = clamp(signedDistance * ratio + 0.5, 0.0, 1.0);
    float glow = stroke(distance, width * 5.0) * alpha * 0.22;
    float line = stroke(distance, width) * alpha;

    vec4 pixel = vec4(background, 1.0) * body;
    pixel = vec4(color, 1.0) * glow + pixel * (1.0 - glow);
    pixel = vec4(color, 1.0) * line + pixel * (1.0 - line);

    gl_FragColor = pixel;
}
`

const QUAD_VERTEX = `
attribute vec2 corner;
uniform vec4 box;           // x, y, largura, altura (0 a 1, a partir do topo)
varying vec2 uv;
void main(){
    uv = corner;
    vec2 p = box.xy + corner * box.zw;
    gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}
`

const SUN_FRAGMENT = `
precision mediump float;
uniform sampler2D image;
varying vec2 uv;
void main(){ gl_FragColor = texture2D(image, uv); }
`

// Some suavemente nas bordas esquerda, de cima e de baixo
const FADE_FRAGMENT = `
precision highp float;
varying vec2 uv;
void main(){
    float fade = min(uv.x / 0.08, 1.0) * min(uv.y / 0.04, 1.0) * min((1.0 - uv.y) / 0.15, 1.0);
    gl_FragColor = vec4(0.0, 0.0, 0.0, fade);
}
`

/**
 * Sem placa de vídeo o navegador emula o WebGL no processador, mais lento que o canvas 2D.
 * Confere num canvas à parte: o que já virou WebGL não aceita mais contexto 2D.
 */
const isAccelerated = () => {

    const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true })

    if(!gl) return false

    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))

    gl.getExtension('WEBGL_lose_context')?.loseContext()

    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)

}

const createProgram = (gl, vertex, fragment) => {

    const program = gl.createProgram()

    ;[[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, source]) => {

        const shader = gl.createShader(type)

        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        gl.attachShader(program, shader)

    })

    gl.linkProgram(program)

    if(!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))

    return program

}

const createBuffer = (gl, target, data) => {

    const buffer = gl.createBuffer()

    gl.bindBuffer(target, buffer)
    gl.bufferData(target, data, gl.STATIC_DRAW)

    return buffer

}

/** Malha de todas as linhas, da mais distante pra mais próxima (a ordem em que se cobrem) */
const buildMesh = (lines) => {

    const vertices = []
    const indices = []

    for(let line = lines - 1; line >= 0; line--){

        for(let point = 0; point <= POINTS; point++){

            const first = vertices.length / 3

            vertices.push(point / POINTS, line, 0, point / POINTS, line, 1)

            if(point < POINTS) indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)

        }

    }

    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) }

}

/**
 * Devolve { resize, draw } ou null quando não há WebGL acelerado.
 * near, far e background: [r, g, b] de 0 a 255.
 */
const create = (canvas, { lines, near, far, background }) => {

    if(!isAccelerated()) return null

    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false })

    if(!gl) return null

    const ridge = createProgram(gl, RIDGE_VERTEX, RIDGE_FRAGMENT)
    const sunProgram = createProgram(gl, QUAD_VERTEX, SUN_FRAGMENT)
    const fade = createProgram(gl, QUAD_VERTEX, FADE_FRAGMENT)

    const mesh = buildMesh(lines)
    const meshBuffer = createBuffer(gl, gl.ARRAY_BUFFER, mesh.vertices)
    const quadBuffer = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]))

    createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, mesh.indices)

    const vertex = gl.getAttribLocation(ridge, 'vertex')
    const uniforms = Object.fromEntries(['size', 'time', 'ratio'].map(name => [name, gl.getUniformLocation(ridge, name)]))
    const setColor = (name, rgb) => gl.uniform3fv(gl.getUniformLocation(ridge, name), rgb.map(channel => channel / 255))

    gl.useProgram(ridge)
    gl.uniform1f(gl.getUniformLocation(ridge, 'lines'), lines)
    setColor('near', near)
    setColor('far', far)
    setColor('background', background)

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

    gl.enable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)

    const drawQuad = (program, box) => {

        const corner = gl.getAttribLocation(program, 'corner')

        gl.useProgram(program)
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
        gl.enableVertexAttribArray(corner)
        gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
        gl.uniform4fv(gl.getUniformLocation(program, 'box'), box)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    }

    let width = 0
    let height = 0

    const resize = (view) => {

        width = view.width
        height = view.height

        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.useProgram(ridge)
        gl.uniform2f(uniforms.size, width, height)
        gl.uniform1f(uniforms.ratio, view.ratio)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, view.sun.image)

    }

    const draw = (t, sun) => {

        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

        drawQuad(sunProgram, [sun.x / width, sun.y / height, sun.size / width, sun.size / height])

        gl.useProgram(ridge)
        gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer)
        gl.enableVertexAttribArray(vertex)
        gl.vertexAttribPointer(vertex, 3, gl.FLOAT, false, 0, 0)
        gl.uniform1f(uniforms.time, t)
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0)

        // Multiplica o que já está desenhado pelo esmaecimento das bordas
        gl.blendFunc(gl.ZERO, gl.SRC_ALPHA)
        drawQuad(fade, [0, 0, 1, 1])

    }

    return { resize, draw }

}

export default {
    create,
}
