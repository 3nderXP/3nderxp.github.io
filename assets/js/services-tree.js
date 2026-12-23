/**
 * Árvore dos serviços: um tronco vai de "Sua ideia" até "No ar", cada serviço é um galho e as
 * tecnologias são as folhas. As linhas são SVG calculado pela posição real de cada nó, então
 * valem pra qualquer largura (no celular o tronco vai pra esquerda sozinho).
 *
 * Quem faz crescer com o scroll é o animations.js (services). Aqui ficam o desenho e o rastro:
 * passar o mouse numa tecnologia acende todos os serviços que também usam ela.
 */

const STRAND = { amplitude: 9, period: 150, step: 10 }

/** Posição do elemento dentro da árvore, sem contar transforms (as animações não atrapalham) */
const boxOf = (element, tree) => {

    let x = 0
    let y = 0

    for(let node = element; node && node !== tree; node = node.offsetParent){
        x += node.offsetLeft
        y += node.offsetTop
    }

    const { offsetWidth: width, offsetHeight: height } = element

    return { x, y, width, height, centerX: x + width / 2, centerY: y + height / 2, right: x + width, bottom: y + height }

}

/** Fio que serpenteia em volta do tronco */
const strand = (x, top, bottom, direction) => {

    const points = []

    for(let y = top; y < bottom; y += STRAND.step){
        const edge = Math.min(1, (y - top) / 60, (bottom - y) / 60)
        points.push(`${(x + Math.sin((y - top) / STRAND.period * Math.PI * 2) * STRAND.amplitude * edge * direction).toFixed(1)},${y.toFixed(1)}`)
    }

    return `M${points.join('L')}L${x},${bottom}`

}

const draw = (tree, svg) => {

    const root = boxOf(tree.querySelector('.tree-root'), tree)
    const top = boxOf(tree.querySelector('.tree-top'), tree)
    const services = [...tree.querySelectorAll('.service')]
    const narrow = getComputedStyle(tree).getPropertyValue('--trunk').trim()
    const trunk = narrow ? parseFloat(narrow) : tree.clientWidth / 2

    const branches = services.map((service, index) => {

        const node = boxOf(service.querySelector('.service-node'), tree)
        const side = node.centerX < trunk ? -1 : 1
        const reach = Math.abs(node.centerX - trunk)
        const edge = node.centerX - side * node.width / 2
        const lift = Math.min(90, reach * .9)
        const branch = `M${trunk},${node.centerY - lift}C${trunk},${node.centerY - lift * .2} ${trunk + side * reach * .2},${node.centerY} ${edge},${node.centerY}`

        // Uma linha por fileira de folhas: desce do nó e corre por trás delas
        const rows = new Map()

        service.querySelectorAll('.tech').forEach(tech => {
            const leaf = boxOf(tech, tree)
            const row = rows.get(leaf.y) || { y: leaf.centerY, far: leaf.centerX }
            row.far = side < 0 ? Math.min(row.far, leaf.centerX) : Math.max(row.far, leaf.centerX)
            rows.set(leaf.y, row)
        })

        const twigs = [...rows.values()].map(({ y, far }) =>
            `M${node.centerX},${node.bottom}V${y - 14}Q${node.centerX},${y} ${node.centerX + side * 14},${y}H${far}`)

        const path = (d, kind) => `<path class="glow ${kind}" pathLength="1" d="${d}"/><path class="line ${kind}" pathLength="1" d="${d}"/>`

        return `<g data-branch="${index}" class="${service.classList.contains('lit') ? 'lit' : ''}">
            ${path(branch, 'branch')}${twigs.map(twig => path(twig, 'twig')).join('')}
            <path class="flow" pathLength="1" d="${branch}"/>
            <circle cx="${trunk}" cy="${node.centerY - lift}" r="4"/>
        </g>`

    })

    svg.setAttribute('viewBox', `0 0 ${tree.clientWidth} ${tree.clientHeight}`)
    svg.innerHTML = `
        <path class="trunk ghost" d="M${trunk},${root.bottom}V${top.y}"/>
        <path class="trunk pink" pathLength="1" d="${strand(trunk, root.bottom, top.y, 1)}"/>
        <path class="trunk cyan" pathLength="1" d="${strand(trunk, root.bottom, top.y, -1)}"/>
        ${branches.join('')}`

}

const trace = (tree) => {

    const setTrace = (key) => {

        tree.classList.toggle('is-tracing', Boolean(key))

        tree.querySelectorAll('.service').forEach(service => {

            let uses = false

            service.querySelectorAll('.tech').forEach(tech => {
                const match = Boolean(key) && tech.dataset.tech === key
                tech.classList.toggle('match', match)
                uses ||= match
            })

            service.classList.toggle('linked', uses)
            tree.querySelector(`[data-branch="${service.dataset.service}"]`)?.classList.toggle('linked', uses)

        })

    }

    const keyOf = (event) => event.target.closest?.('.tech')?.dataset.tech

    tree.addEventListener('pointerover', (event) => event.pointerType === 'mouse' && setTrace(keyOf(event)))
    tree.addEventListener('pointerleave', () => setTrace(null))

}

const mount = (tree) => {

    const svg = tree?.querySelector('.tree-lines')

    if(!svg) return

    new ResizeObserver(() => draw(tree, svg)).observe(tree)
    document.fonts?.ready.then(() => draw(tree, svg))

    draw(tree, svg)
    trace(tree)

}

export default {
    mount,
}
