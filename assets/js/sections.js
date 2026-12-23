import Utils from './utils.js'
import View from './view.js'
import Perf from './perf.js'

/** Classe que liga o easter egg do elefante (assets/js/elephpant.js) em qualquer label de PHP */
const phpClass = (name) => /^php/i.test(name || '') ? ' is-php' : ''

const escapeHTML = (value) => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const pad = (number) => String(number).padStart(2, '0')

/** Endereço do projeto na página: "Era Animes Online" vira "projeto-era-animes-online" */
const projectId = (name) => 'projeto-' + name.normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const LANGUAGE_COLORS = {
    PHP: '#777BB4',
    JavaScript: '#F7DF1E',
    TypeScript: '#3178C6',
    Shell: '#89E051',
    HTML: '#E34F26',
    CSS: '#663399',
    Python: '#3572A5',
}

/**
 * Indexa as techs do skills.json pela key ("php", "js"...), pra projetos e serviços
 * mostrarem nome, ícone e cor sem repetir esses dados.
 */
const techLookup = (categories) => new Map(categories.flatMap(category => {
    return category.techs.map(tech => [tech.key, tech])
}))

const resolveTech = (techs, key) => techs.get(key) || { key, name: key.toUpperCase(), icon: '', color: '#ffffff' }

/**
 * Elementos synthwave flutuando em volta da capa de cada projeto. A posição varia por projeto
 * (3 arranjos) e cada um tem uma profundidade (--d) usada no parallax de scroll e de mouse.
 */
const FLOATER_SHAPES = {
    triangle: '<svg viewBox="0 0 100 100"><path d="M50 10 L90 84 H10 Z"/></svg>',
    sparkle: '<svg viewBox="0 0 100 100"><path class="solid" d="M50 0C54 38 62 46 100 50C62 54 54 62 50 100C46 62 38 54 0 50C38 46 46 38 50 0Z"/></svg>',
    ring: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="24"/></svg>',
    grid: '<svg viewBox="0 0 100 100"><path d="M10 10H90V90H10Z M36.6 10V90 M63.3 10V90 M10 36.6H90 M10 63.3H90"/></svg>',
    zigzag: '<svg viewBox="0 0 100 40"><path d="M4 30 L20 10 L36 30 L52 10 L68 30 L84 10 L96 30"/></svg>',
    plus: '<svg viewBox="0 0 100 100"><path d="M50 12V88 M12 50H88"/></svg>',
    sun: '<span class="mini-sun"></span>',
}

const FLOATER_LAYOUTS = [
    [
        { shape: 'triangle', x: 4, y: 8, size: 70, depth: .5 },
        { shape: 'sun', x: 40, y: 2, size: 90, depth: .3 },
        { shape: 'grid', x: 90, y: 84, size: 80, depth: .4, alt: true },
        { shape: 'zigzag', x: 46, y: 90, size: 110, depth: .6 },
        { shape: 'ring', x: 92, y: 4, size: 56, depth: .8, alt: true },
        { shape: 'sparkle', x: 37, y: 12, size: 34, depth: 1.2, front: true },
        { shape: 'plus', x: 95, y: 62, size: 30, depth: 1, front: true, alt: true },
    ],
    [
        { shape: 'ring', x: 6, y: 80, size: 74, depth: .4, alt: true },
        { shape: 'triangle', x: 88, y: 2, size: 80, depth: .5 },
        { shape: 'zigzag', x: 4, y: 6, size: 100, depth: .3, alt: true },
        { shape: 'sun', x: 92, y: 80, size: 80, depth: .35 },
        { shape: 'plus', x: 42, y: 92, size: 36, depth: .7 },
        { shape: 'sparkle', x: 94, y: 14, size: 38, depth: 1.1, front: true, alt: true },
        { shape: 'grid', x: 36, y: 74, size: 46, depth: 1.3, front: true },
    ],
    [
        { shape: 'grid', x: 3, y: 4, size: 76, depth: .35, alt: true },
        { shape: 'sparkle', x: 44, y: 3, size: 40, depth: .6 },
        { shape: 'triangle', x: 90, y: 86, size: 70, depth: .5, alt: true },
        { shape: 'ring', x: 30, y: 88, size: 60, depth: .45 },
        { shape: 'sun', x: 90, y: 2, size: 70, depth: .3 },
        { shape: 'zigzag', x: 36, y: 20, size: 70, depth: 1.2, front: true, alt: true },
        { shape: 'sparkle', x: 96, y: 50, size: 30, depth: 1, front: true },
    ],
]

/**
 * Arranjos dos projetos no palco: cada um tem posições próprias no CSS (.scene-*) e entrada e
 * saída próprias em animations.js (SCENES). Os projetos vão alternando entre eles.
 */
const SCENES = ['right', 'left', 'horizon', 'zoom', 'poster', 'spin']

const renderFloaters = (index) => {

    const layout = FLOATER_LAYOUTS[index % FLOATER_LAYOUTS.length]
    const toHTML = (floater, order) => `<span class="floater${floater.alt ? ' alt' : ''}" style="--x: ${floater.x}%; --y: ${floater.y}%; --s: ${floater.size}px; --d: ${floater.depth}; --r: ${(index * 37 + order * 53) % 360}deg;"><span class="floater-inner">${FLOATER_SHAPES[floater.shape]}</span></span>`

    return {
        back: layout.filter(floater => !floater.front).map(toHTML).join(''),
        front: layout.filter(floater => floater.front).map(toHTML).join(''),
    }

}

const renderProjects = async (container, projects, techs) => {

    const views = await Promise.all(projects.map(async (project, index) => {

        const chips = await Promise.all(project.stacks.map(key => {

            const tech = resolveTech(techs, key)

            return View.render('components/projects/project/tech', {
                key: escapeHTML(tech.key),
                egg: phpClass(tech.key),
                name: escapeHTML(tech.name),
                icon: tech.icon,
                color: tech.color,
            })

        }))

        const hasLink = project.link && project.link !== '#'
        const mainUrl = project.site || (hasLink ? project.link : null)
        // Sem endereço: nome e tipo do projeto ("wcar · app mobile")
        const host = mainUrl
            ? new URL(mainUrl).host.replace(/^www\./, '')
            : `${project.name} · ${project.category.split(' · ')[0]}`.toLowerCase()
        const linkIsRepo = hasLink && new URL(project.link).host === 'github.com'
        const isSoon = project.status === 'soon'

        const button = (url, label, style) => `<a class="btn ${style}" href="${escapeHTML(url)}" target="_blank">${label} <span aria-hidden="true">↗</span></a>`

        // O site é o botão principal; o link (repo, por exemplo) entra como secundário
        const buttons = []

        if(project.site) buttons.push(button(project.site, 'Ver site', 'primary'))
        if(hasLink && project.link !== project.site) {
            buttons.push(button(project.link, linkIsRepo ? 'Ver no GitHub' : 'Ver projeto', project.site ? 'ghost' : 'primary'))
        }

        const action = buttons.length
            ? `<div class="actions">${buttons.join('')}</div>`
            : `<span class="btn ghost disabled">${isSoon ? 'Em breve' : 'Sem link público'}</span>`

        // Sem banner ainda: logo em voxel com poliedros e sol (assets/js/voxels.js)
        const media = project.visual === 'voxel'
            ? `<div class="frame-voxel" role="img" aria-label="Logo do projeto ${escapeHTML(project.name)}">
                   <canvas class="voxel voxel-sun-bg" data-voxel="sun" aria-hidden="true"></canvas>
                   <canvas class="voxel voxel-logo" data-voxel="logo" data-text="${escapeHTML(project.name.toUpperCase())}" aria-hidden="true" title="Clique pra pular"></canvas>
                   <canvas class="voxel voxel-orbit one" data-voxel="cube" data-tone="cyan" aria-hidden="true"></canvas>
                   <canvas class="voxel voxel-orbit two" data-voxel="tetra" data-tone="pink" aria-hidden="true"></canvas>
                   <canvas class="voxel voxel-orbit three" data-voxel="octa" data-tone="cyan" aria-hidden="true"></canvas>
               </div>`
            : `<div class="shot"><img class="image" src="${escapeHTML(coverOf(project))}" alt="Captura de tela do projeto ${escapeHTML(project.name)}" data-site="${project.site ? escapeHTML(project.site) : ''}" data-snapshot="${project.snapshot ? escapeHTML(project.snapshot) : ''}" data-thumb="${project.snapshotThumb ? escapeHTML(project.snapshotThumb) : ''}" data-name="${escapeHTML(project.name)}" loading="lazy" decoding="async"></div>`

        const floaters = renderFloaters(index)

        return View.render('components/projects/project', {
            id: projectId(project.name),
            floatersBack: floaters.back,
            floatersFront: floaters.front,
            scene: SCENES[index % SCENES.length],
            accent: project.accent || 'var(--cor-destaque)',
            number: pad(index + 1),
            total: pad(projects.length),
            name: escapeHTML(project.name),
            category: escapeHTML(project.category),
            description: escapeHTML(project.description),
            media,
            host: escapeHTML(host),
            techs: chips.join(''),
            action,
        })

    }))

    // Gancho pra próxima seção: a última cena é o projeto de quem está vendo o site
    const nextFloaters = renderFloaters(projects.length)

    views.push(await View.render('components/projects/next', { floatersBack: nextFloaters.back, floatersFront: nextFloaters.front }))

    // Trilho lateral: um traço por cena, clique pula direto pra ela
    const rail = [...projects.map(project => project.name), 'Seu projeto']
        .map((name, index) => `<button type="button" data-scene="${index}" aria-label="Ir pro projeto ${escapeHTML(name)}"><span>${escapeHTML(name)}</span></button>`).join('')

    container.innerHTML = `
        <div class="projects-stage">
            <div class="synth-bg stage-bg" aria-hidden="true"><div class="stars"></div><div class="floor"></div></div>
            ${views.join('')}
            <nav class="stage-rail" aria-label="Projetos">${rail}</nav>
        </div>`
    container.classList.add('loaded')

    const canHover = window.matchMedia('(pointer: fine)').matches

    container.querySelectorAll('.frame .image').forEach(image => {

        // Prints de página inteira têm alturas bem diferentes: o passeio do hover (topo até o
        // fim) dura conforme a altura, senão página longa passa voando e curta se arrasta
        image.addEventListener('load', () => {
            const ratio = image.naturalHeight / Math.max(1, image.naturalWidth)
            image.style.setProperty('--pan', `${Math.min(14, Math.max(3, ratio * 1.5)).toFixed(1)}s`)
        })

        // O quadro mostra a miniatura (só o topo); o print inteiro só vem quando alguém passa
        // o mouse pra ver a página rolar. Celular e modo leve ficam só na miniatura.
        if(!canHover) return

        const media = image.closest('.panel-media')
        let intent = null

        const loadFull = async () => {

            const full = image.dataset.snapshot

            if(!full || !image.dataset.thumb || Perf.isLite() || image.dataset.fullLoaded) return

            image.dataset.fullLoaded = 'true'

            const loader = new Image()
            loader.src = full

            // Troca só depois de decodificada, fora da thread principal. Se falhar, fica a miniatura
            try {
                await loader.decode()
                image.src = full
            } catch {}

        }

        // Espera o mouse parar na print: rolando a página ele passa por cima de todas
        media?.addEventListener('mouseenter', () => intent = setTimeout(loadFull, 250))
        media?.addEventListener('mouseleave', () => clearTimeout(intent))

    })

}

/** Capa do quadro: a miniatura do print mais recente; sem print, a imagem salva (o inteiro vem no hover) */
const coverOf = (project) => project.snapshotThumb || project.image || ''

const renderServices = async (container, services, techs) => {

    const views = await Promise.all(services.map(async (service, index) => {

        const techViews = await Promise.all(service.stacks.map(key => {

            const tech = resolveTech(techs, key)

            return View.render('components/projects/project/tech', {
                key: escapeHTML(tech.key),
                egg: phpClass(tech.key),
                name: escapeHTML(tech.name),
                icon: tech.icon,
                color: tech.color,
            })

        }))

        return View.render('components/services/service', {
            index,
            number: pad(index + 1),
            title: escapeHTML(service.title),
            description: escapeHTML(service.description),
            icon: service.icon,
            techs: techViews.join(''),
        })

    }))

    // As linhas da árvore são desenhadas por cima da posição de cada nó (services-tree.js)
    container.innerHTML = `
        <svg class="tree-lines" aria-hidden="true"></svg>
        <div class="tree-end tree-root">Sua ideia</div>
        ${views.join('')}
        <a class="tree-end tree-top" href="#contato">No ar <span>Bora começar?</span></a>`

}

/** Selo de relação com a empresa (companies.json: "relation") */
const COMPANY_RELATIONS = {
    own: 'Minha empresa',
    client: 'Cliente',
    partner: 'Parceira',
}

/**
 * Empresas (assets/json/companies.json). Campos: name, logo, kind,
 * url (site ou "#projeto-nome-do-projeto", que leva pra cena dele em Projetos),
 * relation (own | client | partner, opcional) e wordmark (true quando o logo é só ícone:
 * escreve o nome do lado).
 */
const renderCompanies = async (container, companies) => {

    const views = await Promise.all(companies.map(company => {

        const url = company.url || '#'
        const external = /^https?:\/\//.test(url)
        const relation = COMPANY_RELATIONS[company.relation]

        return View.render('components/companies/company', {
            url: escapeHTML(url),
            target: external ? ' target="_blank" rel="noopener"' : '',
            name: escapeHTML(company.name),
            logo: escapeHTML(company.logo),
            alt: company.wordmark ? '' : escapeHTML(company.name),
            wordmark: company.wordmark ? `<b class="wordmark">${escapeHTML(company.name)}</b>` : '',
            kind: escapeHTML(company.kind || ''),
            badge: relation ? `<span class="relation" data-relation="${escapeHTML(company.relation)}">${relation}</span>` : '',
        })

    }))

    container.innerHTML = views.join('')

}

/** Etapas do processo e o navegador que vai virando um site conforme elas passam */
const renderProcess = async (container, view, steps) => {

    const views = await Promise.all(steps.map((step, index) => View.render('components/process/step', {
        number: pad(index + 1),
        title: escapeHTML(step.title),
        description: escapeHTML(step.description),
    })))

    container.insertAdjacentHTML('beforeend', views.join(''))
    view.innerHTML = await View.render('components/process/screen')

}

const relativeTime = (date) => {

    const formatter = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
    const seconds = (new Date(date) - Date.now()) / 1000
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]

    for(const [unit, size] of units){

        if(Math.abs(seconds) >= size) return `atualizado ${formatter.format(Math.round(seconds / size), unit)}`

    }

    return 'atualizado agora'

}

/**
 * Repos no formato do assets/json/github.json (gerado por scripts/github-data.py):
 * { name, description, url, language, languageColor, stars, forks, commits, pushedAt, pinned, featured }
 */
const renderRepoCards = (repos) => Promise.all(repos.map(repo => {

        const color = repo.languageColor || LANGUAGE_COLORS[repo.language] || 'var(--cor-destaque)'
        const badge = repo.pinned
            ? '<span class="badge">destaque</span>'
            : repo.featured ? '<span class="badge alt">no portfólio</span>' : ''
        const language = repo.language
            ? `<span class="language${phpClass(repo.language)}" style="--lang-color: ${color};">${escapeHTML(repo.language)}</span>`
            : ''

        return View.render('components/github/repo', {
            url: escapeHTML(repo.url),
            name: escapeHTML(repo.name),
            badge,
            description: escapeHTML(repo.description || 'Sem descrição por enquanto.'),
            language,
            stars: repo.stars,
            forks: repo.forks,
            commits: Number.isFinite(repo.commits) ? `<span title="Commits na branch principal">⟲ ${repo.commits} commits</span>` : '',
            updated: relativeTime(repo.pushedAt),
        })

    }))

/** A mensagem vem como HTML do próprio JSON (negrito/itálico), por isso não é escapada */
const renderReviews = async (container, reviews) => {

    const views = await Promise.all(reviews.map((review, index) => View.render('components/reviews/review', {
        number: pad(index + 1),
        message: review.message,
        avatar: escapeHTML(review.avatar),
        avatarClass: review.avatarStyle === 'logo' ? 'logo' : '',
        name: escapeHTML(review.name),
        // Com url, o nome do projeto vira link pro site
        service: review.url
            ? `<a href="${escapeHTML(review.url)}" target="_blank">${escapeHTML(review.service)} <span aria-hidden="true">↗</span></a>`
            : escapeHTML(review.service),
    })))

    // Gancho pro contato, no fim da galeria
    views.push(await View.render('components/reviews/next'))

    container.innerHTML = views.join('')

}

export default {
    techLookup,
    renderReviews,
    renderProjects,
    renderServices,
    renderCompanies,
    renderProcess,
    renderRepoCards,
}
