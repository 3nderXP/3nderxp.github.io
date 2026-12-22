import Config from './config.js'
import Github from './github.js'
import Sections from './sections.js'
import Utils from './utils.js'

const BATCH = 6

/**
 * Repositórios numa faixa horizontal: começa com 6 e vai carregando mais pra direita
 * (clique no card "ver mais" ou quando ele aparece na faixa). Os commits ao vivo de cada
 * leva são buscados só quando ela entra.
 */
const mount = async (container, repos) => {

    let shown = 0

    const more = Utils.toHTML(`<button type="button" class="repo repo-more glass" data-repos-more>
        <span class="plus" aria-hidden="true">+</span>
        <span class="label">Ver mais</span>
        <span class="hint" data-repos-left></span>
    </button>`)

    const finish = () => {

        const link = Utils.toHTML(`<a class="repo repo-more glass is-end" href="https://github.com/${Config.githubUser}?tab=repositories" target="_blank">
            <span class="plus" aria-hidden="true">↗</span>
            <span class="label">Ver tudo no GitHub</span>
            <span class="hint">${repos.length} repositórios</span>
        </a>`)

        more.replaceWith(link)
        container.classList.remove('has-more')

    }

    let loading = false

    const loadNext = async ({ scroll = false } = {}) => {

        if(loading || shown >= repos.length) return

        loading = true
        more.classList.add('is-loading')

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
            more.before(card)

        })

        shown += batch.length
        loading = false
        more.classList.remove('is-loading')

        // Clicou no "ver mais": rola a faixa até os novos (só na horizontal)
        if(scroll && !isFirst){
            const delta = cards[0].getBoundingClientRect().left - container.getBoundingClientRect().left
            container.scrollTo({ left: container.scrollLeft + delta - 2, behavior: 'smooth' })
        }

        const left = repos.length - shown

        if(left <= 0) return finish()

        more.querySelector('[data-repos-left]').textContent = `+${left} repositório${left > 1 ? 's' : ''}`

    }

    container.replaceChildren(more)
    container.classList.add('has-more')
    more.addEventListener('click', () => loadNext({ scroll: true }))

    await loadNext()

    // Rolou a faixa até o fim: carrega a próxima leva sozinho
    // (só depois de a pessoa rolar; senão o card "ver mais" meio visível já disparava)
    new IntersectionObserver(([entry]) => {

        if(entry.isIntersecting && container.scrollLeft > 0 && more.isConnected) loadNext()

    }, { root: container, threshold: .6 }).observe(more)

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
