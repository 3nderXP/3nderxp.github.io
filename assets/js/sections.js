import Utils from './utils.js'
import View from './view.js'

const escapeHTML = (value) => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const pad = (number) => String(number).padStart(2, '0')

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

const renderProjects = async (container, projects, techs) => {

    const views = await Promise.all(projects.map(async (project, index) => {

        const chips = await Promise.all(project.stacks.map(key => {

            const tech = resolveTech(techs, key)

            return View.render('components/projects/project/tech', {
                name: escapeHTML(tech.name),
                icon: tech.icon,
                color: tech.color,
            })

        }))

        const hasLink = project.link && project.link !== '#'
        const host = hasLink ? new URL(project.link).host.replace(/^www\./, '') : 'projeto privado'
        const isRepo = hasLink && host === 'github.com'

        const action = hasLink
            ? `<a class="btn primary" href="${escapeHTML(project.link)}" target="_blank">${isRepo ? 'Ver no GitHub' : 'Ver projeto'} <span aria-hidden="true">↗</span></a>`
            : '<span class="btn ghost disabled">Sem link público</span>'

        return View.render('components/projects/project', {
            accent: project.accent || 'var(--cor-destaque)',
            number: pad(index + 1),
            total: pad(projects.length),
            name: escapeHTML(project.name),
            category: escapeHTML(project.category),
            description: escapeHTML(project.description),
            image: project.image,
            host: escapeHTML(host),
            techs: chips.join(''),
            action,
        })

    }))

    container.innerHTML = views.join('')
    container.classList.add('loaded')

}

const renderServices = async (container, services, techs) => {

    const views = await Promise.all(services.map((service, index) => View.render('components/services/service', {
        number: pad(index + 1),
        title: escapeHTML(service.title),
        description: escapeHTML(service.description),
        icon: service.icon,
        techs: service.stacks.map(key => {
            const tech = resolveTech(techs, key)
            return `<i class="${tech.icon}" style="--tech-color: ${tech.color};" title="${escapeHTML(tech.name)}"></i>`
        }).join(''),
    })))

    container.innerHTML = views.join('')

}

const renderProcess = async (container, steps) => {

    const views = await Promise.all(steps.map((step, index) => View.render('components/process/step', {
        number: pad(index + 1),
        title: escapeHTML(step.title),
        description: escapeHTML(step.description),
    })))

    container.insertAdjacentHTML('beforeend', views.join(''))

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

const renderRepos = async (container, repos, limit = 6) => {

    const views = await Promise.all(repos.slice(0, limit).map(repo => {

        const color = LANGUAGE_COLORS[repo.language] || 'var(--cor-destaque)'
        const language = repo.language
            ? `<span class="language" style="--lang-color: ${color};">${escapeHTML(repo.language)}</span>`
            : ''

        return View.render('components/github/repo', {
            url: escapeHTML(repo.html_url),
            name: escapeHTML(repo.name),
            description: escapeHTML(repo.description || 'Sem descrição por enquanto.'),
            language,
            stars: repo.stargazers_count,
            forks: repo.forks_count,
            updated: relativeTime(repo.pushed_at),
        })

    }))

    container.innerHTML = views.join('')

}

export default {
    techLookup,
    renderProjects,
    renderServices,
    renderProcess,
    renderRepos,
}
