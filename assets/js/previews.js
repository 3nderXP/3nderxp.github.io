/**
 * Prévia dos projetos com site no ar.
 *
 * Não dá pra desenhar outro site num <canvas> (o navegador bloqueia ler conteúdo de outro
 * domínio), então o print é gerado pelo scripts/snapshots.sh e salvo no repositório.
 * Aqui só se confere se o site responde: no ar mostra o print atual; fora do ar fica a
 * imagem de arquivo; se nem ela carregar, entra um banner com o nome do projeto.
 */

const ONLINE_TIMEOUT = 6000

/** "no-cors" não deixa ler a resposta, mas a promise só rejeita se o site não respondeu */
const isOnline = async (site) => {

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), ONLINE_TIMEOUT)

    try {

        await fetch(site, { mode: 'no-cors', cache: 'no-store', signal: controller.signal })

        return true

    } catch {

        return false

    } finally {

        clearTimeout(timeout)

    }

}

const preload = (src) => new Promise((resolve, reject) => {

    const image = new Image()

    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src

})

const setStatus = (frame, text, state) => {

    const status = frame.querySelector('[data-status]')

    if(!status) return

    status.textContent = text
    status.dataset.state = state

}

const showBanner = (image) => {

    const banner = document.createElement('div')
    const label = document.createElement('span')

    banner.className = 'frame-banner'
    label.textContent = image.dataset.name || ''
    banner.append(label)
    image.replaceWith(banner)

}

const upgrade = async (image) => {

    const frame = image.closest('.frame')
    const { site, snapshot } = image.dataset

    setStatus(frame, 'conectando', 'loading')

    if(!await isOnline(site)){
        setStatus(frame, 'offline', 'offline')
        return
    }

    if(snapshot){

        try {

            await preload(snapshot)

            image.src = snapshot
            frame.classList.add('is-live')

        } catch {

            // Print não encontrado: segue com a imagem de arquivo
        }

    }

    setStatus(frame, 'no ar', 'live')

}

const mount = (container) => {

    if(!container) return

    const images = [...container.querySelectorAll('.frame .image')]

    // Imagem de arquivo quebrada: banner no lugar
    images.forEach(image => image.addEventListener('error', () => showBanner(image), { once: true }))

    // Só confere o site quando o projeto está chegando na tela
    const observer = new IntersectionObserver((entries) => {

        entries.filter(entry => entry.isIntersecting).forEach(entry => {

            observer.unobserve(entry.target)
            upgrade(entry.target)

        })

    }, { rootMargin: '100% 0px' })

    images.filter(image => image.dataset.site).forEach(image => observer.observe(image))

}

export default {
    mount,
}
