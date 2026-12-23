/**
 * Capas dos projetos: se a imagem não carregar, entra um banner com o nome do projeto.
 */

const showBanner = (image) => {

    const banner = document.createElement('div')
    const label = document.createElement('span')

    banner.className = 'frame-banner'
    label.textContent = image.dataset.name || ''
    banner.append(label)
    image.replaceWith(banner)

}

/** @param {Element} container */
const mount = (container) => {

    container?.querySelectorAll('.frame .image').forEach(image => {

        // Pode já ter falhado antes de chegar aqui
        if(image.complete && image.getAttribute('src') && image.naturalWidth === 0) return showBanner(image)

        image.addEventListener('error', () => showBanner(image), { once: true })

    })

}

export default {
    mount,
}
