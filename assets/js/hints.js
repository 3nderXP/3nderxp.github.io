
/**
 * Convites de uso: a seta em voxel que avisa que tem mais pra baixo e o destaque dos botões
 * principais (as animações ficam no CSS e só rodam com o botão na tela).
 */

import SmoothScroll from './smooth-scroll.js'

const FIRST_DELAY = 1500
const IDLE_DELAY = 4000

/** Seta em pixel art: cada # é um cubo, com luz em cima e sombra embaixo */
const ARROW = [
    '##.......##',
    '###.....###',
    '.###...###.',
    '..###.###..',
    '...#####...',
    '....###....',
    '.....#.....',
]

const arrowSVG = () => {

    const filled = (x, y) => ARROW[y]?.[x] === '#'
    const cells = { light: '', face: '', shade: '' }

    ARROW.forEach((row, y) => [...row].forEach((cell, x) => {

        if(cell !== '#') return

        cells[filled(x, y - 1) ? 'face' : 'light'] += `M${x} ${y}h1v1h-1z`
        if(!filled(x, y + 1)) cells.shade += `M${x} ${y + 1}h1v1h-1z`

    }))

    return `<svg viewBox="0 0 11 8" aria-hidden="true"><path fill="#6a1b9a" d="${cells.shade}"/><path fill="#ff3cac" d="${cells.face}"/><path fill="#ff9ad5" d="${cells.light}"/></svg>`

}

/**
 * Aparece no topo da página e sempre que a pessoa para de rolar por um tempo no meio dela.
 * No contato e no fim da página não: ali o convite é outro, ou não tem mais o que ver.
 */
const mountScroll = () => {

    const hint = document.createElement('button')

    hint.type = 'button'
    hint.className = 'scroll-hint'
    hint.setAttribute('aria-label', 'Rolar pra baixo')
    hint.innerHTML = `<span>Role pra descer</span>${arrowSVG()}`
    document.body.append(hint)

    let timer = null

    const atTop = () => window.scrollY < 40

    const contact = document.querySelector('#contato')

    const hasMore = () => {

        const { top, bottom } = contact?.getBoundingClientRect() ?? { top: Infinity, bottom: Infinity }
        const middle = window.innerHeight / 2
        const left = document.documentElement.scrollHeight - window.scrollY - window.innerHeight

        return left > window.innerHeight * .8 && !(top < middle && bottom > middle)

    }

    const show = () => {

        const top = atTop()

        if(!top && !hasMore()) return

        hint.classList.toggle('with-label', top)
        hint.classList.add('show')

    }

    const schedule = () => {
        clearTimeout(timer)
        timer = setTimeout(show, atTop() ? FIRST_DELAY : IDLE_DELAY)
    }

    window.addEventListener('scroll', () => {
        hint.classList.remove('show')
        schedule()
    }, { passive: true })

    hint.addEventListener('click', () => {
        const next = atTop() ? document.querySelector('#content') : null
        SmoothScroll.to(next ?? window.scrollY + window.innerHeight * .9)
    })

    schedule()

}

/** Liga o brilho dos botões principais só enquanto estão na tela */
const mountButtons = () => {

    const observer = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
        target.classList.toggle('in-view', isIntersecting)
    }))

    document.querySelectorAll('.btn.primary, #header .button.highlight').forEach(button => observer.observe(button))

}

export default {
    mountScroll,
    mountButtons,
}
