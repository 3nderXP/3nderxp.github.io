import Perf from './perf.js'
import TerrainGL from './terrain-gl.js'

/**
 * Ladeira synthwave: linhas de relevo empilhadas que sobem para a direita e ondulam.
 * Cada linha cobre as de trás com a cor de fundo, o que dá a sensação de volume.
 *
 * Desenha em WebGL (assets/js/terrain-gl.js); sem WebGL acelerado, cai no canvas 2D daqui a 30 fps. Se o
 * aparelho não acompanhar, a qualidade desce sozinha (ver QUALITY).
 *
 * Performance do 2D: nada de shadowBlur (caríssimo no canvas). O brilho neon é um traço largo
 * e transparente por baixo do traço fino, e os degradês das bordas são pintados no próprio
 * canvas em vez de máscara CSS.
 */

const LINES = 22
const POINTS = 64
const MAX_PIXEL_RATIO = 1.5

/**
 * Degraus de qualidade. Só desce enquanto os quadros, medidos com a ladeira na tela, passarem
 * de "limit" ms em média: primeiro a resolução, depois 30 fps e, no último caso, para de ondular.
 */
const QUALITY = [
    { scale: 1, interval: 0, limit: 22 },
    { scale: .75, interval: 0, limit: 22 },
    { scale: .75, interval: 1000 / 30, limit: 40 },
    { scale: .75, frozen: true },
]
const SAMPLE_FRAMES = 60
// Quadros ignorados no começo de cada medição (montagem, troca de resolução)
const WARMUP_FRAMES = 15

const smoothstep = (edge0, edge1, x) => {

    const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)

    return t * t * (3 - 2 * t)

}

const readColors = () => {

    const styles = getComputedStyle(document.documentElement)
    const value = (name, fallback) => styles.getPropertyValue(name).trim() || fallback

    return {
        background: value('--cor-fundo', '#0b0220'),
        near: value('--cor-destaque', '#ff3cac'),
        far: value('--cor-ciano', '#2de2e6'),
        sun: value('--sol-1', '#f000ff'),
        sunMid: value('--sol-3', '#9800ff'),
        sunLow: value('--sol-5', '#6859fe'),
    }

}

const parseHex = (hex) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))

/**
 * Sol listrado clássico com brilho próprio, desenhado uma vez num canvas separado
 * e só copiado a cada quadro. Devolve o canvas e a margem reservada pro brilho.
 */
const renderSun = (radius, ratio, colors) => {

    const size = radius * 2
    const padding = radius * .6

    // Disco com degradê e faixas vazadas na metade de baixo, cada vez mais grossas
    const disc = document.createElement('canvas')
    const discContext = disc.getContext('2d')

    disc.width = Math.ceil(size * ratio)
    disc.height = Math.ceil(size * ratio)
    discContext.setTransform(ratio, 0, 0, ratio, 0, 0)

    const gradient = discContext.createLinearGradient(0, 0, 0, size)
    gradient.addColorStop(0, colors.sun)
    gradient.addColorStop(.55, colors.sunMid)
    gradient.addColorStop(1, colors.sunLow)

    discContext.fillStyle = gradient
    discContext.beginPath()
    discContext.arc(radius, radius, radius, 0, Math.PI * 2)
    discContext.fill()

    discContext.globalCompositeOperation = 'destination-out'

    for(let stripe = 0; stripe < 6; stripe++){

        const y = size * (.5 + stripe * .085)
        const thickness = size * (.012 + stripe * .009)

        discContext.fillRect(0, y, size, thickness)

    }

    // Brilho: o próprio disco desenhado com sombra quente, em duas camadas (larga e curta)
    const sun = document.createElement('canvas')
    const sunContext = sun.getContext('2d')
    const total = size + padding * 2

    sun.width = Math.ceil(total * ratio)
    sun.height = Math.ceil(total * ratio)
    sunContext.setTransform(ratio, 0, 0, ratio, 0, 0)

    sunContext.shadowColor = colors.sunMid
    sunContext.shadowBlur = radius * .55 * ratio
    sunContext.drawImage(disc, padding, padding, size, size)

    sunContext.shadowColor = colors.sun
    sunContext.shadowBlur = radius * .25 * ratio
    sunContext.drawImage(disc, padding, padding, size, size)

    return { image: sun, padding }

}

/** Mistura duas cores hex (#rrggbb) em t (0 a 1), com alpha */
const mix = (from, to, t, alpha = 1) => {

    const [a, b] = [parseHex(from), parseHex(to)]
    const channels = a.map((channel, index) => Math.round(channel + (b[index] - channel) * t))

    return `rgba(${channels.join(', ')}, ${alpha})`

}

/** Versão em canvas 2D, reserva pra quando não há WebGL acelerado */
const create2D = (canvas, colors) => {

    const context = canvas.getContext('2d', { alpha: true })

    // Pré-calcula o que não muda entre quadros
    const xs = Array.from({ length: POINTS + 1 }, (_, point) => point / POINTS)
    const slopes = xs.map(x => .12 + .88 * Math.pow(smoothstep(-.1, 1, x), 1.5))
    const styles = Array.from({ length: LINES }, (_, line) => {
        const depth = line / (LINES - 1)
        const alpha = 1 - depth * .55
        return {
            depth,
            stroke: mix(colors.near, colors.far, depth, alpha),
            glow: mix(colors.near, colors.far, depth, alpha * .22),
            width: 1.6 - depth * .8,
        }
    })

    let width = 0
    let height = 0
    let sunImage = null
    let fadeLeft = null
    let fadeTop = null
    let fadeBottom = null

    const resize = (view) => {

        width = view.width
        height = view.height
        sunImage = view.sun.image
        context.setTransform(view.ratio, 0, 0, view.ratio, 0, 0)

        fadeLeft = context.createLinearGradient(0, 0, width * .08, 0)
        fadeLeft.addColorStop(0, 'rgba(0, 0, 0, 1)')
        fadeLeft.addColorStop(1, 'rgba(0, 0, 0, 0)')

        fadeTop = context.createLinearGradient(0, 0, 0, height * .04)
        fadeTop.addColorStop(0, 'rgba(0, 0, 0, 1)')
        fadeTop.addColorStop(1, 'rgba(0, 0, 0, 0)')

        fadeBottom = context.createLinearGradient(0, height * .85, 0, height)
        fadeBottom.addColorStop(0, 'rgba(0, 0, 0, 0)')
        fadeBottom.addColorStop(1, 'rgba(0, 0, 0, 1)')

    }

    const draw = (t, sun) => {

        context.clearRect(0, 0, width, height)
        context.drawImage(sunImage, sun.x, sun.y, sun.size, sun.size)
        context.lineJoin = 'round'

        // Da linha mais distante (topo) para a mais próxima (base)
        for(let line = LINES - 1; line >= 0; line--){

            const { depth, stroke, glow, width: lineWidth } = styles[line]
            const baseline = height * (.98 - depth * .5)
            const amplitude = height * (.55 - depth * .25)
            const ridge = new Path2D()

            for(let point = 0; point <= POINTS; point++){

                const x = xs[point]
                const wave = Math.sin(x * 9 + t * 1.2 + line * .55) * .05
                           + Math.sin(x * 3.5 - t * .7 + line * .3) * .04
                const y = baseline - amplitude * slopes[point] * (1 + wave) - wave * height * .04

                if(point === 0) ridge.moveTo(x * width, y)
                else ridge.lineTo(x * width, y)

            }

            // Preenche abaixo da linha pra esconder as de trás (só o cume leva traço)
            const body = new Path2D(ridge)
            body.lineTo(width, height)
            body.lineTo(0, height)
            body.closePath()
            context.fillStyle = colors.background
            context.fill(body)

            context.strokeStyle = glow
            context.lineWidth = lineWidth * 5
            context.stroke(ridge)

            context.strokeStyle = stroke
            context.lineWidth = lineWidth
            context.stroke(ridge)

        }

        // Some suavemente nas bordas esquerda, de cima e de baixo
        context.globalCompositeOperation = 'destination-out'
        context.fillStyle = fadeLeft
        context.fillRect(0, 0, width * .08, height)
        context.fillStyle = fadeTop
        context.fillRect(0, 0, width, height * .04)
        context.fillStyle = fadeBottom
        context.fillRect(0, height * .85, width, height * .15)
        context.globalCompositeOperation = 'source-over'

    }

    return { resize, draw }

}

const mountTerrain = (canvas) => {

    if(!canvas) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const colors = readColors()

    let renderer = null
    let slow = false

    // Um canvas que já foi WebGL não aceita contexto 2D: entra uma cópia limpa no lugar
    const useFallback = (replace) => {

        if(replace){
            const copy = canvas.cloneNode()
            canvas.replaceWith(copy)
            canvas = copy
        }

        renderer = create2D(canvas, colors)
        slow = true

    }

    try {

        renderer = TerrainGL.create(canvas, {
            lines: LINES,
            near: parseHex(colors.near),
            far: parseHex(colors.far),
            background: parseHex(colors.background),
        })

        if(!renderer) useFallback(false)

    } catch {
        useFallback(true)
    }

    let width = 0
    let height = 0
    let frame = null
    let visible = false
    let level = 0
    let sun = null
    let sunRadius = 0
    let lastTime = 0

    const resize = () => {

        const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO) * QUALITY[level].scale

        width = canvas.clientWidth
        height = canvas.clientHeight

        if(!width || !height) return

        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)

        sunRadius = Math.min(height * .14, width * .13)
        sun = renderSun(sunRadius, ratio, colors)
        renderer.resize({ width, height, ratio, sun })

    }

    const draw = (time) => {

        if(!width || !height) return

        const t = reduceMotion ? 0 : time / 1000
        const edge = sunRadius + sun.padding

        lastTime = time

        // Sol encostado atrás do alto da ladeira: as cristas do fundo passam por cima dele.
        // Sobe e desce bem de leve, como se estivesse se pondo
        renderer.draw(t, {
            x: width * .8 - edge,
            y: height * .25 - edge + Math.sin(t * .4) * sunRadius * .05,
            size: edge * 2,
        })

    }

    // ---------- qualidade ----------

    let samples = 0
    let elapsed = 0
    let previous = 0

    const restartSampling = () => samples = elapsed = previous = 0

    const measure = (time) => {

        const delta = previous ? time - previous : 0

        previous = time

        // Aba em segundo plano ou pausa: não é lentidão
        if(delta > 1000) return restartSampling()

        samples++

        if(samples > WARMUP_FRAMES) elapsed += delta
        if(samples < WARMUP_FRAMES + SAMPLE_FRAMES) return

        const average = elapsed / SAMPLE_FRAMES

        if(average > QUALITY[level].limit){
            level++
            resize()
            draw(time)
        }

        restartSampling()

    }

    // ---------- loop ----------

    const gate = Perf.gate({ duringScroll: true })

    const loop = (time) => {

        frame = null

        if(!visible || QUALITY[level].frozen) return

        const interval = slow ? 1000 / 30 : QUALITY[level].interval || 0

        if(gate(time) && time - lastTime >= interval - 2) draw(time)

        measure(time)
        frame = requestAnimationFrame(loop)

    }

    const start = () => {

        if(reduceMotion || frame) return

        restartSampling()
        frame = requestAnimationFrame(loop)

    }

    const resizeObserver = new ResizeObserver(() => {
        resize()
        // Parada: redesenha no mesmo ponto da onda
        draw(QUALITY[level].frozen ? lastTime : performance.now())
    })

    // Só anima enquanto a seção aparece na tela
    const visibility = new IntersectionObserver((entries) => {

        visible = entries[entries.length - 1].isIntersecting

        if(visible) start()

    })

    const observe = () => {
        resizeObserver.observe(canvas)
        visibility.observe(canvas)
    }

    observe()

    // Placa de vídeo resetou o contexto: segue no canvas 2D
    canvas.addEventListener('webglcontextlost', () => {
        resizeObserver.disconnect()
        visibility.disconnect()
        useFallback(true)
        observe()
    }, { once: true })

}

export default {
    mountTerrain,
}
