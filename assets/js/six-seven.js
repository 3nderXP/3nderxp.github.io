import Voxels from './voxels.js'

/**
 * Easter egg do meme "67" (o do moleque no jogo de basquete): clicar na bola de basquete
 * escondida no chão da seção de contato, ou digitar 6 e depois 7 em qualquer lugar da
 * página (fora de campos de texto), faz as mãos voxelizadas subirem do pé da tela.
 */

let popping = false

const pop = () => {

    if(popping) return

    popping = true

    const wrapper = document.createElement('div')
    const canvas = document.createElement('canvas')

    wrapper.className = 'sixseven-pop'
    wrapper.setAttribute('aria-hidden', 'true')
    canvas.className = 'voxel sixseven'
    canvas.dataset.voxel = '67'
    wrapper.append(canvas)
    document.body.append(wrapper)

    Voxels.mount([canvas])

    setTimeout(() => wrapper.classList.add('is-leaving'), 2600)
    setTimeout(() => {
        wrapper.remove()
        popping = false
    }, 3200)

}

const mount = () => {

    // Bola: quica rápido, gira e solta o 67
    document.querySelectorAll('[data-ball]').forEach(ball => {

        let timer = null

        ball.addEventListener('click', () => {

            ball.querySelector('canvas')?.voxelBall?.spin()
            ball.classList.add('is-dribbling')
            clearTimeout(timer)
            timer = setTimeout(() => ball.classList.remove('is-dribbling'), 1300)
            pop()

        })

    })

    let previous = ''

    window.addEventListener('keydown', (event) => {

        const target = event.target

        if(target.closest?.('input, textarea, select, [contenteditable="true"]')) return
        if(event.ctrlKey || event.metaKey || event.altKey) return

        if(previous === '6' && event.key === '7') pop()

        previous = event.key

    })

    console.log('%c🏀 6 7 🤲  psiu: tem uma bola de basquete escondida no site', 'color:#ff3cac;font:600 13px monospace')

}

export default {
    mount,
    pop,
}
