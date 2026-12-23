/**
 * Easter egg do PHP: clicar em qualquer coisa de PHP (texto, ícone, stack, linguagem de repo...)
 * solta um elefante azul em pixel
 * art com "PHP" no corpo, voando de foguete (fogo + fumaça): entra por uma borda da tela, atravessa até
 * outra e sai, puxando uma faixa com uma frase aleatória. Vários podem voar ao mesmo tempo.
 *
 * Quem dispara é a classe "is-php". Texto e ícone de PHP ganham ela sozinhos (tag); em imagem,
 * é só pôr a classe na mão.
 */

const SCALE = 5
const DURATION = 3400

const SPRITE = [
    '...............ddddddd.......',
    '....ddddddddd.dBBBBBBBd......',
    '...dBBBBBBBBBddBbbbbBBBd.....',
    '..dBBBBBBBBBBBdBbbbbbBBBd....',
    '.dBBBBBBBBBBBBdBbbbbbBwkBd...',
    '.dPPPBPBPBPPPBdBbbbbbBkkBBd..',
    'dBPBPBPBPBPBPBBdBbbbBBBBBBBd.',
    'dBPPPBPPPBPPPBBBddddBBBBBBBBd',
    'dBPBBBPBPBPBBBBBBBBBBBBdBBBBd',
    'dbPBBBPBPBPBBBBBBBBBBBd.dBBd.',
    '.dbBBBBBBBBBBBBBBBBBBd..dBBd.',
    '..dbbBBBBBBBBBBBBBBbd...dBd..',
    '...dbbdddbbbbbddbbbd....dd...',
    '...dBBd..dBBd..dBBd..........',
    '...dbbd..dbbd..dbbd..........',
    '...dddd..dddd..dddd..........',
]

const SPRITE_COLORS = { B: '#8892bf', b: '#5d6aa3', d: '#262a4d', w: '#ffffff', k: '#0d0a18', P: '#ffffff' }

const PHRASES = [
    'Imortal',
    'Melhor linguagem',
    'PHP não morreu',
    'Morreu foi nada',
    'Ainda roda a web',
    'Elefante raiz',
    '<?php echo "oi"; ?>',
    'PHP 8 é outro nível',
    'Desde 1995',
    'Respeita o elefante',
]

const FIRE = ['#fff3b0', '#ffd319', '#ff8a3d', '#ff3cac']
const SMOKE = ['#7a5fb0', '#4a3a78']

let overlay = null
let context = null
let frame = null
let sprite = null
const flights = []
const particles = []

/** Sprite desenhado uma vez num canvas pequeno, depois só ampliado sem suavizar */
const getSprite = () => {

    if(sprite) return sprite

    sprite = document.createElement('canvas')
    sprite.width = SPRITE[0].length
    sprite.height = SPRITE.length

    const spriteContext = sprite.getContext('2d')

    SPRITE.forEach((row, y) => [...row].forEach((cell, x) => {
        if(!SPRITE_COLORS[cell]) return
        spriteContext.fillStyle = SPRITE_COLORS[cell]
        spriteContext.fillRect(x, y, 1, 1)
    }))

    return sprite

}

/** Faixa com a frase, desenhada uma vez por voo */
const makeBanner = (text) => {

    const banner = document.createElement('canvas')
    const bannerContext = banner.getContext('2d')
    const font = '600 18px "Chakra Petch", "Space Grotesk", sans-serif'

    bannerContext.font = font

    const width = Math.ceil(bannerContext.measureText(text).width) + 36
    const height = 36

    banner.width = width
    banner.height = height

    const gradient = bannerContext.createLinearGradient(0, 0, width, 0)

    gradient.addColorStop(0, '#b42bd6')
    gradient.addColorStop(1, '#ff3cac')

    bannerContext.fillStyle = gradient
    bannerContext.fillRect(0, 0, width, height)
    bannerContext.fillStyle = '#2de2e6'
    bannerContext.fillRect(0, 0, width, 3)
    bannerContext.fillRect(0, height - 3, width, 3)
    bannerContext.font = font
    bannerContext.fillStyle = '#ffffff'
    bannerContext.textBaseline = 'middle'
    bannerContext.textAlign = 'center'
    bannerContext.fillText(text, width / 2, height / 2 + 1)

    return banner

}

const ensureOverlay = () => {

    if(overlay) return

    overlay = document.createElement('canvas')
    overlay.className = 'elephpant-sky'
    overlay.setAttribute('aria-hidden', 'true')
    document.body.append(overlay)
    context = overlay.getContext('2d')
    resize()
    window.addEventListener('resize', resize)

}

const resize = () => {

    if(!overlay) return

    const ratio = Math.min(window.devicePixelRatio || 1, 2)

    overlay.width = Math.round(innerWidth * ratio)
    overlay.height = Math.round(innerHeight * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)

}

const removeOverlay = () => {

    window.removeEventListener('resize', resize)
    overlay?.remove()
    overlay = null
    context = null

}

const bezier = (a, b, c, t) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c
const bezierSlope = (a, b, c, t) => 2 * (1 - t) * (b - a) + 2 * t * (c - b)

/** Ponto aleatório numa borda (0 topo, 1 direita, 2 baixo, 3 esquerda), já fora da tela */
const edgePoint = (edge, margin) => {

    const along = (min, max) => min + Math.random() * (max - min)

    if(edge === 0) return { x: along(0, innerWidth), y: -margin }
    if(edge === 1) return { x: innerWidth + margin, y: along(0, innerHeight) }
    if(edge === 2) return { x: along(0, innerWidth), y: innerHeight + margin }

    return { x: -margin, y: along(0, innerHeight) }

}

/** Solta um elefante: entra por uma borda e atravessa até outra (a oposta, na maioria das vezes) */
const launch = () => {

    ensureOverlay()

    // Margem cobre o elefante + a faixa, pra entrar e sair inteiro fora da tela
    const margin = 420
    const from = Math.floor(Math.random() * 4)
    const to = Math.random() < .7 ? (from + 2) % 4 : (from + (Math.random() < .5 ? 1 : 3)) % 4
    const start = edgePoint(from, margin)
    const end = edgePoint(to, margin)
    const distance = Math.hypot(end.x - start.x, end.y - start.y)
    const bend = (Math.random() - .5) * .5 * distance
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    const control = {
        x: (start.x + end.x) / 2 - Math.sin(angle) * bend,
        y: (start.y + end.y) / 2 + Math.cos(angle) * bend,
    }

    flights.push({
        start,
        control,
        end,
        born: performance.now(),
        banner: makeBanner(PHRASES[Math.floor(Math.random() * PHRASES.length)]),
    })

    if(!frame) frame = requestAnimationFrame(tick)

}

const emit = (x, y, dirX, dirY) => {

    for(let index = 0; index < 6; index++){

        const spread = (Math.random() - .5) * 1.2
        const speed = 140 + Math.random() * 160
        const fire = Math.random() < .7

        particles.push({
            x, y,
            vx: (-dirX + -dirY * spread) * speed,
            vy: (-dirY + dirX * spread) * speed,
            life: 0,
            max: fire ? .35 + Math.random() * .25 : .7 + Math.random() * .4,
            size: fire ? 6 + Math.random() * 6 : 8 + Math.random() * 8,
            colors: fire ? FIRE : SMOKE,
        })

    }

}

const drawParticles = (delta) => {

    for(let index = particles.length - 1; index >= 0; index--){

        const particle = particles[index]

        particle.life += delta
        if(particle.life >= particle.max){ particles.splice(index, 1); continue }

        particle.x += particle.vx * delta
        particle.y += particle.vy * delta
        particle.vx *= .94
        particle.vy *= .94

        const progress = particle.life / particle.max
        const size = Math.max(1, Math.round(particle.size * (1 - progress * .6)))

        context.globalAlpha = 1 - progress
        context.fillStyle = particle.colors[Math.min(particle.colors.length - 1, Math.floor(progress * particle.colors.length))]
        context.fillRect(Math.round(particle.x - size / 2), Math.round(particle.y - size / 2), size, size)

    }

    context.globalAlpha = 1

}

let last = 0

const tick = (now) => {

    const delta = Math.min((now - (last || now)) / 1000, .05)

    last = now
    context.clearRect(0, 0, innerWidth, innerHeight)
    context.imageSmoothingEnabled = false


    const image = getSprite()
    const width = image.width * SCALE
    const height = image.height * SCALE
    const elephants = []

    for(let index = flights.length - 1; index >= 0; index--){

        const flight = flights[index]
        const elapsed = (now - flight.born) / DURATION

        if(elapsed >= 1){ flights.splice(index, 1); continue }

        // Atravessa em velocidade quase constante (leve aceleração no meio)
        const t = elapsed - Math.sin(elapsed * Math.PI * 2) * .04
        const x = bezier(flight.start.x, flight.control.x, flight.end.x, t)
        const y = bezier(flight.start.y, flight.control.y, flight.end.y, t)
        const slopeX = bezierSlope(flight.start.x, flight.control.x, flight.end.x, t)
        const slopeY = bezierSlope(flight.start.y, flight.control.y, flight.end.y, t)
        const length = Math.hypot(slopeX, slopeY) || 1
        const dirX = slopeX / length
        const dirY = slopeY / length
        const angle = Math.atan2(dirY, dirX)
        const facingLeft = dirX < 0
        const pop = 1

        const rearX = x - dirX * width * .5
        const rearY = y - dirY * width * .5

        // Jato do foguete sai de trás, um pouco abaixo da corda (pra não sumir atrás da faixa)
        const side = facingLeft ? -1 : 1
        emit(rearX - dirY * height * .3 * side, rearY + dirX * height * .3 * side, dirX, dirY)

        // Corda e faixa atrás, sempre com o texto de pé
        const banner = flight.banner
        const gap = 34
        const bannerX = x - dirX * (width * .5 + gap + banner.width / 2)
        const bannerY = y - dirY * (width * .5 + gap + banner.width / 2)

        context.strokeStyle = '#e8ebff'
        context.lineWidth = 2
        context.beginPath()
        context.moveTo(rearX, rearY)
        context.lineTo(x - dirX * (width * .5 + gap), y - dirY * (width * .5 + gap))
        context.stroke()

        context.save()
        context.translate(bannerX, bannerY)
        context.rotate(facingLeft ? angle + Math.PI : angle)
        context.scale(pop, pop)

        // Faixa tremulando: fatias verticais com deslocamentos em onda
        const slice = 4
        for(let sliceX = 0; sliceX < banner.width; sliceX += slice){
            const wave = Math.sin(sliceX * .06 - now * .018) * 4 * (facingLeft ? sliceX / banner.width : 1 - sliceX / banner.width)
            context.drawImage(banner, sliceX, 0, slice, banner.height, sliceX - banner.width / 2, -banner.height / 2 + wave, slice, banner.height)
        }

        context.restore()

        elephants.push({ x, y, angle, facingLeft, pop })

    }

    // Ordem: faixas (acima), fogo e fumaça, elefantes por cima de tudo
    drawParticles(delta)

    elephants.forEach(({ x, y, angle, facingLeft, pop }) => {

        // Virado pro lado que voa (espelha em vez de ficar de cabeça pra baixo)
        context.save()
        context.translate(x, y)

        if(facingLeft){
            context.rotate(angle - Math.PI)
            context.scale(-pop, pop)
        } else {
            context.rotate(angle)
            context.scale(pop, pop)
        }

        context.drawImage(image, -width / 2, -height / 2, width, height)
        context.restore()

    })

    if(flights.length || particles.length){
        frame = requestAnimationFrame(tick)
    } else {
        frame = null
        last = 0
        removeOverlay()
    }

}

// Qualquer palavra que comece com PHP: PHP, PHPStorm, phpMyAdmin...
const PHP_WORD = /\bphp\w*/gi
const SKIP = 'script, style, svg, textarea, input, .is-php'

/** Liga o easter egg num texto: marca o elemento, se ele só diz PHP, ou só a palavra no meio da frase */
const tagText = (node) => {

    const parent = node.parentElement
    const text = node.data

    if(!parent || parent.closest(SKIP) || text.search(PHP_WORD) < 0) return

    if(parent.childNodes.length === 1 && /^\s*php\w*\s*$/i.test(text)){
        parent.classList.add('is-php')
        return
    }

    // Um <span> só em volta de tudo: dentro de um flex, texto picado viraria vários itens separados
    const wrapper = document.createElement('span')
    let last = 0

    wrapper.className = 'php-text'

    for(const match of text.matchAll(PHP_WORD)){

        const word = document.createElement('span')

        word.className = 'is-php'
        word.textContent = match[0]
        wrapper.append(text.slice(last, match.index), word)
        last = match.index + match[0].length

    }

    wrapper.append(text.slice(last))
    node.replaceWith(wrapper)

}

/** Marca textos e ícones de PHP dentro de um pedaço da página */
const tag = (root) => {

    if(root.nodeType === Node.TEXT_NODE) return tagText(root)
    if(root.nodeType !== Node.ELEMENT_NODE || root.closest(SKIP)) return

    const icons = [...root.querySelectorAll('i[class*="-php"]')]

    if(root.matches('i[class*="-php"]')) icons.push(root)
    icons.forEach(icon => icon.closest('.is-php') || icon.classList.add('is-php'))

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const texts = []

    while(walker.nextNode()) texts.push(walker.currentNode)

    texts.forEach(tagText)

}

const mount = () => {

    tag(document.body)

    // Quase tudo é renderizado depois (projetos, stacks, repos...): marca conforme aparece
    new MutationObserver(records => records.forEach(({ addedNodes }) => {
        addedNodes.forEach(node => node.isConnected && tag(node))
    })).observe(document.body, { childList: true, subtree: true })

    document.addEventListener('click', (event) => {

        const label = event.target.closest?.('.is-php')

        if(!label) return

        // PHP dentro de um link (card de repo, por exemplo): aqui o clique é só do elefante
        if(label.closest('a[href]')) event.preventDefault()

        launch()

    })

}

export default {
    mount,
    launch,
}
