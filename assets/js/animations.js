import SmoothScroll from './smooth-scroll.js'
import Perf from './perf.js'

const { gsap, ScrollTrigger } = window

const enabled = Boolean(gsap && ScrollTrigger)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if(enabled) gsap.registerPlugin(ScrollTrigger)

/** GSAP carregou e o usuário não pediu pra reduzir movimento */
const canAnimate = () => enabled && !reduceMotion

const DESKTOP = '(min-width: 854px)'
/** Projeto fora de cena (o CSS esconde, os voxels pausam) */
const OFF = 'is-off'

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

    // No celular o toque rola direto na placa de vídeo e o texto, movido por aqui, chegava
    // atrasado e tremia
    if(!canAnimate() || !header || !window.matchMedia(DESKTOP).matches) return

    gsap.to(header.querySelector('.content'), {
        yPercent: 18,
        opacity: .2,
        ease: 'none',
        scrollTrigger: { trigger: header, start: 'top top', end: 'bottom top', scrub: true },
    })

}

/** Rolagem de cada projeto no palco, em alturas de tela */
const SCENE_SCREENS = 1.15
/** Tempo mínimo (s) pra atravessar um projeto girando a roda do mouse sem parar: quanto maior, mais calma a animação */
const SCENE_SECONDS = 2.6
/** O palco começa a animar um pouco antes de travar no topo (fração da tela) */
const STAGE_LEAD = .55

const vw = (amount) => () => window.innerWidth * amount
const vh = (amount) => () => window.innerHeight * amount

/**
 * Coreografia de cada arranjo (as posições ficam no CSS, .scene-*):
 * from: de onde o quadro vem; rest: pose ao chegar; drift: pra onde escorrega enquanto é lido;
 * leave: como o quadro sai de cena; infoLeave: como o texto sai.
 */
const SCENES = {
    // Entra de lado e a câmera atravessa o quadro na saída
    right: {
        from: { x: vw(.6), z: -500, rotateY: -80, rotateX: 12 },
        rest: { x: 0, z: 0, rotateY: -18, rotateX: 5 },
        drift: { rotateY: -8, rotateX: 1 },
        leave: { scale: 1.8, x: vw(-.12) },
        infoLeave: { x: vw(-.25) },
    },
    // Vem rodando do outro lado
    left: {
        from: { x: vw(-.6), y: vh(.2), rotateY: 75, rotateZ: -22 },
        rest: { x: 0, y: 0, rotateY: 18, rotateZ: 0 },
        drift: { rotateY: 7, rotateZ: 0 },
        leave: { x: vw(-.6), rotate: -14 },
        infoLeave: { y: vh(-.25) },
    },
    // Nasce deitado no horizonte e levanta
    horizon: {
        from: { y: vh(.42), z: -1600, rotateX: 78 },
        rest: { y: 0, z: 0, rotateX: 10 },
        drift: { rotateX: 0 },
        leave: { y: vh(-.7), scale: .85 },
        infoLeave: { y: vh(.25) },
    },
    // Começa colado na câmera e recua
    zoom: {
        from: { x: vw(-.22), scale: 2.6, rotateY: 14 },
        rest: { x: 0, scale: 1, rotateY: -12 },
        drift: { scale: .97, rotateY: -5 },
        leave: { x: vw(.6), rotate: 10 },
        infoLeave: { x: vw(-.25) },
    },
    // Cai de cima e, na saída, some no horizonte
    poster: {
        from: { y: vh(-.95), rotateX: -45, rotateZ: 14 },
        rest: { y: 0, rotateX: 4, rotateZ: -2 },
        drift: { rotateX: 0, rotateZ: 0 },
        leave: { scale: .15, y: vh(.12) },
        infoLeave: { y: vh(-.2) },
    },
    // Dá meia-volta no próprio eixo vindo do fundo
    spin: {
        from: { z: -1400, rotateY: -200, rotateX: 10 },
        rest: { z: 0, rotateY: 16, rotateX: 3 },
        drift: { rotateY: 5, rotateX: 0 },
        leave: { y: vh(.8), rotate: 8 },
        infoLeave: { x: vw(.25) },
    },
    // Última cena, "o próximo é o seu": levanta do chão e fica (não tem saída)
    next: {
        from: { y: vh(.5), z: -1200, rotateX: 70 },
        rest: { y: 0, z: 0, rotateX: 12 },
        drift: { rotateX: 0 },
    },
}

/**
 * Quebra o texto em <span> pra animar aos poucos; leitor de tela continua lendo a frase inteira.
 * Devolve os pedaços: palavras, ou letras (agrupadas por palavra, pra não quebrar linha no meio).
 */
const split = (element, byLetter = false) => {

    if(!element.dataset.split){

        const text = element.textContent.trim()
        const spoken = document.createElement('span')
        const visual = document.createElement('span')

        spoken.className = 'sr-only'
        spoken.textContent = text
        visual.setAttribute('aria-hidden', 'true')

        text.split(/\s+/).forEach((word, index) => {

            const piece = document.createElement('span')

            piece.className = 'word'

            if(byLetter) piece.append(...[...word].map(letter => {
                const span = document.createElement('span')
                span.className = 'letter'
                span.textContent = letter
                return span
            }))
            else piece.textContent = word

            if(index) visual.append(' ')
            visual.append(piece)

        })

        element.replaceChildren(spoken, visual)
        element.dataset.split = 'true'

    }

    return element.querySelectorAll(byLetter ? '.letter' : '.word')

}

/** Entrada, permanência e saída de um projeto na linha do tempo do palco (1 unidade = 1 projeto) */
const addScene = (timeline, panel, index, isLast) => {

    const name = Object.keys(SCENES).find(key => panel.classList.contains(`scene-${key}`))
    const { from, rest, drift, leave, infoLeave } = SCENES[name]
    const find = (selector) => panel.querySelector(selector)

    const media = find('.panel-media')
    const frame = find('.frame')
    const info = find('.panel-info')
    const start = index ? index - .1 : 0
    const late = { immediateRender: false }

    // Entra: quadro primeiro, depois os dados, um de cada vez
    timeline
        .fromTo(find('.panel-glow'), { opacity: 0, scale: 2 }, { opacity: 1, scale: 4, duration: .3 }, start)
        .fromTo(find('.panel-number'), { xPercent: 45 }, { xPercent: -30, duration: 1.15 }, start)
        .fromTo(find('.panel-number'), { opacity: 0 }, { opacity: .45, duration: .15 }, start)
        .fromTo(frame, { opacity: 0 }, { opacity: 1, duration: .08 }, start)
        .fromTo(frame, from, { ...rest, duration: .34, ease: 'power2.out' }, start)
        .fromTo(find('.mini-title'), { opacity: 0, x: -40 }, { opacity: 1, x: 0, duration: .08 }, start + .14)
        .fromTo(split(find('.name'), true),
            { opacity: 0, y: 70, rotateX: -90 },
            { opacity: 1, y: 0, rotateX: 0, duration: .1, ease: 'back.out(1.6)', stagger: { amount: .1 } }, start + .16)
        .fromTo(split(find('.description')), { opacity: 0 }, { opacity: 1, duration: .04, stagger: { amount: .16 } }, start + .27)
        .fromTo(find('.cta'), { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .08, ease: 'power2.out' }, start + .46)

    const techs = panel.querySelectorAll('.tech')

    if(techs.length) timeline.fromTo(techs,
        { opacity: 0, scale: .4 },
        { opacity: 1, scale: 1, duration: .06, ease: 'back.out(2)', stagger: { amount: .1 } }, start + .36)

    // Fica: o quadro continua vivo enquanto a pessoa lê
    timeline.fromTo(frame, Object.fromEntries(Object.keys(drift).map(key => [key, rest[key]])), { ...drift, duration: .5, ...late }, start + .34)

    // Flutuantes: os mais "perto" (--d maior) andam e giram mais com o scroll
    panel.querySelectorAll('.floater').forEach(floater => {

        const depth = parseFloat(floater.style.getPropertyValue('--d')) || .5

        timeline
            .fromTo(floater, { y: depth * 260, rotate: 0 }, { y: depth * -260, rotate: depth * 120 * (index % 2 ? -1 : 1), duration: 1.15 }, start)
            .fromTo(floater, { opacity: 0 }, { opacity: 1, duration: .12 }, start + .05)

        if(!isLast) timeline.fromTo(floater, { opacity: 1 }, { opacity: 0, duration: .1, ...late }, index + .9)

    })

    if(isLast) return

    // Sai: abre espaço pro próximo, que já vem chegando
    timeline
        .fromTo(info, { x: 0, y: 0, opacity: 1 }, { ...infoLeave, opacity: 0, duration: .16, ease: 'power2.in', ...late }, index + .82)
        .fromTo(media, { x: 0, y: 0, scale: 1, rotate: 0 }, { ...leave, duration: .22, ease: 'power2.in', ...late }, index + .83)
        .fromTo(media, { opacity: 1 }, { opacity: 0, duration: .09, ...late }, index + .96)
        .fromTo(find('.panel-number'), { opacity: .45 }, { opacity: 0, duration: .1, ...late }, index + .92)
        .fromTo(find('.panel-glow'), { opacity: 1 }, { opacity: 0, duration: .15, ...late }, index + .9)

}

/**
 * Projetos num palco só: a tela trava (CSS sticky) e o scroll conduz a cena. Cada projeto entra,
 * mostra os dados aos poucos e dá lugar ao próximo, cada um com a sua coreografia (SCENES).
 * No celular viram uma sequência normal: quadro e texto entram uma vez, de lados alternados.
 */
const projects = (container) => {

    if(!canAnimate() || !container) return

    const panels = [...container.querySelectorAll('.project-panel')]
    const rail = [...container.querySelectorAll('[data-scene]')]
    const mm = gsap.matchMedia()

    if(panels.length === 0) return

    mm.add(DESKTOP, () => {

        container.classList.add('is-cinema')

        const reserveHeight = () => container.style.height = `${window.innerHeight * (panels.length * SCENE_SCREENS + 1 - STAGE_LEAD)}px`

        reserveHeight()
        ScrollTrigger.addEventListener('refreshInit', reserveHeight)

        let current = -1

        // Só quem está em cena é desenhado: no máximo dois projetos, na troca
        const update = () => {

            const time = timeline.time()
            const next = Math.min(panels.length - 1, Math.floor(time + .05))

            panels.forEach((panel, index) => {
                panel.classList.toggle(OFF, time < index - .1 || (time > index + 1.06 && index < panels.length - 1))
            })

            if(next === current) return

            current = next
            rail.forEach((button, index) => button.toggleAttribute('aria-current', index === current))
            // Deixa a print do próximo decodificada, pra não engasgar na entrada
            panels[current + 1]?.querySelector('.image')?.decode?.().catch(() => {})

        }

        const timeline = gsap.timeline({
            defaults: { ease: 'none' },
            onUpdate: () => update(),
            scrollTrigger: {
                trigger: container,
                start: `top ${STAGE_LEAD * 100}%`,
                end: 'bottom bottom',
                scrub: .4,
                invalidateOnRefresh: true,
                onRefresh: () => update(),
            },
        })

        panels.forEach((panel, index) => addScene(timeline, panel, index, index === panels.length - 1))
        timeline.set({}, {}, panels.length)
        update()

        // Trilho e links "#projeto-..." param no meio da cena, com todos os dados já na tela
        panels.forEach((panel, index) => SmoothScroll.setPosition(panel, () => {
            const { start, end } = timeline.scrollTrigger
            return start + (end - start) * (index + .62) / panels.length
        }))

        // Roda do mouse: rolando rápido, as cenas passavam antes de dar pra ver a animação
        SmoothScroll.setSpeedLimit(() => ({
            start: timeline.scrollTrigger.start,
            end: timeline.scrollTrigger.end,
            speed: window.innerHeight * SCENE_SCREENS / SCENE_SECONDS,
        }))

        const jump = (event) => {

            const button = event.target.closest('[data-scene]')

            if(!button) return

            SmoothScroll.to(panels[button.dataset.scene])

        }

        container.addEventListener('click', jump)

        return () => {
            ScrollTrigger.removeEventListener('refreshInit', reserveHeight)
            container.removeEventListener('click', jump)
            SmoothScroll.setSpeedLimit(null)
            container.classList.remove('is-cinema')
            container.style.height = ''
            panels.forEach(panel => {
                panel.classList.remove(OFF)
                SmoothScroll.setPosition(panel, null)
            })
        }

    })

    // No celular cada projeto entra uma vez só, sem acompanhar a rolagem: recalcular o quadro a cada
    // movimento do dedo era o que travava. No fim o clearProps devolve a camada pra placa de vídeo
    mm.add('(max-width: 853px)', () => {

        panels.forEach((panel, index) => {

            const side = index % 2 ? -1 : 1
            const enter = (element, x) => gsap.from(element, {
                x,
                opacity: 0,
                duration: .6,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                // Só mexe no elemento quando ele vai entrar: 26 blocos esperando escondidos custavam
                // em todo quadro, na página inteira
                immediateRender: false,
                scrollTrigger: { trigger: element, start: 'top 102%', once: true },
            })

            enter(panel.querySelector('.frame'), side * 60)
            enter(panel.querySelector('.panel-info'), side * -40)

        })

    })

    container.querySelectorAll('img').forEach(image => {

        if(!image.complete) image.addEventListener('load', refreshIfResized, { once: true })

    })

    floatersFollowMouse(container)

}

/**
 * Parallax de mouse dos flutuantes: desloca cada um proporcional à profundidade (--d).
 * O transform vai direto no elemento, e só nos projetos em cena: uma variável CSS no container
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

                if(panel.classList.contains(OFF)) return

                floaters.get(panel).forEach(({ element, reach }) => {
                    element.style.transform = `translate3d(${(pointer.x * reach).toFixed(1)}px, ${(pointer.y * reach).toFixed(1)}px, 0)`
                })

            })
        })

    }, { passive: true })

}

/**
 * Árvore dos serviços: o tronco cresce com o scroll e cada galho brota quando ele chega lá
 * (o desenho dos galhos e folhas é transição em CSS, ligada pela classe "lit").
 */
const services = (tree) => {

    if(!canAnimate() || !tree) return

    tree.classList.add('is-growing')

    gsap.fromTo(tree.querySelector('.tree-lines'), { '--grow': 0 }, {
        '--grow': 1,
        ease: 'none',
        scrollTrigger: { trigger: tree, start: 'top 65%', end: 'bottom 72%', scrub: .3 },
    })

    const light = (element, branch) => ScrollTrigger.create({
        trigger: element,
        start: 'top 68%',
        onEnter: () => [element, branch()].forEach(target => target?.classList.add('lit')),
        onLeaveBack: () => [element, branch()].forEach(target => target?.classList.remove('lit')),
    })

    tree.querySelectorAll('.service').forEach(service => {
        light(service, () => tree.querySelector(`[data-branch="${service.dataset.service}"]`))
    })

    light(tree.querySelector('.tree-top'), () => null)

}

/**
 * Duração de cada etapa do processo na linha do tempo, com folga pra ler a cena depois de
 * montada. Uma unidade = STEP_SCREENS alturas de tela de rolagem.
 */
const STEP_SPANS = [1.6, 2.2, 1.3, 1.5]
const STEP_SCREENS = .9

/**
 * Processo: o navegador vazio vira um site no ar conforme as etapas passam (STEP_SPANS). No desktop o palco trava na tela; no celular o navegador fica preso no
 * topo e as etapas passam embaixo. Sem animação, o CSS já mostra o site pronto.
 */
const process = (section) => {

    const stage = section?.querySelector('[data-process-stage]')
    const list = section?.querySelector('[data-process]')
    const screen = section?.querySelector('.process-screen')

    if(!canAnimate() || !screen) return

    const steps = [...list.querySelectorAll('[data-step]')]
    const starts = steps.map((_, index) => STEP_SPANS.slice(0, index).reduce((total, span) => total + span, 0))
    const total = STEP_SPANS.reduce((sum, span) => sum + span, 0)
    const [, plan, development, delivery] = starts
    const all = (selector) => screen.parentElement.querySelectorAll(selector)
    const late = { immediateRender: false }

    /** Sem scrollTrigger a linha do tempo nasce parada, e quem chama decide quando ela anda */
    const build = (scrollTrigger) => {

        section.classList.add('is-animated')

        const mark = (current) => {

            steps.forEach((step, index) => {
                step.classList.toggle('lit', index <= current)
                step.classList.toggle('is-current', index === current)
                step.classList.toggle('is-past', index < current)
            })

        }

        const update = () => mark(Math.max(0, starts.findLastIndex(start => timeline.time() + .02 >= start)))

        const timeline = gsap.timeline({
            defaults: { ease: 'none' },
            ...(scrollTrigger
                ? { onUpdate: () => update(), scrollTrigger: { scrub: .4, invalidateOnRefresh: true, ...scrollTrigger } }
                : { paused: true }),
        })

        // O giro redesenha o navegador inteiro a cada quadro: só onde sobra placa de vídeo
        if(scrollTrigger && !Perf.isLite()) timeline.fromTo(screen, { rotateY: -24, rotateX: 10 }, { rotateY: 0, rotateX: 0, duration: delivery }, 0)

        timeline

            // 1. Conversa: a ideia chega
            .fromTo(all('.bubble'), { opacity: 0, y: 40, scale: .7 }, { opacity: 1, y: 0, scale: 1, duration: .12, ease: 'back.out(1.6)', stagger: .2 }, .02)
            .fromTo(all('.bubble'), { opacity: 1, y: 0, scale: 1 }, { opacity: 0, y: -60, scale: .5, duration: .14, ease: 'power2.in', stagger: .03, ...late }, plan - .15)

            // 2. Planejamento: o plano é montado no quadro...
            .fromTo(all('.board .card'), { opacity: 0, y: 50, scale: .85 }, { opacity: 1, y: 0, scale: 1, duration: .1, ease: 'back.out(1.5)', stagger: .07 }, plan + 0)
            .fromTo(all('.scope path'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .06, stagger: .08 }, plan + 0.22)
            .fromTo(all('.scope span'), { opacity: .4 }, { opacity: 1, duration: .06, stagger: .08 }, plan + 0.22)
            .fromTo(all('.map .node'), { opacity: 0 }, { opacity: 1, duration: .06, stagger: .08 }, plan + 0.29)
            .fromTo(all('.map .link'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .1, stagger: .06 }, plan + 0.38)
            .fromTo(all('.tools span'), { opacity: 0, scale: .3 }, { opacity: 1, scale: 1, duration: .07, ease: 'back.out(2.5)', stagger: .05 }, plan + 0.48)
            .fromTo(all('.gantt span'), { scaleX: 0 }, { scaleX: 1, duration: .1, ease: 'power2.out', stagger: .08 }, plan + 0.54)
            .fromTo(all('.flag'), { opacity: 0, y: -24 }, { opacity: 1, y: 0, duration: .06, ease: 'back.out(3)' }, plan + 0.96)
            // ...e vira o rascunho da página
            .fromTo(all('.board .card'), { opacity: 1, y: 0, scale: 1 }, { opacity: 0, y: -30, scale: .8, duration: .08, ease: 'power2.in', stagger: .015, ...late }, development - .36)
            .fromTo(all('.wire'), { opacity: 0, scale: .6 }, { opacity: 1, scale: 1, duration: .08, ease: 'power2.out', stagger: { amount: .12 } }, development - .28)

            // 3. Desenvolvimento: o código corre e as partes ganham cor
            .fromTo(all('.code'), { yPercent: 125 }, { yPercent: 0, duration: .14, ease: 'power2.out' }, development + 0)
            .fromTo(all('.code p'), { opacity: 0, x: -16 }, { opacity: 1, x: 0, duration: .05, stagger: { amount: .56 } }, development + 0.13)
            .fromTo(all('.wire em'), { opacity: 1 }, { opacity: 0, duration: .06, stagger: { amount: .56 }, ...late }, development + 0.18)
            .fromTo(all('.fill'), { scaleX: 0 }, { scaleX: 1, duration: .14, ease: 'power2.out', stagger: { amount: .56 } }, development + 0.18)
            .fromTo(all('.code'), { yPercent: 0 }, { yPercent: 125, duration: .1, ease: 'power2.in', ...late }, delivery - .1)

            // 4. Entrega: a loja abre, alguém compra e o pedido chega
            .fromTo(all('.wire'), { opacity: 1 }, { opacity: 0, duration: .1, ...late }, delivery)
            .fromTo(all('.ghost'), { opacity: 1 }, { opacity: 0, duration: .1, ...late }, delivery + 0.02)
            .fromTo(all('.real'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: .1, ease: 'power2.out', stagger: { amount: .16 } }, delivery + 0.02)
            .fromTo(all('.mini-sun'), { yPercent: 90 }, { yPercent: 0, duration: .3, ease: 'power2.out' }, delivery + 0.04)
            .fromTo(all('.hero-product'), { yPercent: -70, rotate: -18, opacity: 0 }, { yPercent: 0, rotate: 0, opacity: 1, duration: .2, ease: 'back.out(1.6)' }, delivery + 0.14)
            .fromTo(all('.draft'), { opacity: 1 }, { opacity: 0, duration: .06 }, delivery + 0.08)
            .fromTo(all('.live'), { opacity: 0, scale: .4 }, { opacity: 1, scale: 1, duration: .1, ease: 'back.out(2.5)' }, delivery + 0.1)
            .fromTo(all('.pointer'), { opacity: 0, x: 200, y: 120 }, { opacity: 1, x: 0, y: 0, duration: .2, ease: 'power2.out' }, delivery + 0.32)
            .fromTo(all('.b-button'), { scale: 1 }, { scale: .9, duration: .03, repeat: 1, yoyo: true, ...late }, delivery + 0.54)
            .fromTo(all('.badge'), { opacity: 0, scale: 0 }, { opacity: 1, scale: 1, duration: .07, ease: 'back.out(3)' }, delivery + 0.6)
            .fromTo(all('.toast'), { opacity: 0, y: 70 }, { opacity: 1, y: 0, duration: .1, ease: 'back.out(1.6)' }, delivery + 0.66)
            .set({}, {}, total)

        // O traço de cada etapa chega na próxima bolinha bem na hora em que ela acende
        if(scrollTrigger) steps.forEach((step, index) => timeline.fromTo(step, { '--fill': 0 }, { '--fill': 1, duration: STEP_SPANS[index] }, starts[index]))

        mark(0)

        const clear = () => {
            section.classList.remove('is-animated')
            steps.forEach(step => step.classList.remove('lit', 'is-current', 'is-past'))
        }

        return { timeline, mark, clear }

    }

    // No celular a altura de cada etapa segue a duração dela
    steps.forEach((step, index) => step.style.setProperty('--span', STEP_SPANS[index]))

    const mm = gsap.matchMedia()

    mm.add(DESKTOP, () => {

        const wrapper = stage.parentElement
        const reserveHeight = () => wrapper.style.height = `${window.innerHeight * (total * STEP_SCREENS + 1)}px`

        reserveHeight()
        ScrollTrigger.addEventListener('refreshInit', reserveHeight)

        const { clear } = build({ trigger: wrapper, start: 'top 45%', end: 'bottom bottom' })

        return () => {
            ScrollTrigger.removeEventListener('refreshInit', reserveHeight)
            wrapper.style.height = ''
            clear()
        }

    })

    // No celular a rolagem só escolhe a etapa; a cena dela toca sozinha até ficar completa. Presa ao
    // dedo, eram dezenas de elementos recalculados a cada movimento
    mm.add('(max-width: 853px)', () => {

        const { timeline, mark, clear } = build()
        const trail = document.createElement('div')

        trail.className = 'process-trail'
        trail.innerHTML = `<i class="fill"></i>${'<b></b>'.repeat(steps.length)}`
        screen.after(trail)

        const fill = trail.querySelector('.fill')
        const dots = trail.querySelectorAll('b')

        // Onde cada cena está completa: logo antes de começar a dar lugar à próxima
        const scenes = [plan - .16, development - .37, delivery - .11, total]
        let current = -1

        const play = (index) => {

            if(index === current) return

            const target = scenes[index]
            // Voltando, ou pulando etapas, não faz a pessoa esperar o caminho todo
            const isNext = index === current + 1

            current = index
            mark(index)
            dots.forEach((dot, position) => dot.classList.toggle('lit', position <= index))
            timeline.tweenTo(target, { duration: isNext ? Math.abs(target - timeline.time()) * 1.1 : .7, ease: 'none', overwrite: true })

        }

        const trigger = ScrollTrigger.create({
            trigger: list,
            // Começa um pouco antes de a primeira etapa parar embaixo do navegador
            start: () => `top ${(parseFloat(getComputedStyle(steps[0]).top) || window.innerHeight * .6) + 120}px`,
            end: () => `+=${steps.reduce((height, step) => height + step.offsetHeight, 0) + 120}`,
            invalidateOnRefresh: true,
            onUpdate: ({ progress, isActive }) => {

                const index = Math.max(0, starts.findLastIndex(start => progress * total >= start))
                const inside = Math.min(1, (progress * total - starts[index]) / STEP_SPANS[index])

                fill.style.transform = `scaleX(${(index + inside) / steps.length})`

                if(isActive || progress > 0) play(index)

            },
            onEnter: () => play(0),
        })

        return () => {
            trigger.kill()
            trail.remove()
            clear()
        }

    })

}

/** Ganchos entre seções: a frase acende palavra por palavra com o scroll */
const hooks = (elements) => {

    if(!canAnimate()) return

    elements.forEach(element => {

        const words = [...element.querySelectorAll('.hook-line')].flatMap(line => [...split(line)])

        gsap.fromTo(words, { opacity: .1, y: 24 }, {
            opacity: 1,
            y: 0,
            ease: 'none',
            stagger: .5,
            scrollTrigger: { trigger: element, start: 'top 70%', end: 'center 45%', scrub: .4 },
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

    // No celular a seção rola de lado: a palavra gigante do fundo anda junto, até mostrar o fim
    mm.add('(max-width: 853px)', () => {

        const slideWord = () => {

            const progress = stage.scrollLeft / Math.max(1, stage.scrollWidth - stage.clientWidth)
            const hidden = Math.max(0, word.offsetWidth - stage.clientWidth * .95)

            word.style.transform = `translateX(${-progress * hidden}px)`

        }

        stage.addEventListener('scroll', slideWord, { passive: true })
        slideWord()

        return () => {
            stage.removeEventListener('scroll', slideWord)
            word.style.transform = ''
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
    services,
    process,
    hooks,
}
