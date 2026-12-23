/**
 * Relógio da música: o que pulsa no site acompanha o som ambiente enquanto ele toca.
 *
 * - Barras (botão de som e equalizadores): seguem o volume real de cada faixa de frequência.
 * - Botões principais, sol, bola e seta: animações em CSS (html.on-beat) com a duração
 *   entre dois bumbos, acertadas aqui pra começar junto com o bumbo. Nos trechos sem bateria voltam ao normal.
 * - Chão (assets/js/floor.js): uma linha da grade por bumbo.
 *
 * Nada aqui é de uma música específica. O andamento vem de assets/audio/ambient.json:
 *   bpm        batidas por minuto. Sem ele, só as barras acompanham (elas escutam o som)
 *   offset     segundo em que cai a primeira batida (padrão 0)
 *   kickEvery  de quantas em quantas batidas vem o bumbo (padrão 1)
 *   quiet      trechos sem bateria, [[começo, fim], ...] em segundos (padrão nenhum)
 *   loop       { start, end } em segundos, o trecho que se repete (padrão a faixa toda)
 */

import Perf from './perf.js'

// Faixas de cada barra, em Hz, do grave pro agudo
const BANDS = [[40, 130], [130, 420], [420, 1300], [1300, 4500], [4500, 12000]]
const FLOOR = .12

const root = document.documentElement
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Animações de global.css que batem com a música */
const SYNCED = new Set(['beat-pop', 'beat-sun', 'beat-hint', 'ball-bounce', 'ball-shadow'])

let song = null
let frame = null
let lastCheck = -1

/** Segundo da faixa que está saindo da caixa de som (já descontado o atraso dela); null se não toca */
const position = () => {

    if(!song) return null

    const { context, startedAt, loop } = song
    const time = context.currentTime - startedAt - (context.outputLatency || 0)

    if(time < 0) return null

    return time < loop.end ? time : loop.start + (time - loop.start) % (loop.end - loop.start)

}

/** Segundos entre um bumbo e outro; null sem música ou sem andamento informado */
const period = () => song?.period ?? null

/** Quantos bumbos já passaram, com fração; null se não dá pra saber */
const kicks = () => {

    const time = position()

    return time === null || !song.period ? null : (time - song.offset) / song.period

}

const hasDrums = () => {

    const time = position()

    return time !== null && Boolean(song.period) && time >= song.offset && !song.quiet.some(([start, end]) => time >= start && time < end)

}

/** Força do bumbo agora: 1 quando ele bate, caindo até 0 */
const pulse = () => hasDrums() ? (1 - kicks() % 1) ** 3 : 0

// ---------- animações em CSS ----------

/** Põe no compasso as animações da tela; as que já estão certas ficam como estão */
const align = () => {

    const length = song.period * 1000

    document.getAnimations().forEach(animation => {

        if(!SYNCED.has(animation.animationName)) return
        if(Math.abs(animation.effect.getTiming().duration - length) > 2) return

        const target = kicks() % 1 * length
        const error = Math.abs((animation.currentTime ?? 0) % length - target)

        if(Math.min(error, length - error) > 25) animation.currentTime = target

    })

}

// ---------- barras ----------

const meters = BANDS.map(() => ({ low: 255, high: 0, value: FLOOR }))

/** Nível de 0 a 1 por faixa, medido contra o mais baixo e o mais alto dos últimos segundos */
const measure = () => {

    const { analyser, data, context } = song
    const width = context.sampleRate / analyser.fftSize

    analyser.getByteFrequencyData(data)

    return meters.map((meter, index) => {

        const [from, to] = BANDS[index].map(hertz => Math.round(hertz / width))
        let sum = 0

        for(let bin = from; bin <= to; bin++) sum += data[bin]

        const level = sum / (to - from + 1)

        meter.low = Math.min(level, meter.low + .4)
        meter.high = Math.max(level, meter.high - .2)

        // Ao quadrado: separa a batida do som que fica sempre lá
        const target = FLOOR + (1 - FLOOR) * ((level - meter.low) / Math.max(24, meter.high - meter.low)) ** 2

        // Sobe na hora e desce mais devagar, como um medidor de verdade
        meter.value = Math.max(target, meter.value - .07)

        return meter.value

    })

}

const paint = (bars, levels) => bars.forEach((bar, index) => bar.style.transform = `scaleY(${levels[index].toFixed(3)})`)

let button = []
const equalizers = new Map()

const watcher = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    equalizers.get(target).visible = isIntersecting
}))

/** Os equalizadores entram na página depois, junto com os projetos */
const collect = () => document.querySelectorAll('.equalizer').forEach(element => {

    if(equalizers.has(element)) return

    equalizers.set(element, { bars: [...element.children], panel: element.closest('.project-panel'), visible: false })
    watcher.observe(element)

})

const gateButton = Perf.gate({ duringScroll: true })
const gateEqualizers = Perf.gate()

const tick = (now) => {

    frame = requestAnimationFrame(tick)

    if(position() === null) return

    // Uma conferida por bumbo; sem andamento, uma por segundo
    const check = Math.floor(kicks() ?? now / 1000)

    if(check !== lastCheck){

        const drums = hasDrums()

        lastCheck = check
        root.classList.toggle('on-beat', drums)
        collect()
        if(drums) align()

        // O analisador escuta com o mesmo atraso da caixa de som (fone Bluetooth atrasa bastante)
        song.delay.delayTime.value = Math.min(1, song.context.outputLatency || 0)

    }

    if(!gateButton(now)) return

    const levels = measure()

    paint(button, levels)

    if(gateEqualizers(now)) equalizers.forEach(({ bars, panel, visible }) => {
        if(visible && !panel?.classList.contains('is-off')) paint(bars, levels)
    })

}

/**
 * Prepara a escuta de uma faixa que começou a tocar em startedAt (relógio do AudioContext)
 * @param {{ bpm?: number, offset?: number, kickEvery?: number, quiet?: number[][], loop?: { start: number, end: number } }} info
 */
const listen = (context, source, startedAt, info = {}) => {

    const analyser = context.createAnalyser()
    const delay = context.createDelay(1)

    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = .35
    source.connect(delay)
    delay.connect(analyser)

    return {
        context,
        startedAt,
        analyser,
        delay,
        period: info.bpm ? 60 / info.bpm * (info.kickEvery ?? 1) : null,
        offset: info.offset ?? 0,
        quiet: info.quiet ?? [],
        loop: info.loop ?? { start: 0, end: source.buffer.duration },
        data: new Uint8Array(analyser.frequencyBinCount),
    }

}

/** @param {ReturnType<typeof listen>} track  @param {HTMLElement[]} bars barras do botão de som */
const start = (track, bars) => {

    song = track
    button = bars

    if(reduceMotion || frame) return

    lastCheck = -1
    root.classList.add('music')
    if(track.period) root.style.setProperty('--kick', `${track.period}s`)
    frame = requestAnimationFrame(tick)

}

const stop = () => {

    cancelAnimationFrame(frame)
    song = null
    frame = null
    root.classList.remove('music', 'on-beat')

    // Volta pro desenho parado do CSS
    ;[...button, ...[...equalizers.values()].flatMap(({ bars }) => bars)].forEach(bar => bar.style.transform = '')

}

export default {
    period,
    kicks,
    pulse,
    listen,
    start,
    stop,
}
