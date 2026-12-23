import SmoothScroll from './smooth-scroll.js'

/**
 * Navegação das avaliações sem depender da rodinha do mouse:
 * arrastar com o mouse, setas, clique na barra de progresso, clique num card e teclado (← →).
 *
 * No desktop a trilha anda pelo scroll vertical (ScrollTrigger fixo), então tudo aqui
 * converte "ir pro card X" em posição de scroll da página. Sem a fixação (celular ou
 * movimento reduzido), a própria seção rola na horizontal.
 */

const DRAG_THRESHOLD = 6

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

const mount = (stage) => {

    if(!stage) return

    const track = stage.querySelector('[data-reviews]')
    const prev = stage.querySelector('[data-reviews-prev]')
    const next = stage.querySelector('[data-reviews-next]')
    const bar = stage.querySelector('.reviews-progress .bar')
    const count = stage.querySelector('[data-reviews-count]')
    const fill = stage.querySelector('.reviews-progress .fill')

    const cards = () => [...track.querySelectorAll('.review')]

    // ScrollTrigger guardado pelo Animations.reviews enquanto a seção está fixada
    const pinned = () => stage.classList.contains('is-pinned') ? stage.reviewsTrigger : null

    const current = () => {

        const total = cards().length
        const trigger = pinned()

        // Pela posição de scroll (trigger.progress só atualiza no próximo frame)
        if(trigger){
            const progress = clamp((window.scrollY - trigger.start) / ((trigger.end - trigger.start) || 1), 0, 1)
            return Math.round(progress * (total - 1))
        }

        const center = stage.scrollLeft + stage.clientWidth / 2
        let closest = 0
        let smallest = Infinity

        cards().forEach((card, index) => {

            const distance = Math.abs(card.offsetLeft + card.offsetWidth / 2 - center)

            if(distance < smallest){
                smallest = distance
                closest = index
            }

        })

        return closest

    }

    const goTo = (index, behavior = 'smooth') => {

        const list = cards()

        if(list.length === 0) return

        const target = clamp(index, 0, list.length - 1)
        const trigger = pinned()

        if(trigger){

            const progress = list.length > 1 ? target / (list.length - 1) : 0

            SmoothScroll.to(trigger.start + (trigger.end - trigger.start) * progress, { immediate: behavior === 'instant' })

            return

        }

        const card = list[target]

        stage.scrollTo({ left: card.offsetLeft - (stage.clientWidth - card.offsetWidth) / 2, behavior })

    }

    const updateControls = () => {

        const total = cards().length
        const index = current()

        if(prev) prev.disabled = index <= 0
        if(next) next.disabled = index >= total - 1

        // Fixada, quem atualiza contador e barra é o ScrollTrigger
        if(!pinned() && total > 0){
            count.textContent = String(index + 1).padStart(2, '0')
            fill.style.transform = `scaleX(${total > 1 ? index / (total - 1) : 1})`
            cards().forEach((card, position) => card.classList.toggle('active', position === index))
        }

    }

    prev?.addEventListener('click', () => goTo(current() - 1))
    next?.addEventListener('click', () => goTo(current() + 1))

    bar?.addEventListener('click', (event) => {

        const rect = bar.getBoundingClientRect()
        const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1)

        goTo(Math.round(ratio * (cards().length - 1)))

    })

    // Arrastar com o mouse (no toque o navegador já faz isso sozinho)
    let drag = null
    let justDragged = false

    stage.addEventListener('pointerdown', (event) => {

        if(event.pointerType !== 'mouse' || event.button !== 0) return
        if(event.target.closest('a, button, .reviews-progress')) return

        event.preventDefault()

        drag = {
            x: event.clientX,
            start: pinned() ? window.scrollY : stage.scrollLeft,
            moved: false,
        }

    })

    window.addEventListener('pointermove', (event) => {

        if(!drag) return

        const deltaX = event.clientX - drag.x

        if(!drag.moved && Math.abs(deltaX) < DRAG_THRESHOLD) return

        drag.moved = true
        stage.classList.add('is-dragging')

        const trigger = pinned()

        if(trigger){
            SmoothScroll.to(clamp(drag.start - deltaX, trigger.start, trigger.end), { immediate: true })
        } else {
            stage.scrollLeft = drag.start - deltaX
        }

    })

    const endDrag = () => {

        if(!drag) return

        const moved = drag.moved

        drag = null
        stage.classList.remove('is-dragging')

        if(moved){
            justDragged = true
            setTimeout(() => justDragged = false, 0)
            goTo(current())
        }

    }

    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)

    // Depois de arrastar, o clique que vem junto não conta; card de lado vira o atual
    stage.addEventListener('click', (event) => {

        if(justDragged){
            event.preventDefault()
            event.stopPropagation()
            return
        }

        const card = event.target.closest('.review')

        if(!card || event.target.closest('a, button')) return

        const index = cards().indexOf(card)

        if(index !== current()) goTo(index)

    }, true)

    // Teclado: ← → enquanto a seção ocupa a tela
    window.addEventListener('keydown', (event) => {

        if(event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        if(event.target.closest?.('input, textarea, [contenteditable]')) return

        const rect = stage.getBoundingClientRect()
        const inView = rect.top < window.innerHeight * .5 && rect.bottom > window.innerHeight * .5

        if(!inView) return

        event.preventDefault()
        goTo(current() + (event.key === 'ArrowRight' ? 1 : -1))

    })

    window.addEventListener('scroll', updateControls, { passive: true })
    stage.addEventListener('scroll', updateControls, { passive: true })

    updateControls()

}

export default {
    mount,
}
