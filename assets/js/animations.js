const { gsap, ScrollTrigger } = window

const enabled = Boolean(gsap && ScrollTrigger)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if(enabled) gsap.registerPlugin(ScrollTrigger)

/** GSAP carregou e o usuário não pediu pra reduzir movimento */
const canAnimate = () => enabled && !reduceMotion

const PANEL_GAP = 24
const DESKTOP = '(min-width: 854px)'
/** Painel de projeto totalmente coberto pelo seguinte (o CSS esconde, os voxels pausam) */
const BURIED = 'is-buried'

/**
 * Onde o painel de projeto trava: logo abaixo da navbar já encolhida (ela encolhe ao rolar),
 * com a mesma folga que sobra embaixo.
 */
const panelTop = () => {

    const navbar = document.querySelector('#navbar')

    if(!navbar) return PANEL_GAP

    const style = getComputedStyle(navbar)
    const scrolledPadding = parseFloat(style.getPropertyValue('--scrolled-padding')) || 0
    const content = navbar.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)

    return Math.round(content + scrolledPadding * 2 + PANEL_GAP)

}

let refreshedHeight = 0
let refreshTimer = null

const refresh = () => {

    if(!enabled) return

    // Triggers criados fora da ordem da página (ex.: seção renderizada depois) ficam com posição errada sem isso
    ScrollTrigger.sort()
    ScrollTrigger.refresh()

    refreshedHeight = document.documentElement.scrollHeight

}

/**
 * Refresh adiado e só se a altura da página mudou. O refresh recalcula todos os triggers e
 * fixações (caro): imagem carregando no meio do scroll chamava ele a cada uma, e as capas dos
 * projetos nem mudam o layout (o quadro tem tamanho fixo).
 */
const refreshIfResized = () => {

    clearTimeout(refreshTimer)

    refreshTimer = setTimeout(() => {
        if(document.documentElement.scrollHeight !== refreshedHeight) refresh()
    }, 300)

}

/** Elementos sobem e aparecem quando entram na tela, em grupos */
const reveal = (elements) => {

    const targets = [...elements]

    if(!canAnimate() || targets.length === 0) return

    gsap.set(targets, { opacity: 0, y: 40 })

    ScrollTrigger.batch(targets, {
        start: 'top 88%',
        once: true,
        onEnter: (batch) => gsap.to(batch, { opacity: 1, y: 0, duration: .8, ease: 'power3.out', stagger: .12, overwrite: true }),
    })

}

/** Conteúdo do header afunda e some devagar enquanto a página desce */
const hero = (header) => {

    if(!canAnimate() || !header) return

    gsap.to(header.querySelector('.content'), {
        yPercent: 18,
        opacity: .2,
        ease: 'none',
        scrollTrigger: { trigger: header, start: 'top top', end: 'bottom top', scrub: true },
    })

}

/**
 * Projetos empilhados: cada painel fixa no topo e o próximo desliza por cima,
 * enquanto o anterior encolhe e escurece. O mockup gira pra posição e o número de fundo corre.
 */
const projects = (container) => {

    if(!canAnimate() || !container) return

    const panels = [...container.querySelectorAll('.project-panel')]
    const mm = gsap.matchMedia()

    const updatePanelSize = () => {
        container.style.setProperty('--panel-top', `${panelTop()}px`)
        container.style.setProperty('--panel-gap', `${PANEL_GAP}px`)
    }

    const pinned = () => `top ${panelTop()}px`

    mm.add(DESKTOP, () => {

        updatePanelSize()
        ScrollTrigger.addEventListener('refreshInit', updatePanelSize)

        panels.forEach((panel, index) => {

            const card = panel.querySelector('.panel-card')
            const frame = panel.querySelector('.frame')
            const info = panel.querySelector('.panel-info')
            const number = panel.querySelector('.panel-number')
            const dim = panel.querySelector('.panel-dim')
            const next = panels[index + 1]

            gsap.fromTo(frame,
                { yPercent: 30, rotateY: -40, rotateX: 18, scale: .78 },
                { yPercent: 0, rotateY: -12, rotateX: 4, scale: 1, ease: 'none',
                  scrollTrigger: { trigger: panel, start: 'top bottom', end: pinned, scrub: true } },
            )

            gsap.fromTo(info,
                { x: -80, opacity: 0 },
                { x: 0, opacity: 1, ease: 'power2.out',
                  scrollTrigger: { trigger: panel, start: 'top 70%', end: 'top 20%', scrub: true } },
            )

            gsap.fromTo(number,
                { xPercent: 25 },
                { xPercent: -25, ease: 'none',
                  scrollTrigger: { trigger: panel, start: 'top bottom', end: 'bottom top', scrub: true } },
            )

            // Flutuantes: os mais "perto" (--d maior) andam e giram mais com o scroll
            panel.querySelectorAll('.floater').forEach(floater => {

                const depth = parseFloat(floater.style.getPropertyValue('--d')) || .5

                gsap.fromTo(floater,
                    { y: depth * 160, rotate: 0 },
                    { y: -depth * 160, rotate: depth * 120 * (index % 2 ? -1 : 1), ease: 'none',
                      scrollTrigger: { trigger: panel, start: 'top bottom', end: () => `+=${window.innerHeight * 2.2}`, scrub: true } },
                )

            })

            if(!next) return

            ScrollTrigger.create({
                trigger: panel,
                start: pinned,
                endTrigger: panels[panels.length - 1],
                end: pinned,
                pin: true,
                pinSpacing: false,
            })

            gsap.timeline({
                defaults: { ease: 'none' },
                scrollTrigger: { trigger: next, start: 'top bottom', end: pinned, scrub: true },
            })
                .to(card, { scale: .9 }, 0)
                .to(dim, { opacity: .7 }, 0)

            // O próximo cobriu este por inteiro: para de desenhar, senão a pilha pesa cada vez mais
            ScrollTrigger.create({
                trigger: next,
                start: pinned,
                onEnter: () => panel.classList.add(BURIED),
                onLeaveBack: () => panel.classList.remove(BURIED),
            })

        })

        return () => {
            ScrollTrigger.removeEventListener('refreshInit', updatePanelSize)
            panels.forEach(panel => panel.classList.remove(BURIED))
        }

    })

    mm.add('(max-width: 853px)', () => {

        panels.forEach(panel => {

            gsap.from(panel.querySelectorAll('.panel-info, .frame'), {
                y: 60,
                opacity: 0,
                duration: .9,
                ease: 'power3.out',
                stagger: .15,
                scrollTrigger: { trigger: panel, start: 'top 80%', once: true },
            })

        })

    })

    container.querySelectorAll('img').forEach(image => {

        if(!image.complete) image.addEventListener('load', refreshIfResized, { once: true })

    })

    floatersFollowMouse(container)

}

/**
 * Parallax de mouse dos flutuantes: desloca cada um proporcional à profundidade (--d).
 * O transform vai direto no elemento, e só nos painéis à vista: uma variável CSS no container
 * é herdada, e o navegador recalculava o estilo de todos os projetos a cada movimento.
 */
const floatersFollowMouse = (container) => {

    if(!window.matchMedia('(pointer: fine)').matches) return

    const visible = new Set()
    let frame = null
    let pointer = { x: 0, y: 0 }

    const floaters = new Map([...container.querySelectorAll('.project-panel')].map(panel => [
        panel,
        [...panel.querySelectorAll('.floater')].map(floater => ({
            element: floater.querySelector('.floater-inner'),
            reach: (parseFloat(floater.style.getPropertyValue('--d')) || 0) * -46,
        })),
    ]))

    const observer = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
        isIntersecting ? visible.add(target) : visible.delete(target)
    }))

    floaters.forEach((_, panel) => observer.observe(panel))

    window.addEventListener('mousemove', (event) => {

        if(visible.size === 0) return

        pointer = { x: event.clientX / window.innerWidth * 2 - 1, y: event.clientY / window.innerHeight * 2 - 1 }

        if(frame) return

        frame = requestAnimationFrame(() => {
            frame = null

            visible.forEach(panel => {

                if(panel.classList.contains(BURIED)) return

                floaters.get(panel).forEach(({ element, reach }) => {
                    element.style.transform = `translate3d(${(pointer.x * reach).toFixed(1)}px, ${(pointer.y * reach).toFixed(1)}px, 0)`
                })

            })
        })

    }, { passive: true })

}

/** Linha neon do processo enche com o scroll e acende cada etapa quando chega nela */
const process = (section) => {

    if(!canAnimate() || !section) return

    const list = section.querySelector('[data-process]')

    section.classList.add('is-animated')

    gsap.fromTo(list, { '--progress': 0 }, {
        '--progress': 1,
        ease: 'none',
        scrollTrigger: { trigger: list, start: 'top 75%', end: 'bottom 50%', scrub: true },
    })

    list.querySelectorAll('[data-step]').forEach(step => {

        ScrollTrigger.create({
            trigger: step,
            start: 'top 70%',
            onEnter: () => step.classList.add('lit'),
            onLeaveBack: () => step.classList.remove('lit'),
        })

    })

}

/**
 * Avaliações em galeria horizontal: a seção fixa na tela e o scroll vertical arrasta os cards
 * pro lado. O card que passa pelo centro acende; a palavra de fundo corre no sentido contrário.
 */
const reviews = (stage) => {

    if(!canAnimate() || !stage) return

    const track = stage.querySelector('[data-reviews]')
    const cards = [...track.querySelectorAll('.review')]
    const word = stage.querySelector('.reviews-word')
    const count = stage.querySelector('[data-reviews-count]')
    const fill = stage.querySelector('.reviews-progress .fill')
    const mm = gsap.matchMedia()

    if(cards.length === 0) return

    mm.add(DESKTOP, () => {

        stage.classList.add('is-pinned')

        // Fixação via CSS sticky em vez do pin do GSAP: o pin troca o palco pra position: fixed
        // no meio do scroll e isso dá um tranco ao grudar/soltar. Com sticky quem segura é o
        // próprio navegador; aqui só se reserva a altura que o scroll horizontal precisa.
        const wrapper = stage.parentElement
        const distance = () => Math.max(track.scrollWidth - stage.clientWidth, 0)
        const reserveHeight = () => wrapper.style.height = `${window.innerHeight + distance()}px`

        reserveHeight()
        ScrollTrigger.addEventListener('refreshInit', reserveHeight)

        const slide = gsap.to(track, {
            x: () => -distance(),
            ease: 'none',
            scrollTrigger: {
                trigger: wrapper,
                start: 'top top',
                end: () => `+=${distance()}`,
                scrub: .6,
                invalidateOnRefresh: true,
                onUpdate: ({ progress }) => {
                    fill.style.transform = `scaleX(${progress})`
                    count.textContent = String(Math.round(progress * (cards.length - 1)) + 1).padStart(2, '0')
                },
            },
        })

        gsap.fromTo(word, { xPercent: 10 }, {
            xPercent: -40,
            ease: 'none',
            scrollTrigger: { trigger: wrapper, start: 'top top', end: () => `+=${distance()}`, scrub: true },
        })

        stage.reviewsTrigger = slide.scrollTrigger

        cards.forEach(card => {

            ScrollTrigger.create({
                trigger: card,
                containerAnimation: slide,
                start: 'left 52%',
                end: 'right 48%',
                toggleClass: 'active',
            })

        })

        return () => {
            ScrollTrigger.removeEventListener('refreshInit', reserveHeight)
            wrapper.style.height = ''
            stage.classList.remove('is-pinned')
            delete stage.reviewsTrigger
        }

    })

}

export default {
    canAnimate,
    reviews,
    refresh,
    reveal,
    hero,
    projects,
    process,
}
