/**
 * Modo leve: em aparelho fraco o site corta o que mais pesa pra desenhar (blur de vidro,
 * sombras grandes, brilho dos canvas) e os canvas animam a 30 fps.
 *
 * Liga sozinho de dois jeitos:
 * - já no carregamento (script no <head> do index.html): celular/tablet, poucos núcleos,
 *   pouca memória ou economia de dados, ou se uma visita anterior já travou;
 * - depois de carregar: mede os quadros por alguns segundos e, se a página estiver abaixo
 *   de ~40 fps, liga e lembra pras próximas visitas.
 */

const root = document.documentElement
const STORAGE_KEY = 'perf-lite'
const FRAME_LITE = 1000 / 30
// Sem rolar por este tempo (ms), os canvas voltam a animar
const SCROLL_REST = 150

const isLite = () => root.classList.contains('lite')

const enable = () => {

    if(isLite()) return

    root.classList.add('lite')

    try { localStorage.setItem(STORAGE_KEY, '1') } catch {}

}

let lastScroll = -Infinity

window.addEventListener('scroll', () => lastScroll = performance.now(), { passive: true })

/**
 * Porteiro de quadros de um loop de animação. No modo leve só deixa desenhar a cada ~33ms e para
 * enquanto a página rola: o aparelho fica inteiro pra rolagem, e parado por um instante ninguém nota.
 * Uso: const gate = Perf.gate(); no tick, if(!gate(now)) return agendar o próximo.
 * @param {{ duringScroll?: boolean }} [options] duringScroll: continua desenhando na rolagem
 */
const gate = ({ duringScroll = false } = {}) => {

    let last = 0

    return (now) => {

        if(!isLite()) return true
        if(!duringScroll && now - lastScroll < SCROLL_REST) return false
        if(now - last < FRAME_LITE - 2) return false

        last = now
        return true

    }

}

/** Mede ~3s de quadros depois que a página assenta; abaixo de ~40 fps liga o modo leve */
const watch = () => {

    if(isLite()) return

    const frames = []
    let previous = 0

    const sample = (now) => {

        if(previous) frames.push(now - previous)
        previous = now

        if(frames.length < 180) return requestAnimationFrame(sample)

        // Aba em segundo plano não conta (o navegador segura os quadros de propósito)
        if(document.hidden) return

        const sorted = frames.slice(20).sort((a, b) => a - b)
        const median = sorted[Math.floor(sorted.length / 2)]

        if(median > 25) enable()

    }

    setTimeout(() => requestAnimationFrame(sample), 1500)

}

export default {
    isLite,
    enable,
    gate,
    watch,
}
