/**
 * Chão synthwave infinito em WebGL, do tamanho exato do container.
 *
 * A grade é calculada por pixel na placa de vídeo: pra cada ponto da tela o shader desfaz a
 * perspectiva, acha a posição no chão e mede quanto de linha cai dentro daquele pixel (grade
 * filtrada). Linha distante, mais fina que 1px, vira um brilho proporcional em vez de
 * pontilhado, então nada pisca enquanto o chão anda.
 *
 * Mesma projeção do chão em CSS (perspective 300px com origem no meio do topo, plano deitado
 * 75°), que continua de reserva quando não há WebGL. Lê do CSS do container: --grid-size,
 * --grid-line e --grid-color.
 */

import Perf from './perf.js'
import Beat from './beat.js'

const PERSPECTIVE = 300
const ANGLE = 75 * Math.PI / 180
// Um quadrado da grade a cada 1,2s, como a animação em CSS
const SECONDS_PER_CELL = 1.2

let cells = 0
let lastTime = 0

/** Quantos quadrados o chão já andou. Com música, desliza até encaixar em um por bumbo */
const travel = (time) => {

    const elapsed = Math.max(0, time - lastTime) / 1000
    const kicks = Beat.kicks()

    lastTime = Math.max(time, lastTime)

    if(kicks === null) return cells = (cells + elapsed / SECONDS_PER_CELL) % 1

    const next = cells + elapsed / Beat.period()
    const error = kicks - next

    return cells = (next + (error - Math.round(error)) * Math.min(1, elapsed * 4) + 1) % 1

}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const VERTEX = `
attribute vec2 position;
void main(){ gl_Position = vec4(position, 0.0, 1.0); }
`

const FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
precision highp float;

uniform vec2 size;          // container em px CSS
uniform float ratio;        // pixels do aparelho por px CSS
uniform float perspective;
uniform vec2 angle;         // cos, sin
uniform float cell;
uniform float line;
uniform float shift;
uniform vec4 color;

// Grade filtrada: fração do pixel coberta por linha (linhas no começo de cada quadrado)
float coverage(vec2 p, float n){
    vec2 w = max(abs(dFdx(p)), abs(dFdy(p)));
    vec2 a = p + 0.5 * w;
    vec2 b = p - 0.5 * w;
    vec2 i = (floor(a) + min(fract(a) * n, 1.0) - floor(b) - min(fract(b) * n, 1.0)) / (n * w);
    return 1.0 - (1.0 - clamp(i.x, 0.0, 1.0)) * (1.0 - clamp(i.y, 0.0, 1.0));
}

void main(){
    float x = gl_FragCoord.x / ratio - size.x * 0.5;
    float y = size.y - gl_FragCoord.y / ratio;   // de cima (horizonte) pra baixo

    // Desfaz a perspectiva: distância no chão a partir da borda de baixo
    float depth = perspective * (size.y - y) / (y * angle.y + perspective * angle.x);
    float scale = perspective / (perspective + depth * angle.y);

    vec2 plane = vec2(x / scale, depth + shift) / cell;
    float alpha = coverage(plane, cell / line) * color.a;

    gl_FragColor = vec4(color.rgb * alpha, alpha);
}
`

/** Qualquer cor CSS (inclusive color-mix) em [r, g, b, a] de 0 a 1 */
const parseColor = (value) => {

    const probe = document.createElement('canvas').getContext('2d')

    probe.canvas.width = probe.canvas.height = 1
    probe.fillStyle = value
    probe.fillRect(0, 0, 1, 1)

    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data

    return a ? [r / a, g / a, b / a, a / 255].map((channel, index) => index < 3 ? Math.min(1, channel) : channel) : [1, .24, .67, .75]

}

const compile = (gl, type, source) => {

    const shader = gl.createShader(type)

    gl.shaderSource(shader, source)
    gl.compileShader(shader)

    if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))

    return shader

}

const mountFloor = (floor) => {

    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false })

    // Sem WebGL (ou sem derivadas): fica o chão em CSS
    if(!gl || !gl.getExtension('OES_standard_derivatives')) return

    let program

    try {

        program = gl.createProgram()
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX))
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT))
        gl.linkProgram(program)

        if(!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))

    } catch {
        return
    }

    canvas.className = 'floor-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    floor.prepend(canvas)
    floor.classList.add('has-canvas')

    gl.useProgram(program)

    // Um triângulo que cobre a tela toda
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)

    const position = gl.getAttribLocation(program, 'position')

    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    const uniform = (name) => gl.getUniformLocation(program, name)
    const u = {
        size: uniform('size'), ratio: uniform('ratio'), perspective: uniform('perspective'), angle: uniform('angle'),
        cell: uniform('cell'), line: uniform('line'), shift: uniform('shift'), color: uniform('color'),
    }

    gl.uniform1f(u.perspective, PERSPECTIVE)
    gl.uniform2f(u.angle, Math.cos(ANGLE), Math.sin(ANGLE))

    let cell = 50
    let color = [1, .24, .67, .75]
    let ready = false
    let visible = false

    const resize = () => {

        const width = floor.clientWidth
        const height = floor.clientHeight
        const ratio = Math.min(window.devicePixelRatio || 1, Perf.isLite() ? 1.25 : 2)
        const style = getComputedStyle(floor)

        cell = parseFloat(style.getPropertyValue('--grid-size')) || 50

        canvas.width = Math.max(1, Math.round(width * ratio))
        canvas.height = Math.max(1, Math.round(height * ratio))
        gl.viewport(0, 0, canvas.width, canvas.height)

        gl.uniform2f(u.size, width, height)
        gl.uniform1f(u.ratio, canvas.width / Math.max(1, width))
        gl.uniform1f(u.cell, cell)
        gl.uniform1f(u.line, parseFloat(style.getPropertyValue('--grid-line')) || 2)
        color = parseColor(style.getPropertyValue('--grid-color').trim() || 'rgba(255, 60, 172, .75)')

        ready = width > 0 && height > 0

    }

    const draw = (time) => {

        if(!ready) return

        gl.uniform1f(u.shift, reduceMotion ? 0 : travel(time) * cell)
        // As linhas acendem no bumbo
        gl.uniform4f(u.color, color[0], color[1], color[2], Math.min(1, color[3] * (reduceMotion ? 1 : 1 + Beat.pulse() * .4)))
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.drawArrays(gl.TRIANGLES, 0, 3)

    }

    new ResizeObserver(() => {
        resize()
        draw(performance.now())
    }).observe(floor)

    // Placa de vídeo resetou o contexto: volta pro chão em CSS
    canvas.addEventListener('webglcontextlost', () => {
        floor.classList.remove('has-canvas')
        canvas.remove()
        visible = false
    })

    if(reduceMotion) return

    const gate = Perf.gate()
    let frame = null

    const loop = (time) => {

        if(gate(time)) draw(time)
        frame = visible ? requestAnimationFrame(loop) : null

    }

    // Só anima com o chão na tela
    new IntersectionObserver(([entry]) => {

        visible = entry.isIntersecting && canvas.isConnected

        if(visible && !frame) frame = requestAnimationFrame(loop)

    }).observe(floor)

}

const mount = (floors) => {

    [...floors].filter(floor => !floor.dataset.floorMounted).forEach(floor => {
        floor.dataset.floorMounted = 'true'
        mountFloor(floor)
    })

}

export default {
    mount,
}
