/**
 * Scroll suave da página (Lenis), sincronizado com o GSAP/ScrollTrigger.
 *
 * - Roda no ticker do GSAP, então pins e animações de scroll andam junto com a rolagem.
 * - Links "#secao" do menu também rolam suave, respeitando o scroll-margin-top da seção.
 * - Com "reduzir movimento" ligado (ou sem a lib), fica o scroll nativo do navegador.
 * - Toque no celular continua nativo (só roda do mouse e trackpad ficam suaves).
 */

let lenis = null

/** Elementos presos na tela (cenas dos projetos): a posição deles vem de uma função, não do layout */
const positions = new WeakMap()

const setPosition = (element, position) => position ? positions.set(element, position) : positions.delete(element)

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
        lenis.scrollTo(top, { immediate, force: true })
        return
    }

    window.scrollTo({ top, behavior: immediate ? 'instant' : 'smooth' })

}

const mount = () => {

    // No toque a rolagem é a nativa, e o Lenis ficaria rodando a cada quadro à toa. Os links "#secao"
    // rolam suave pelo CSS (html:not(.lenis))
    if(lenis || reduceMotion() || typeof window.Lenis !== 'function' || window.matchMedia('(pointer: coarse)').matches) return

    lenis = new window.Lenis({
        lerp: .09,
        wheelMultiplier: 1,
        smoothWheel: true,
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
    get lenis(){ return lenis },
}
