import Perf from './perf.js'

/**
 * Ladeira synthwave: linhas de relevo empilhadas que sobem para a direita e ondulam.
 * Cada linha cobre as de trás com a cor de fundo, o que dá a sensação de volume.
 *
 * Performance: nada de shadowBlur (caríssimo no canvas). O brilho neon é um traço largo
 * e transparente por baixo do traço fino, e os degradês das bordas são pintados no próprio
 * canvas em vez de máscara CSS.
 */

const LINES = 22
const POINTS = 64
const MAX_PIXEL_RATIO = 1.5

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

const mountTerrain = (canvas) => {

    if(!canvas) return

    const context = canvas.getContext('2d', { alpha: true })
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const colors = readColors()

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
    let frame = null
    let visible = false
    let sun = null
    let sunRadius = 0
    let sunX = 0
    let sunY = 0
    let fadeLeft = null
    let fadeTop = null
    let fadeBottom = null

    const resize = () => {

        const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)

        width = canvas.clientWidth
        height = canvas.clientHeight
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
        context.setTransform(ratio, 0, 0, ratio, 0, 0)

        // Sol encostado atrás do alto da ladeira: as cristas do fundo passam por cima dele
        sunRadius = Math.min(height * .14, width * .13)
        sunX = width * .8
        sunY = height * .25
        sun = renderSun(sunRadius, ratio, colors)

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

    const draw = (time) => {

        if(!width || !height) return

        const t = time / 1000

        context.clearRect(0, 0, width, height)

        // Sobe e desce bem de leve, como se estivesse se pondo
        const sunDrift = reduceMotion ? 0 : Math.sin(t * .4) * sunRadius * .05
        const sunSize = (sunRadius + sun.padding) * 2
        context.drawImage(sun.image, sunX - sunRadius - sun.padding, sunY - sunRadius - sun.padding + sunDrift, sunSize, sunSize)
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

    const gate = Perf.gate()

    const loop = (time) => {

        if(gate(time)) draw(time)
        frame = visible ? requestAnimationFrame(loop) : null

    }

    const start = () => {

        if(reduceMotion){
            draw(0)
            return
        }

        if(!frame) frame = requestAnimationFrame(loop)

    }

    new ResizeObserver(() => {
        resize()
        draw(performance.now())
    }).observe(canvas)

    // Só anima enquanto a seção aparece na tela
    new IntersectionObserver(([entry]) => {

        visible = entry.isIntersecting

        if(visible) start()

    }).observe(canvas)

}

export default {
    mountTerrain,
}
