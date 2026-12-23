/**
 * Poliedros e sol em pixel art (cara de voxel 2D), interativos:
 * seguem o cursor, giram arrastando (com inércia), clique troca o sólido / pulsa o sol,
 * e o scroll da página dá um empurrão na rotação.
 *
 * Desenha num canvas de baixa resolução e o CSS amplia com image-rendering: pixelated.
 * Depois de desenhar, cada pixel é "encaixado" na paleta, pra não sobrar borda borrada.
 *
 * Uso: <canvas class="voxel" data-voxel="icosa|octa|tetra|cube|sun|logo" data-tone="pink|cyan"></canvas>
 * (logo: data-text com o texto, em letras de pixel extrudadas; 67: as duas mãos do meme; ball: bola de basquete)
 */

import Perf from './perf.js'

const PIXEL = 4

// Tamanho na tela de cada canvas, atualizado só quando muda: ler clientWidth a cada quadro
// obriga o navegador a recalcular o layout no meio da animação
const sizes = new WeakMap()
const sizeObserver = new ResizeObserver(entries => entries.forEach(({ target, contentRect }) => {
    sizes.set(target, { width: contentRect.width, height: contentRect.height })
}))

const cssSize = (canvas) => {

    if(!sizes.has(canvas)){
        sizes.set(canvas, { width: canvas.clientWidth, height: canvas.clientHeight })
        sizeObserver.observe(canvas)
    }

    return sizes.get(canvas)

}

/** Canvas num projeto fora de cena: está "na tela", mas ninguém vê */
const isHidden = (canvas) => Boolean(canvas.closest('.is-off'))

const SHAPE_ORDER = ['tetra', 'octa', 'cube', 'icosa']

const PALETTES = {
    pink: ['#2b0a57', '#6a1b9a', '#c2188f', '#ff3cac', '#ff9ad5'],
    cyan: ['#0b1f4a', '#16508a', '#1f97c4', '#2de2e6', '#c4fbff'],
    // Mesma paleta do sol da foto do header
    sun: ['#f000ff', '#c200ff', '#9800ff', '#7c00ff', '#6859fe'],
}

const EDGES = { pink: '#2de2e6', cyan: '#ff3cac' }

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- geometria ----------

const PHI = (1 + Math.sqrt(5)) / 2

const SHAPES = {
    tetra: {
        vertices: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
        faces: [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]],
    },
    octa: {
        vertices: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
        faces: [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]],
    },
    cube: {
        vertices: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
        faces: [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2]],
    },
    icosa: {
        vertices: [
            [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
            [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
            [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
        ],
        faces: [
            [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
            [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
            [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
            [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
        ],
    },
}

// Normaliza o tamanho (raio 1) uma vez só
Object.values(SHAPES).forEach(shape => {

    const radius = Math.max(...shape.vertices.map(([x, y, z]) => Math.hypot(x, y, z)))

    shape.vertices = shape.vertices.map(vertex => vertex.map(value => value / radius))

})

const LIGHT = (() => {

    const [x, y, z] = [-.5, -.7, .8]
    const length = Math.hypot(x, y, z)

    return [x / length, y / length, z / length]

})()

const rotate = ([x, y, z], rx, ry) => {

    const cosY = Math.cos(ry), sinY = Math.sin(ry)
    const x1 = x * cosY + z * sinY
    const z1 = -x * sinY + z * cosY

    const cosX = Math.cos(rx), sinX = Math.sin(rx)

    return [x1, y * cosX - z1 * sinX, y * sinX + z1 * cosX]

}

const normalOf = (a, b, c) => {

    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n) || 1

    return n.map(value => value / length)

}

// ---------- cor ----------

const hexToRgb = (hex) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]].map(row => row.map(value => (value + .5) / 16))

/** Encaixa cada pixel na cor mais próxima da paleta e corta a transparência parcial */
const snapToPalette = (context, size, colors) => {

    const image = context.getImageData(0, 0, size, size)
    const data = image.data

    for(let index = 0; index < data.length; index += 4){

        if(data[index + 3] < 110){
            data[index + 3] = 0
            continue
        }

        let best = colors[0]
        let smallest = Infinity

        for(const color of colors){

            const distance = (data[index] - color[0]) ** 2 + (data[index + 1] - color[1]) ** 2 + (data[index + 2] - color[2]) ** 2

            if(distance < smallest){
                smallest = distance
                best = color
            }

        }

        data[index] = best[0]
        data[index + 1] = best[1]
        data[index + 2] = best[2]
        data[index + 3] = 255

    }

    context.putImageData(image, 0, 0)

}

/** Padrão xadrez 2×2 com dois tons: o "meio-termo" entre níveis de luz, estilo dithering */
const checker = (context, colorA, colorB) => {

    const tile = document.createElement('canvas')
    const tileContext = tile.getContext('2d')

    tile.width = tile.height = 2
    tileContext.fillStyle = colorA
    tileContext.fillRect(0, 0, 2, 2)
    tileContext.fillStyle = colorB
    tileContext.fillRect(0, 0, 1, 1)
    tileContext.fillRect(1, 1, 1, 1)

    return context.createPattern(tile, 'repeat')

}

// ---------- logo em voxel ----------

/** Fonte de pixel 5×7 (só as letras usadas; o resto vira um bloco) */
const FONT = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
}

const LOGO_FRONT = ['#ffd319', '#ffb01f', '#ff8a3d', '#ff5c7a', '#ff3cac', '#d42bd6', '#9b2cff']
const LOGO_SIDE = ['#5b1a9e', '#2b0a57']
const LOGO_EDGE = '#2de2e6'

const mountLogo = (canvas) => {

    const context = canvas.getContext('2d')
    const text = (canvas.dataset.text || 'LOGO').toUpperCase()
    const glyphs = [...text].map(char => FONT[char] || ['11111', '11111', '11111', '11111', '11111', '11111', '11111'])
    const columns = glyphs.length * 6 - 1
    const DEPTH = 3

    let width = 0
    let height = 0

    const state = {
        time: 0,
        tiltX: .6, tiltY: -.6, targetX: .6, targetY: -.6,
        jumps: glyphs.map(() => ({ y: 0, velocity: 0 })),
    }

    const resize = () => {

        const nextWidth = Math.max(32, Math.round(cssSize(canvas).width / PIXEL))
        const nextHeight = Math.max(16, Math.round(cssSize(canvas).height / PIXEL))

        if(nextWidth === width && nextHeight === height) return

        width = canvas.width = nextWidth
        height = canvas.height = nextHeight

    }

    const render = () => {

        resize()
        context.clearRect(0, 0, width, height)

        const size = Math.max(1, Math.floor(Math.min(width * .82 / (columns + DEPTH), height * .42 / (7 + DEPTH))))
        const startX = Math.round((width - columns * size) / 2)
        const startY = Math.round((height - 7 * size) / 2)
        const offsetX = state.tiltX * size * .38
        const offsetY = state.tiltY * size * .38

        const voxels = []

        glyphs.forEach((rows, letter) => {

            const jump = state.jumps[letter].y
            // A letra inteira balança junto (por coluna ela se desmanchava)
            const wave = Math.sin(state.time * 2.2 + letter * .8) * size * .35

            rows.forEach((row, line) => {

                ;[...row].forEach((bit, column) => {

                    if(bit !== '1') return

                    const globalColumn = letter * 6 + column

                    voxels.push({
                        x: startX + globalColumn * size,
                        y: startY + line * size + wave - jump * size,
                        line,
                        top: line === 0 || rows[line - 1][column] !== '1',
                    })

                })

            })

        })

        // Extrusão: camadas de trás pra frente, depois a face da frente por cima
        for(let layer = DEPTH; layer >= 1; layer--){

            context.fillStyle = layer === 1 ? LOGO_SIDE[0] : LOGO_SIDE[1]

            voxels.forEach(({ x, y }) => {
                context.fillRect(Math.round(x + offsetX * layer), Math.round(y + offsetY * layer), size, size)
            })

        }

        voxels.forEach(({ x, y, line, top }) => {

            context.fillStyle = LOGO_FRONT[line]
            context.fillRect(Math.round(x), Math.round(y), size, size)

            // Brilho ciano só na borda de cima de cada traço, cara de bloco
            if(top && size >= 3){
                context.fillStyle = LOGO_EDGE
                context.fillRect(Math.round(x), Math.round(y), size, 1)
            }

        })

    }

    // Inclinação da extrusão segue o mouse em cima da capa
    const area = canvas.closest('.frame') || canvas

    area.addEventListener('pointermove', (event) => {

        const rect = area.getBoundingClientRect()

        state.targetX = -((event.clientX - rect.left) / rect.width - .5) * 2.4
        state.targetY = -((event.clientY - rect.top) / rect.height - .5) * 2.4

    })

    area.addEventListener('pointerleave', () => {
        state.targetX = .6
        state.targetY = -.6
    })

    // Clique: as letras pulam em sequência
    area.addEventListener('click', () => {

        state.jumps.forEach((jump, index) => setTimeout(() => jump.velocity = 9, index * 70))

    })

    const gate = Perf.gate()
    let frame = null
    let last = 0

    const tick = (now) => {

        if(isHidden(canvas) || !gate(now)){
            frame = requestAnimationFrame(tick)
            return
        }

        const delta = Math.min((now - last) / 1000, .05)

        last = now

        if(!prefersReducedMotion) state.time += delta

        state.tiltX += (state.targetX - state.tiltX) * Math.min(1, delta * 5)
        state.tiltY += (state.targetY - state.tiltY) * Math.min(1, delta * 5)

        state.jumps.forEach(jump => {
            jump.velocity -= 30 * delta
            jump.y = Math.max(0, jump.y + jump.velocity * delta)
            if(jump.y === 0) jump.velocity = Math.max(jump.velocity, 0)
        })

        render()
        frame = requestAnimationFrame(tick)

    }

    new IntersectionObserver(([entry]) => {

        if(entry.isIntersecting && !frame){
            last = performance.now()
            frame = requestAnimationFrame(tick)
        } else if(!entry.isIntersecting){
            cancelAnimationFrame(frame)
            frame = null
        }

    }).observe(canvas)

    render()

    return { nudge: () => {} }

}

// ---------- 67 ----------

/**
 * Mão em concha de palma pra cima, vista de lado (punho à esquerda, dedos pra direita
 * com as pontas curvadas pra cima e o polegar levantado), como no gesto do meme.
 * H palma iluminada, 1 pele, s sombra, C/c punho da manga.
 */
const HAND = [
    '............H.H.H..',
    '...........H1H1H1H.',
    'CCC...HH..H1111111s',
    'Ccc..H11HH1HHHHHH1s',
    'CccHH111H1HHHHHHH1s',
    'Ccc1111111HHHHHH11s',
    'Ccc111111111111111.',
    'Ccc11111111111111s.',
    'Ccc.sss11111111ss..',
    'CCC....ssssssss....',
]

const HAND_COLORS = { H: '#ffe0c7', 1: '#ffb48f', s: '#d9736e', C: '#2de2e6', c: '#1f97c4' }
const HAND_SIDE = ['#a2405e', '#4a1150']

const mirror = (rows) => rows.map(row => [...row].reverse().join(''))

/**
 * O "six seven": duas mãos subindo e descendo alternadas (como quem pesa algo),
 * com o 6 indo junto da esquerda e o 7 junto da direita.
 * Mouse em cima acelera; clique faz os números pularem.
 */
const mountSixSeven = (canvas) => {

    const context = canvas.getContext('2d')
    const DEPTH = 2
    const COLUMNS = 19 + 2 + 10 + 2 + 10 + 2 + 19
    const ROWS = 14
    const AMPLITUDE = 1.6

    // Cada peça: grade, coluna/linha onde começa, escala, lado (-1 esquerda, 1 direita) e se é número.
    // Os números saem em escala 2 pra aparecerem do tamanho das mãos.
    const pieces = [
        { rows: HAND, x: 0, y: 4, scale: 1, side: -1 },
        { rows: FONT[6], x: 21, y: 0, scale: 2, side: -1, digit: true },
        { rows: FONT[7], x: 33, y: 0, scale: 2, side: 1, digit: true },
        { rows: mirror(HAND), x: 45, y: 4, scale: 1, side: 1 },
    ]

    let width = 0
    let height = 0

    const state = { time: 0, speed: 1, targetSpeed: 1, jump: 0, velocity: 0 }

    const resize = () => {

        const nextWidth = Math.max(48, Math.round(cssSize(canvas).width / PIXEL))
        const nextHeight = Math.max(16, Math.round(cssSize(canvas).height / PIXEL))

        if(nextWidth === width && nextHeight === height) return

        width = canvas.width = nextWidth
        height = canvas.height = nextHeight

    }

    const render = () => {

        resize()
        context.clearRect(0, 0, width, height)

        const size = Math.max(1, Math.floor(Math.min(width * .94 / (COLUMNS + DEPTH), height * .9 / (ROWS + AMPLITUDE * 2 + DEPTH))))
        const startX = Math.round((width - COLUMNS * size) / 2)
        const startY = Math.round((height - ROWS * size) / 2)
        const offset = Math.max(1, Math.round(size * .4))
        const swing = Math.sin(state.time * 9)

        const voxels = []

        pieces.forEach(({ rows, x, y, scale, side, digit }) => {

            const cell = size * scale

            // Mãos em contrafase; os números vão junto, um pouco menos
            const bob = swing * side * AMPLITUDE * size * (digit ? .7 : 1) - (digit ? state.jump * size : 0)

            rows.forEach((row, line) => {

                ;[...row].forEach((bit, column) => {

                    if(bit === '.' || bit === '0') return

                    voxels.push({
                        x: startX + x * size + column * cell,
                        y: Math.round(startY + y * size + line * cell + bob),
                        size: cell,
                        color: digit ? LOGO_FRONT[line] : HAND_COLORS[bit],
                        top: line === 0 || rows[line - 1][column] === '.' || rows[line - 1][column] === '0',
                        digit,
                    })

                })

            })

        })

        for(let layer = DEPTH; layer >= 1; layer--){

            voxels.forEach(({ x, y, size: cell, digit }) => {
                context.fillStyle = digit ? LOGO_SIDE[layer === 1 ? 0 : 1] : HAND_SIDE[layer === 1 ? 0 : 1]
                context.fillRect(x + offset * layer, y + offset * layer, cell, cell)
            })

        }

        voxels.forEach(({ x, y, size: cell, color, top, digit }) => {

            context.fillStyle = color
            context.fillRect(x, y, cell, cell)

            if(top && digit && cell >= 3){
                context.fillStyle = LOGO_EDGE
                context.fillRect(x, y, size, 1)
            }

        })

    }

    canvas.addEventListener('pointerenter', () => state.targetSpeed = 1.9)
    canvas.addEventListener('pointerleave', () => state.targetSpeed = 1)
    canvas.addEventListener('click', () => state.velocity = 14)

    const gate = Perf.gate()
    let frame = null
    let last = 0

    const tick = (now) => {

        if(isHidden(canvas) || !gate(now)){
            frame = requestAnimationFrame(tick)
            return
        }

        const delta = Math.min((now - last) / 1000, .05)

        last = now
        state.speed += (state.targetSpeed - state.speed) * Math.min(1, delta * 4)

        if(!prefersReducedMotion) state.time += delta * state.speed

        state.velocity -= 45 * delta
        state.jump = Math.max(0, state.jump + state.velocity * delta)
        if(state.jump === 0) state.velocity = Math.max(state.velocity, 0)

        render()

        // Some da página junto com o pop: para o loop
        frame = canvas.isConnected ? requestAnimationFrame(tick) : null

    }

    // Anima desde o primeiro frame. Sem IntersectionObserver aqui: o pop entra de baixo da
    // tela, o primeiro aviso do observer chegava como "fora da tela" e o Firefox não
    // reavisava durante a animação CSS de entrada, então a primeira vez saía parada.
    render()
    last = performance.now()
    frame = requestAnimationFrame(tick)

    return { nudge: () => {}, jump: () => state.velocity = 14 }

}

// ---------- bola de basquete ----------

const BALL_RAMP = ['#8a2f12', '#d4561f', '#f57a2e', '#ffab63']
const BALL_SEAM = '#3a0f22'
const BALL_RIM = '#2de2e6'

/**
 * Bola de basquete em pixel art girando: esfera sombreada pixel a pixel, com as costuras
 * (equador, meridiano e as duas curvas laterais) acompanhando a rotação e um contorno
 * ciano do lado direito, no clima synthwave. spin() dá um giro rápido.
 */
const mountBall = (canvas) => {

    const context = canvas.getContext('2d')
    const BALL_PIXEL = 3
    const light = (() => {
        const [x, y, z] = [-.55, -.6, .58]
        const length = Math.hypot(x, y, z)
        return [x / length, y / length, z / length]
    })()

    let size = 0
    const state = { angle: 0, speed: 1.2, boost: 0 }

    const render = () => {

        const next = Math.max(12, Math.round(cssSize(canvas).width / BALL_PIXEL))

        if(next !== size) size = canvas.width = canvas.height = next

        context.clearRect(0, 0, size, size)

        const radius = size / 2 - .5
        const center = size / 2
        const seam = .75 / radius
        const tilt = .45
        const [cosA, sinA, cosT, sinT] = [Math.cos(state.angle), Math.sin(state.angle), Math.cos(tilt), Math.sin(tilt)]

        for(let y = 0; y < size; y++){

            for(let x = 0; x < size; x++){

                const dx = (x + .5 - center) / radius
                const dy = (y + .5 - center) / radius
                const distance = dx * dx + dy * dy

                if(distance > 1) continue

                const dz = Math.sqrt(1 - distance)

                // Ponto na superfície levado pro espaço da bola (gira em Y, inclina em X)
                const x1 = dx * cosA - dz * sinA
                const z1 = dx * sinA + dz * cosA
                const y2 = dy * cosT - z1 * sinT
                const z2 = dy * sinT + z1 * cosT

                const isSeam = Math.abs(x1) < seam || Math.abs(y2) < seam || Math.abs(Math.abs(z2) - .74) < seam * .7

                let color

                if(isSeam){
                    color = BALL_SEAM
                } else {
                    const shade = .3 + .7 * Math.max(0, dx * light[0] + dy * light[1] + dz * light[2])
                    color = BALL_RAMP[Math.min(3, Math.floor(shade * 4.2))]
                }

                // Contorno neon do lado oposto à luz
                if(distance > .78 && dx + dy * .3 > .45) color = BALL_RIM

                context.fillStyle = color
                context.fillRect(x, y, 1, 1)

            }

        }

    }

    const gate = Perf.gate()
    let frame = null
    let last = 0

    const tick = (now) => {

        if(isHidden(canvas) || !gate(now)){
            frame = requestAnimationFrame(tick)
            return
        }

        const delta = Math.min((now - last) / 1000, .05)

        last = now
        state.boost *= Math.pow(.25, delta)

        if(!prefersReducedMotion) state.angle += (state.speed + state.boost) * delta

        render()
        frame = requestAnimationFrame(tick)

    }

    new IntersectionObserver(([entry]) => {

        if(entry.isIntersecting && !frame){
            last = performance.now()
            frame = requestAnimationFrame(tick)
        } else if(!entry.isIntersecting){
            cancelAnimationFrame(frame)
            frame = null
        }

    }).observe(canvas)

    render()

    const api = { nudge: () => {}, spin: () => state.boost = 14 }

    canvas.voxelBall = api

    return api

}

// ---------- componente ----------

const mountVoxel = (canvas) => {

    if(canvas.dataset.voxel === 'logo') return mountLogo(canvas)
    if(canvas.dataset.voxel === '67') return mountSixSeven(canvas)
    if(canvas.dataset.voxel === 'ball') return mountBall(canvas)

    const context = canvas.getContext('2d', { willReadFrequently: true })
    const tone = canvas.dataset.tone === 'cyan' ? 'cyan' : 'pink'
    const isSun = canvas.dataset.voxel === 'sun'
    const ramp = isSun ? PALETTES.sun : PALETTES[tone]
    const edge = EDGES[tone]
    const snapColors = [...ramp, edge].map(hexToRgb)

    let size = 0
    let patterns = []
    let kind = SHAPES[canvas.dataset.voxel] ? canvas.dataset.voxel : 'icosa'

    const state = {
        rx: Math.random() * Math.PI, ry: Math.random() * Math.PI,
        vx: .25, vy: .6,
        tiltX: 0, tiltY: 0, targetTiltX: 0, targetTiltY: 0,
        pop: 1, popVelocity: 0,
        stripes: 0, stripeSpeed: 6,
        hover: false,
    }

    const base = prefersReducedMotion ? { vx: 0, vy: 0 } : { vx: .25, vy: .6 }

    const resize = () => {

        const next = Math.max(16, Math.round(cssSize(canvas).width / PIXEL))

        if(next === size) return

        size = next
        canvas.width = canvas.height = size
        patterns = ramp.slice(0, -1).map((color, index) => checker(context, color, ramp[index + 1]))

    }

    const fillFor = (light) => {

        const position = Math.min(Math.max(light, 0), 1) * (ramp.length - 1)
        const index = Math.floor(position)
        const fraction = position - index

        if(fraction < .33 || index >= ramp.length - 1) return ramp[index]
        if(fraction > .66) return ramp[index + 1]

        return patterns[index]

    }

    const drawSolid = () => {

        const shape = SHAPES[kind]
        const scale = size * .36 * state.pop
        const center = size / 2
        const rx = state.rx + state.tiltX
        const ry = state.ry + state.tiltY

        const points = shape.vertices.map(vertex => rotate(vertex, rx, ry))
        const project = ([x, y, z]) => {
            const perspective = 3.2 / (3.2 - z)
            return [center + x * scale * perspective, center + y * scale * perspective]
        }

        const faces = shape.faces.map(face => {

            const corners = face.map(index => points[index])
            let normal = normalOf(corners[0], corners[1], corners[2])
            const centroid = corners.reduce((sum, point) => sum.map((value, axis) => value + point[axis] / corners.length), [0, 0, 0])

            // Sólidos convexos centrados na origem: a normal aponta pra fora do centro
            if(normal[0] * centroid[0] + normal[1] * centroid[1] + normal[2] * centroid[2] < 0) normal = normal.map(value => -value)

            return { corners, normal, depth: centroid[2] }

        }).filter(face => face.normal[2] > 0).sort((a, b) => a.depth - b.depth)

        faces.forEach(({ corners, normal }) => {

            const light = .15 + .85 * Math.max(0, normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2])
            const path = new Path2D()

            corners.map(project).forEach(([x, y], index) => index ? path.lineTo(x, y) : path.moveTo(x, y))
            path.closePath()

            context.fillStyle = fillFor(state.hover ? light + .12 : light)
            context.fill(path)
            context.strokeStyle = edge
            context.lineWidth = 1
            context.stroke(path)

        })

    }

    const drawSun = () => {

        const image = context.createImageData(size, size)
        const data = image.data
        const center = size / 2
        const radius = size * .42 * state.pop
        const top = center - radius
        const colors = ramp.map(hexToRgb)

        for(let y = 0; y < size; y++){

            const t = (y + .5 - top) / (radius * 2)

            if(t < 0 || t > 1) continue

            // Faixas na metade de baixo, cada vez mais grossas, descendo sem parar
            if(t > .5){
                const period = 5
                const gap = 1 + (t - .5) * 5
                if(((y + state.stripes) % period + period) % period < gap) continue
            }

            for(let x = 0; x < size; x++){

                if((x + .5 - center) ** 2 + (y + .5 - center) ** 2 > radius * radius) continue

                const position = t * (colors.length - 1)
                const index = Math.floor(position)
                const fraction = position - index
                const color = colors[Math.min(index + (fraction > BAYER[y % 4][x % 4] ? 1 : 0), colors.length - 1)]
                const offset = (y * size + x) * 4

                data[offset] = color[0]
                data[offset + 1] = color[1]
                data[offset + 2] = color[2]
                data[offset + 3] = 255

            }

        }

        context.putImageData(image, 0, 0)

    }

    const render = () => {

        resize()
        context.clearRect(0, 0, size, size)

        if(isSun){
            drawSun()
            return
        }

        drawSolid()
        snapToPalette(context, size, snapColors)

    }

    // ---------- interação ----------

    let drag = null

    canvas.addEventListener('pointerenter', () => state.hover = true)

    canvas.addEventListener('pointerleave', () => {
        state.hover = false
        state.targetTiltX = state.targetTiltY = 0
    })

    canvas.addEventListener('pointermove', (event) => {

        const rect = canvas.getBoundingClientRect()

        if(drag){

            const deltaX = event.clientX - drag.x
            const deltaY = event.clientY - drag.y
            const now = performance.now()
            const elapsed = Math.max((now - drag.time) / 1000, 1 / 120)

            drag.moved += Math.abs(deltaX) + Math.abs(deltaY)
            state.ry += deltaX * .012
            state.rx += deltaY * .012
            state.vy = deltaX * .012 / elapsed
            state.vx = deltaY * .012 / elapsed
            state.stripes += deltaY * .3
            Object.assign(drag, { x: event.clientX, y: event.clientY, time: now })

            return

        }

        // Inclina na direção do cursor
        state.targetTiltY = ((event.clientX - rect.left) / rect.width - .5) * .9
        state.targetTiltX = ((event.clientY - rect.top) / rect.height - .5) * .9

    })

    canvas.addEventListener('pointerdown', (event) => {

        drag = { x: event.clientX, y: event.clientY, time: performance.now(), moved: 0 }
        canvas.setPointerCapture(event.pointerId)
        canvas.classList.add('is-grabbing')

    })

    const release = () => {

        if(!drag) return

        // Clique (sem arrastar): troca o sólido ou dá um pulso no sol
        if(drag.moved < 5){

            if(!isSun) kind = SHAPE_ORDER[(SHAPE_ORDER.indexOf(kind) + 1) % SHAPE_ORDER.length]

            state.pop = .55
            state.popVelocity = 0
            state.stripeSpeed = 40

        }

        drag = null
        canvas.classList.remove('is-grabbing')

    }

    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', release)

    // ---------- loop ----------

    const gate = Perf.gate()
    let frame = null
    let last = 0

    const tick = (now) => {

        if(isHidden(canvas) || !gate(now)){
            frame = requestAnimationFrame(tick)
            return
        }

        const delta = Math.min((now - last) / 1000, .05)

        last = now

        if(!drag){
            const ease = Math.min(1, delta * 1.5)
            state.vx += (base.vx - state.vx) * ease
            state.vy += (base.vy - state.vy) * ease
            state.rx += state.vx * delta
            state.ry += state.vy * delta
        }

        state.tiltX += (state.targetTiltX - state.tiltX) * Math.min(1, delta * 6)
        state.tiltY += (state.targetTiltY - state.tiltY) * Math.min(1, delta * 6)

        // Mola do "pop" ao clicar
        state.popVelocity += ((1 - state.pop) * 180 - state.popVelocity * 12) * delta
        state.pop += state.popVelocity * delta

        const stripeBase = prefersReducedMotion ? 0 : state.hover ? 14 : 6
        state.stripeSpeed += (stripeBase - state.stripeSpeed) * Math.min(1, delta * 2)
        state.stripes += state.stripeSpeed * delta

        render()
        frame = requestAnimationFrame(tick)

    }

    const start = () => {
        if(frame) return
        last = performance.now()
        frame = requestAnimationFrame(tick)
    }

    const stop = () => {
        cancelAnimationFrame(frame)
        frame = null
    }

    new IntersectionObserver(([entry]) => entry.isIntersecting ? start() : stop()).observe(canvas)

    render()

    return {
        nudge: (amount) => {
            state.rx += amount
            state.stripes += amount * 20
        },
    }

}

const mount = (canvases) => {

    // Pode ser chamado de novo pra canvases criados depois (ex.: capa dos projetos)
    const voxels = [...canvases].filter(canvas => !canvas.dataset.voxelMounted).map(canvas => {
        canvas.dataset.voxelMounted = 'true'
        return mountVoxel(canvas)
    })

    if(prefersReducedMotion || voxels.length === 0) return

    // O scroll dá um empurrão na rotação de todos
    let lastScroll = window.scrollY

    window.addEventListener('scroll', () => {

        // No modo leve eles esperam a rolagem acabar: o empurrão acumulado viraria um tranco
        if(Perf.isLite()) return

        const delta = window.scrollY - lastScroll

        lastScroll = window.scrollY
        voxels.forEach(voxel => voxel.nudge(delta * .004))

    }, { passive: true })

}

export default {
    mount,
}
