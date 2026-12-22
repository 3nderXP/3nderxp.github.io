/**
 * Status ao vivo dos projetos e prévia dos sites.
 *
 * Todo projeto com endereço público (data-check no selo) é conferido quando chega na tela:
 * - respondeu: selo "no ar" e, se tiver print novo (scripts/snapshots.mjs), troca a imagem;
 * - não respondeu: selo "fora do ar" e os botões que levam pra lá ficam desativados
 *   (tracejados, como o "em breve"); o do GitHub continua.
 *
 * Não dá pra desenhar outro site num <canvas> (o navegador bloqueia ler conteúdo de outro
 * domínio), por isso o print vem do repositório. O código HTTP só dá pra ler ao vivo quando
 * o site libera CORS; pros outros, a Action "Status dos sites" (scripts/site-status.py) grava
 * o código de cada endereço no sites.json, e 404 conta como fora do ar. Loja de app responde 200 mesmo com o app removido: aí precisa de
 * "status": "offline" no projects.json. Se nem a imagem de arquivo carregar, entra um
 * banner com o nome do projeto.
 */

const ONLINE_TIMEOUT = 6000

/**
 * Confere o endereço. Primeiro tenta um fetch normal: se o site libera CORS
 * (Access-Control-Allow-Origin, o GitHub Pages libera), dá pra ler o código HTTP e 404
 * conta como fora. Sem CORS o navegador bloqueia a leitura da resposta, status incluso;
 * aí cai pro "no-cors", que só diz se o servidor respondeu (o código fica com o sites.json).
 * Devolve true (no ar), false (fora) ou null (respondeu, mas não deu pra ver o código).
 */
const probe = async (site) => {

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), ONLINE_TIMEOUT)
    const options = { cache: 'no-store', signal: controller.signal }

    try {

        try {

            const response = await fetch(site, { ...options, method: 'HEAD' })

            return response.ok || ![404, 410].includes(response.status) && response.status < 500

        } catch (error) {

            if(error.name === 'AbortError') return false

        }

        await fetch(site, { ...options, mode: 'no-cors' })

        return null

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

/** Botões que levam pro endereço que caiu viram um aviso desativado */
const disableLiveButtons = (panel) => {

    panel.querySelectorAll('.btn[data-live]').forEach(button => {

        const off = document.createElement('span')

        off.className = 'btn ghost disabled'
        off.textContent = 'Fora do ar'
        off.title = 'O endereço do projeto não respondeu agora'
        button.replaceWith(off)

    })

    // Sobrou só o do GitHub: ele vira o principal
    const actions = panel.querySelector('.actions')
    const links = actions?.querySelectorAll('a.btn') || []

    if(links.length === 1) links[0].classList.replace('ghost', 'primary')

}

const check = async (status, known) => {

    const panel = status.closest('.project-panel')
    const frame = status.closest('.frame')
    const image = frame.querySelector('.image')
    // A miniatura entra no quadro; o print inteiro fica pro hover (sections.js)
    const snapshot = image?.dataset.thumb || image?.dataset.snapshot

    setStatus(frame, 'conectando', 'loading')

    // Código lido agora vale mais; sem ele, vale o que a Action viu (404/410/5xx)
    const live = await probe(status.dataset.check)
    const online = live ?? known?.online !== false

    if(!online){
        setStatus(frame, 'fora do ar', 'offline')
        disableLiveButtons(panel)
        return
    }

    if(image && snapshot){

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

/**
 * @param {Element} container
 * @param {Object} sites status de cada endereço vindo do sites.json ({ url: { code, online } })
 */
const mount = (container, sites = {}) => {

    if(!container) return

    // Imagem de arquivo quebrada: banner no lugar
    container.querySelectorAll('.frame .image').forEach(image => {
        image.addEventListener('error', () => showBanner(image), { once: true })
    })

    // Só confere quando o projeto está chegando na tela
    const observer = new IntersectionObserver((entries) => {

        entries.filter(entry => entry.isIntersecting).forEach(entry => {

            observer.unobserve(entry.target)
            const status = entry.target.querySelector('[data-status]')

            check(status, sites[status.dataset.check])

        })

    }, { rootMargin: '100% 0px' })

    // Observa o quadro: o selo começa vazio (display: none) e nunca "apareceria" pro observer
    container.querySelectorAll('[data-status][data-check]:not([data-check=""])').forEach(status => observer.observe(status.closest('.frame')))

}

export default {
    mount,
}
