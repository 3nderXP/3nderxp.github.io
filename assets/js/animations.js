const { gsap, ScrollTrigger } = window

const enabled = Boolean(gsap && ScrollTrigger)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if(enabled) gsap.registerPlugin(ScrollTrigger)

/** GSAP carregou e o usuário não pediu pra reduzir movimento */
const canAnimate = () => enabled && !reduceMotion

const PANEL_TOP = '6%'
const DESKTOP = '(min-width: 854px)'

const refresh = () => {

    if(enabled) ScrollTrigger.refresh()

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

    mm.add(DESKTOP, () => {

        panels.forEach((panel, index) => {

            const card = panel.querySelector('.panel-card')
            const frame = panel.querySelector('.frame')
            const info = panel.querySelector('.panel-info')
            const number = panel.querySelector('.panel-number')
            const next = panels[index + 1]

            gsap.fromTo(frame,
                { yPercent: 30, rotateY: -40, rotateX: 18, scale: .78 },
                { yPercent: 0, rotateY: -12, rotateX: 4, scale: 1, ease: 'none',
                  scrollTrigger: { trigger: panel, start: 'top bottom', end: `top ${PANEL_TOP}`, scrub: true } },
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

            if(!next) return

            ScrollTrigger.create({
                trigger: panel,
                start: `top ${PANEL_TOP}`,
                endTrigger: panels[panels.length - 1],
                end: `top ${PANEL_TOP}`,
                pin: true,
                pinSpacing: false,
            })

            gsap.to(card, {
                scale: .9,
                '--dim': .7,
                ease: 'none',
                scrollTrigger: { trigger: next, start: 'top bottom', end: `top ${PANEL_TOP}`, scrub: true },
            })

        })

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

        if(!image.complete) image.addEventListener('load', refresh, { once: true })

    })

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

export default {
    canAnimate,
    refresh,
    reveal,
    hero,
    projects,
    process,
}
