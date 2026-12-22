import Config from './config.js'
import Github from './github.js'
import Utils from './utils.js'
import View from './view.js'

const MIN_MARQUEE_ITEMS = 12
const SECONDS_PER_ITEM = 2.5

const escapeHTML = (value) => String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const hexToRgba = (hex, alpha) => {

    const value = hex.replace('#', '')
    const full = value.length === 3 ? value.split('').map(char => char + char).join('') : value
    const [r, g, b] = [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16))

    return `rgba(${r}, ${g}, ${b}, ${alpha})`

}

const renderTech = (tech, isClone) => View.render('components/skills/skill/tech', {
    name: escapeHTML(tech.name),
    icon: tech.icon,
    color: tech.color,
    colorBg: hexToRgba(tech.color, .1),
    colorShadow: hexToRgba(tech.color, .25),
    clone: [isClone ? 'is-clone' : '', tech.key === 'php' ? 'is-php' : ''].join(' ').trim(),
})

/**
 * Renderiza uma categoria de skills com as techs em um letreiro infinito.
 * As techs são repetidas até preencher o letreiro, para o loop não deixar buracos.
 */
const renderSkill = async (category) => {

    const repeat = Math.max(1, Math.ceil(MIN_MARQUEE_ITEMS / category.techs.length))
    const items = Array.from({ length: repeat }, (_, round) => {
        return category.techs.map(tech => ({ tech, isClone: round > 0 }))
    }).flat()

    const techsView = await Promise.all(items.map(({ tech, isClone }) => renderTech(tech, isClone)))

    return View.render('components/skills/skill', {
        id: category.id,
        title: escapeHTML(category.title),
        icon: category.icon,
        description: escapeHTML(category.description),
        duration: items.length * SECONDS_PER_ITEM,
        techs: techsView.join(''),
    })

}

const renderRelatedProjects = (category, projects) => {

    const keys = new Set(category.techs.map(tech => tech.key))
    const related = projects.filter(project => project.stacks.some(stack => keys.has(stack)))

    if(related.length === 0) return ''

    const chips = related.map(project => {

        const name = escapeHTML(project.name)

        return project.link && project.link !== '#'
            ? `<a class="chip" href="${escapeHTML(project.link)}" target="_blank">${name}</a>`
            : `<span class="chip">${name}</span>`

    }).join('')

    return `<div class="related"><span class="mini-title">Projetos com essa stack</span><div class="chips">${chips}</div></div>`

}

const renderOverview = async (category, index, projects) => {

    const { overview } = category

    return Utils.toHTML(await View.render('components/skills/overview', {
        id: category.id,
        number: String(index + 1).padStart(2, '0'),
        techsCount: category.techs.length,
        title: escapeHTML(overview.title),
        subtitle: escapeHTML(overview.subtitle),
        text: escapeHTML(overview.text),
        highlights: overview.highlights.map(item => `<li>${escapeHTML(item)}</li>`).join(''),
        related: renderRelatedProjects(category, projects),
    }))

}

/**
 * Monta a seção de skills e liga o hover de cada categoria ao painel da direita,
 * que troca a introdução por um overview da stack.
 */
const setupSkills = async (section, categories, projects) => {

    const wrapper = section.querySelector('[data-skills]')
    const panel = section.querySelector('[data-skills-panel]')
    const intro = panel.querySelector('[data-panel-intro]')

    const [skillsView, overviews] = await Promise.all([
        Promise.all(categories.map(renderSkill)),
        Promise.all(categories.map((category, index) => renderOverview(category, index, projects))),
    ])

    // Card da introdução no topo: dá pra voltar pra ela sem tirar o mouse da seção
    const introCard = `<div class="skill intro-skill" tabindex="0" data-skill="intro">
        <h1 class="title">Introdução<svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg></h1>
        <p class="description">Quem sou, como trabalho e os números até aqui.</p>
        <p class="intro-cmd"><span class="user">adrian@portfolio</span>:~$ whoami --stats</p>
    </div>`

    wrapper.innerHTML = introCard + skillsView.join('')
    wrapper.classList.add('loaded')
    wrapper.querySelectorAll('.is-clone').forEach(clone => clone.setAttribute('aria-hidden', 'true'))

    const views = new Map(categories.map((category, index) => [category.id, overviews[index]]))
    let current = null

    // Aberto por fora (clique numa tech dos projetos): ignora hover até o mouse mexer de verdade
    let locked = false

    const show = (id) => {

        if(current === id) return

        current = id

        // Só o card sob o mouse fica ativo; fora da seção (null) nenhum fica
        wrapper.querySelectorAll('.skill').forEach(skill => {
            skill.classList.toggle('active', skill.dataset.skill === id)
        })

        // "intro" (o card) e null (saiu da seção) mostram a mesma introdução: não reanima à toa
        const view = views.get(id) || intro

        if(panel.firstElementChild === view) return

        view.classList.remove('enter')
        void view.offsetWidth
        view.classList.add('enter')

        panel.replaceChildren(view)

    }

    const showFromEvent = (event) => {

        if(locked && event.type === 'mouseover') return

        const skill = event.target.closest('.skill')

        if(skill) show(skill.dataset.skill)

    }

    wrapper.addEventListener('mouseover', showFromEvent)
    wrapper.addEventListener('focusin', showFromEvent)
    wrapper.addEventListener('click', showFromEvent)

    section.addEventListener('mouseleave', () => {

        if(!locked) show(null)

    })

    window.addEventListener('mousemove', (event) => {

        // Depois de um scroll o navegador dispara mousemove "parado"; esse não destrava
        if(locked && Math.abs(event.movementX) + Math.abs(event.movementY) > 3) locked = false

    })
    section.addEventListener('focusout', (event) => {

        if(!section.contains(event.relatedTarget)) show(null)

    })

    const categoryOf = (techKey) => categories.find(category => category.techs.some(tech => tech.key === techKey))

    return {
        /** Mostra o overview da categoria que tem essa tech e destaca a categoria */
        showTech: (techKey) => {

            const category = categoryOf(techKey)

            if(!category) return false

            locked = true
            show(category.id)

            const skill = wrapper.querySelector(`.skill[data-skill="${category.id}"]`)

            skill?.classList.remove('flash')
            void skill?.offsetWidth
            skill?.classList.add('flash')

            return true

        },
    }

}

const countUp = (element, target, duration = 1200) => {

    const start = performance.now()

    const step = (now) => {

        const progress = Math.min((now - start) / duration, 1)
        const eased = 1 - Math.pow(1 - progress, 3)

        element.textContent = Math.round(target * eased)

        if(progress < 1) requestAnimationFrame(step)

    }

    requestAnimationFrame(step)

}

const appendStat = (container, { value, label, prefix = '' }) => {

    const stat = Utils.toHTML(`<li class="stat"><span class="key">${label}</span><span class="leader"></span><strong>${prefix}<span class="value">0</span></strong></li>`)

    container.appendChild(stat)
    countUp(stat.querySelector('.value'), value)

}

/**
 * Preenche os números da introdução: anos codando, projetos, techs e repositórios públicos no GitHub.
 */
const renderStats = async (container, categories, projects) => {

    const stats = [
        { prefix: '+', value: new Date().getFullYear() - Config.codingSince, label: 'anos codando' },
        { value: projects.length, label: 'projetos' },
        { value: categories.reduce((total, category) => total + category.techs.length, 0), label: 'techs' },
    ]

    stats.forEach(stat => appendStat(container, stat))

    try {

        const profile = await Github.getProfile()

        appendStat(container, { value: profile.public_repos, label: 'repos no GitHub' })

    } catch (error) {

        console.warn('Não foi possível carregar os dados do GitHub:', error)

    }

}

export default {
    setupSkills,
    renderStats,
}
