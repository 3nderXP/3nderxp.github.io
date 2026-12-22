import Github from './github.js'
import Sections from './sections.js'
import Utils from './utils.js'

const BATCH = 6

/**
 * Repositórios numa faixa horizontal. Começa com 6; o botão "Carregar mais" (embaixo,
 * separado do link pro GitHub) traz a próxima leva pra direita, e chegar no fim da faixa
 * rolando também carrega. Em cima: quantos estão na tela e setas pra rolar.
 * Os commits ao vivo de cada leva são buscados só quando ela entra.
 */
const mount = async (container, repos) => {

    const section = container.closest('section') || document
    const button = section.querySelector('[data-repos-more]')
    const label = button?.querySelector('[data-repos-more-label]')

    const bar = Utils.toHTML(`<div class="repos-bar">
        <div class="repos-count">
            <span data-repos-count></span>
            <i class="repos-meter" aria-hidden="true"><b data-repos-meter></b></i>
        </div>
        <div class="repos-arrows">
            <button type="button" class="nav" data-repos-prev aria-label="Rolar repositórios pra esquerda">‹</button>
            <button type="button" class="nav" data-repos-next aria-label="Rolar repositórios pra direita">›</button>
        </div>
    </div>`)

    container.before(bar)

    const prev = bar.querySelector('[data-repos-prev]')
    const next = bar.querySelector('[data-repos-next]')

    let shown = 0
    let loading = false
    let lastObserver = null

    const updateArrows = () => {

        const max = container.scrollWidth - container.clientWidth

        prev.disabled = container.scrollLeft <= 2
        next.disabled = container.scrollLeft >= max - 2

    }

    const update = () => {

        const left = repos.length - shown

        bar.querySelector('[data-repos-count]').textContent = `${shown} de ${repos.length} repositórios`
        bar.querySelector('[data-repos-meter]').style.width = `${shown / repos.length * 100}%`

        if(button){
            button.hidden = left <= 0
            if(label) label.textContent = `Carregar mais ${Math.min(BATCH, left)}`
        }

        updateArrows()

    }

    const loadNext = async ({ scroll = false } = {}) => {

        if(loading || shown >= repos.length) return

        loading = true
        button?.classList.add('is-loading')
        if(button) button.disabled = true

        const batch = repos.slice(shown, shown + BATCH)

        // Commits ao vivo só dessa leva; se a API negar, fica a contagem salva
        try {
            const commits = await Github.getCommits(batch.map(repo => repo.name))
            batch.forEach(repo => { if(Number.isFinite(commits[repo.name])) repo.commits = commits[repo.name] })
        } catch {}

        const cards = (await Sections.renderRepoCards(batch)).map(Utils.toHTML)
        const isFirst = shown === 0

        cards.forEach((card, index) => {

            card.removeAttribute('data-reveal')
            card.style.setProperty('--i', index)
            card.classList.add('enter')
            container.append(card)

        })

        shown += batch.length
        loading = false
        button?.classList.remove('is-loading')
        if(button) button.disabled = false

        update()

        // Pelo botão: rola a faixa até os novos (só na horizontal)
        if(scroll && !isFirst){
            const delta = cards[0].getBoundingClientRect().left - container.getBoundingClientRect().left
            container.scrollTo({ left: container.scrollLeft + delta - 2, behavior: 'smooth' })
        }

        watchEnd(cards[cards.length - 1])

    }

    // Rolou a faixa até o último card: carrega a próxima leva sozinho
    const watchEnd = (card) => {

        lastObserver?.disconnect()

        if(shown >= repos.length) return

        lastObserver = new IntersectionObserver(([entry]) => {

            if(entry.isIntersecting && container.scrollLeft > 0) loadNext()

        }, { root: container, threshold: .6 })

        lastObserver.observe(card)

    }

    const page = (direction) => {

        const card = container.querySelector('.repo')
        const step = card ? card.getBoundingClientRect().width + 20 : container.clientWidth * .8

        container.scrollBy({ left: direction * step * 2, behavior: 'smooth' })

    }

    container.replaceChildren()
    button?.addEventListener('click', () => loadNext({ scroll: true }))
    prev.addEventListener('click', () => page(-1))
    next.addEventListener('click', () => page(1))
    container.addEventListener('scroll', updateArrows, { passive: true })
    window.addEventListener('resize', updateArrows)

    await loadNext()

    enableDrag(container)

}

/** Arrastar com o mouse rola a faixa (no toque o navegador já faz) */
const enableDrag = (container) => {

    let drag = null
    let moved = false

    container.addEventListener('pointerdown', (event) => {

        if(event.pointerType !== 'mouse' || event.button !== 0) return

        drag = { x: event.clientX, left: container.scrollLeft }
        moved = false

    })

    window.addEventListener('pointermove', (event) => {

        if(!drag) return

        const delta = event.clientX - drag.x

        if(!moved && Math.abs(delta) < 6) return

        moved = true
        container.classList.add('is-dragging')
        container.scrollLeft = drag.left - delta

    })

    window.addEventListener('pointerup', () => {

        drag = null
        container.classList.remove('is-dragging')

    })

    // Soltar depois de arrastar não abre o repo
    container.addEventListener('click', (event) => {

        if(!moved) return

        event.preventDefault()
        event.stopPropagation()
        moved = false

    }, true)

    container.addEventListener('dragstart', (event) => event.preventDefault())

}

export default {
    mount,
}
