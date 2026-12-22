/**
 * Easter egg do meme "averiguando possível resenha": clicar no 👀 do rodapé faz dois
 * olhões em pixel art subirem do pé da tela, espiando. Primeiro os olhos varrem de um
 * lado pro outro, piscam, e depois seguem o cursor. Some sozinho ou com clique / Esc.
 */

const PIXEL = 6
const DURATION = 4200
const CAPTION = 'averiguando possível resenha...'

const COLORS = {
    outline: '#1a0b2e',
    white: '#ffffff',
    shade: '#d9d3ea',
    deep: '#b3a6d4',
    pupil: '#0d0a18',
    glint: '#ffffff',
}

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

let open = false

const drawEyes = (context, width, height, look, openness) => {

    context.clearRect(0, 0, width, height)

    // Ovais em pé, como o 👀
    // Proporção do 👀 fixa (altura ≈ 1,75× a largura), seja qual for o formato do canvas
    const rx = Math.min(width * .125, height * .58 / 1.75)
    const ry = rx * 1.75 * openness
    const cy = height * .64
    const centers = [width * .37, width * .63]

    centers.forEach(cx => {

        const pupilR = rx * .5
        const pupil = (x, y, ox, oy, r) => ((x + .5 - ox) / r) ** 2 + ((y + .5 - oy) / (r * 1.3)) ** 2 < 1
        const px = cx + look.x * rx * .42
        const py = cy + look.y * ry * .35

        for(let y = 0; y < height; y++){

            for(let x = 0; x < width; x++){

                const dx = (x + .5 - cx) / rx
                const dy = (y + .5 - cy) / Math.max(ry, .5)
                const d = dx * dx + dy * dy

                if(d > 1) continue

                // Contorno de 1 pixel: o vizinho de fora já está fora da elipse
                const edge = ((x + 1.5 - cx) / rx) ** 2 + dy * dy > 1
                    || ((x - .5 - cx) / rx) ** 2 + dy * dy > 1
                    || dx * dx + ((y + 1.5 - cy) / Math.max(ry, .5)) ** 2 > 1
                    || dx * dx + ((y - .5 - cy) / Math.max(ry, .5)) ** 2 > 1

                let color

                if(edge) color = COLORS.outline
                else if(pupil(x, y, px, py, pupilR)) color = COLORS.pupil
                else if(dx + dy > .9) color = COLORS.deep
                else if(dx + dy > .45) color = COLORS.shade
                else color = COLORS.white

                // Brilho no canto da pupila
                if(color === COLORS.pupil && pupil(x, y, px - pupilR * .4, py - pupilR * .5, pupilR * .28)) color = COLORS.glint

                context.fillStyle = color
                context.fillRect(x, y, 1, 1)

            }

        }

    })

}

const pop = () => {

    if(open) return

    open = true

    const wrapper = document.createElement('div')
    const canvas = document.createElement('canvas')
    const caption = document.createElement('p')

    wrapper.className = 'resenha-pop'
    caption.className = 'resenha-caption'
    wrapper.append(caption, canvas)
    document.body.append(wrapper)

    const width = Math.round(canvas.clientWidth / PIXEL) || 120
    const height = Math.round(canvas.clientHeight / PIXEL) || 50

    canvas.width = width
    canvas.height = height

    const context = canvas.getContext('2d')
    const look = { x: 0, y: 0 }
    const target = { x: 0, y: 0 }
    let pointer = null
    let frame = null
    const start = performance.now()

    const onMove = (event) => {

        const rect = canvas.getBoundingClientRect()

        pointer = {
            x: Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2))),
            y: Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height * .62)) / (rect.height))),
        }

    }

    const close = () => {

        if(!open) return

        open = false
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('keydown', onKey)
        wrapper.classList.add('is-leaving')
        setTimeout(() => wrapper.remove(), 500)

    }

    const onKey = (event) => { if(event.key === 'Escape') close() }

    const tick = (now) => {

        const t = (now - start) / 1000

        // 0 a 1.6s: varre esquerda/direita; depois segue o cursor (se tiver mexido)
        if(t < 1.6 || !pointer){
            target.x = Math.sin(t * 3.4) * .9
            target.y = -.15
        } else {
            target.x = pointer.x
            target.y = pointer.y
        }

        look.x += (target.x - look.x) * .18
        look.y += (target.y - look.y) * .18

        // Piscada rápida em 1.7s e outra em 3.2s
        const blink = [1.7, 3.2].reduce((value, at) => Math.min(value, Math.min(1, Math.abs(t - at) * 9)), 1)

        drawEyes(context, width, height, look, prefersReducedMotion ? 1 : Math.max(.08, blink))

        // Legenda digitando
        caption.textContent = CAPTION.slice(0, Math.floor(Math.max(0, t - .35) * 26))

        if(now - start > DURATION) return close()

        frame = requestAnimationFrame(tick)

    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('keydown', onKey)
    wrapper.addEventListener('click', close)

    frame = requestAnimationFrame(tick)

}

const mount = () => {

    document.querySelectorAll('[data-eyes]').forEach(button => button.addEventListener('click', pop))

}

export default {
    mount,
    pop,
}
