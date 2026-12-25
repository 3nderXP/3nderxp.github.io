/**
 * Scroll suave da página (Lenis), sincronizado com o GSAP/ScrollTrigger.
 *
 * - Roda no ticker do GSAP, então pins e animações de scroll andam junto com a rolagem.
 * - Links "#secao" do menu também rolam suave, respeitando o scroll-margin-top da seção.
 * - Com "reduzir movimento" ligado (ou sem a lib), fica o scroll nativo do navegador.
 * - Toque no celular continua nativo (só roda do mouse e trackpad ficam suaves).
 */

/** Peso da roda do mouse e do trackpad: quanto menor, mais a página desliza depois de parar de rolar */
const WHEEL_LERP = .05

/** Links "#secao" e botões: mais direto, pra não demorar a chegar em seções distantes */
const JUMP_LERP = .09

let lenis = null

/** Elementos presos na tela (cenas dos projetos): a posição deles vem de uma função, não do layout */
const positions = new WeakMap()

const setPosition = (element, position) => position ? positions.set(element, position) : positions.delete(element)

/** Trecho da página com velocidade máxima na roda do mouse: () => ({ start, end, speed }), em px e px/s */
let speedLimit = null

const setSpeedLimit = (limit) => speedLimit = limit

/**
 * Segura a roda do mouse dentro do trecho limitado. O Lenis anda uma fração (lerp) da distância que
 * falta a cada quadro, então limitar essa distância limita a velocidade. Girar devagar não muda nada;
 * teclado, barra de rolagem e links também não passam por aqui.
 */
const holdWheel = (data) => {

    if(!speedLimit || !lenis || !data.deltaY || data.event.type !== 'wheel') return

    const { start, end, speed } = speedLimit()
    const { animatedScroll: position, targetScroll: target } = lenis
    const reach = speed / (WHEEL_LERP * 60)
    const wanted = target + data.deltaY
    let allowed = wanted

    // Quem vem de fora embalado para no começo do trecho, em vez de atravessar
    if(data.deltaY > 0 && position < end && wanted > start) allowed = Math.min(wanted, Math.max(position, start) + reach)
    if(data.deltaY < 0 && position > start && wanted < end) allowed = Math.max(wanted, Math.min(position, end) - reach)

    // Nunca zero: o Lenis ignora evento sem movimento, e aí o navegador rolaria por conta própria
    data.deltaY = allowed - target || .01

}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Distância extra do topo ao rolar até um elemento (scroll-margin-top dele, por causa do menu fixo) */
const marginOf = (element) => parseFloat(getComputedStyle(element).scrollMarginTop) || 0

/**
 * Rola até um elemento ou posição. Sem o Lenis, cai no scroll nativo.
 * @param {HTMLElement|number} target
 * @param {{ immediate?: boolean, offset?: number }} [options]
 */
const to = (target, { immediate = false, offset } = {}) => {

    if(positions.has(target)) return to(positions.get(target)(), { immediate, offset })

    // Sempre em pixels: assim o desconto do menu fixo é aplicado uma vez só
    const extra = offset ?? (target instanceof Element ? -marginOf(target) : 0)
    const top = target instanceof Element
        ? target.getBoundingClientRect().top + window.scrollY + extra
        : target + extra

    if(lenis){
        lenis.scrollTo(top, { immediate, force: true, lerp: JUMP_LERP })
        return
    }

    window.scrollTo({ top, behavior: immediate ? 'instant' : 'smooth' })

}

const mount = () => {

    // No toque a rolagem é a nativa, e o Lenis ficaria rodando a cada quadro à toa. Os links "#secao"
    // rolam suave pelo CSS (html:not(.lenis))
    if(lenis || reduceMotion() || typeof window.Lenis !== 'function' || window.matchMedia('(pointer: coarse)').matches) return

    lenis = new window.Lenis({
        lerp: WHEEL_LERP,
        wheelMultiplier: 1,
        smoothWheel: true,
        virtualScroll: holdWheel,
    })

    if(window.gsap && window.ScrollTrigger){
        lenis.on('scroll', window.ScrollTrigger.update)
        window.gsap.ticker.add((time) => lenis.raf(time * 1000))
        window.gsap.ticker.lagSmoothing(0)
    } else {
        const raf = (time) => {
            lenis.raf(time)
            requestAnimationFrame(raf)
        }
        requestAnimationFrame(raf)
    }

    // Âncoras internas (#stacks, #projetos...) com o mesmo scroll suave
    document.addEventListener('click', (event) => {

        if(event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return

        const link = event.target.closest?.('a[href^="#"]')
        const id = link?.getAttribute('href').slice(1)
        const target = id && document.getElementById(id)

        if(!target) return

        event.preventDefault()
        history.pushState(null, '', `#${id}`)
        to(target)

    })

}

export default {
    mount,
    to,
    setPosition,
    setSpeedLimit,
    get lenis(){ return lenis },
}
