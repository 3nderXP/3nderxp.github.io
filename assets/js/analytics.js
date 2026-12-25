import Config from './config.js'

/**
 * Telemetria do site (PostHog, sem cookies): de onde a pessoa vem, até onde ela desce, quais projetos
 * olha e se chama no contato.
 *
 * Eventos próprios, além dos automáticos (visita, saída, cliques e mapa de calor):
 * - contact_click { channel, place }: a conversão; channel "whatsapp" é a principal
 * - section_view { section }: ficou pelo menos DWELL.section na seção
 * - project_view { project }: ficou pelo menos DWELL.project no projeto
 * - project_click { project, target }: abriu o site ou o repositório
 * - github_click { place }
 *
 * Só roda no site publicado. Pra não contar as próprias visitas, abrir uma vez com ?eu=1 em cada
 * navegador (?eu=0 volta a contar).
 */

const { key, host, site } = Config.analytics

const OPT_OUT_KEY = 'analytics-off'
const TICK = 500
/** Tempo parado (ms) pra contar como visto: passar rolando não conta */
const DWELL = { section: 1000, project: 2000 }

const CHANNELS = {
    'wa.me': 'whatsapp',
    'discord.com': 'discord',
    'linkedin.com': 'linkedin',
    'instagram.com': 'instagram',
}

/** Eventos de antes da lib carregar */
const queue = []
let client = null

const track = (name, properties = {}) => {

    if(!client) return queue.push([name, properties])

    // Na hora e por beacon: o clique no contato pode tirar a pessoa da página
    client.capture(name, properties, { send_instantly: true, transport: 'sendBeacon' })

}

const isOwner = () => {

    try {

        const choice = new URLSearchParams(location.search).get('eu')

        if(choice === '1') localStorage.setItem(OPT_OUT_KEY, '1')
        if(choice === '0') localStorage.removeItem(OPT_OUT_KEY)

        return localStorage.getItem(OPT_OUT_KEY) === '1'

    } catch {
        return false
    }

}

/** Depois da página pronta, pra não disputar com o que aparece na tela */
const load = () => {

    const script = document.createElement('script')

    script.src = `${host.replace('.i.posthog.com', '-assets.i.posthog.com')}/static/array.js`
    script.crossOrigin = 'anonymous'
    script.async = true

    script.addEventListener('load', () => {

        window.posthog.init(key, {
            api_host: host,
            defaults: '2026-08-30',
            // Nada gravado no navegador: dispensa banner de cookies
            cookieless_mode: 'always',
            person_profiles: 'never',
            enable_heatmaps: true,
            disable_session_recording: true,
            disable_surveys: true,
        })

        client = window.posthog
        queue.splice(0).forEach(([name, properties]) => track(name, properties))

    })

    document.head.append(script)

}

const placeOf = (element) => element.closest('#navbar, #sidebar, #header, #contato, #github, #footer, #projetos')?.id ?? 'other'

/** No desktop o nome é quebrado em letras pra animar, e o texto inteiro fica no .sr-only */
const projectName = (panel) => (panel.querySelector('.name .sr-only') ?? panel.querySelector('.name'))?.textContent.trim()

const trackClicks = () => document.addEventListener('click', (event) => {

    const link = event.target.closest?.('a[href^="http"]')

    if(!link) return

    const domain = new URL(link.href).host.replace(/^www\./, '')
    const panel = link.closest('.project-panel')

    if(panel) return track('project_click', { project: projectName(panel), target: domain === 'github.com' ? 'repo' : 'site' })
    if(CHANNELS[domain]) return track('contact_click', { channel: CHANNELS[domain], place: placeOf(link) })
    if(domain === 'github.com') track('github_click', { place: placeOf(link) })

}, { capture: true })

/** Projeto em cena: no palco do desktop é o marcado no trilho; no celular, o que está no meio da tela */
const currentProject = (container, isMiddle) => {

    const panels = [...container.querySelectorAll('.project-panel:not(.skeleton)')]

    if(!container.classList.contains('is-cinema')) return panels.find(isMiddle)

    return panels[container.querySelector('[data-scene][aria-current]')?.dataset.scene]

}

/** Conta o tempo em cada seção e projeto, e avisa uma vez quando passa do mínimo */
const trackViews = () => {

    const sections = [...document.querySelectorAll('#content > section[id]')]
    const projects = document.querySelector('[data-projects]')
    const seen = new Map()

    const dwell = (type, name) => {

        const id = `${type}:${name}`
        const before = seen.get(id) ?? 0

        seen.set(id, before + TICK)

        if(before < DWELL[type] && before + TICK >= DWELL[type]) track(`${type}_view`, { [type]: name })

    }

    setInterval(() => {

        if(document.hidden) return

        const middle = window.innerHeight / 2
        const isMiddle = (element) => {
            const { top, bottom } = element.getBoundingClientRect()
            return top <= middle && bottom > middle
        }
        const section = sections.find(isMiddle)

        if(!section) return

        dwell('section', section.id)

        const panel = projects && section.contains(projects) && isMiddle(projects) && currentProject(projects, isMiddle)

        if(panel && !panel.classList.contains('scene-next')) dwell('project', projectName(panel))

    }, TICK)

}

const mount = () => {

    const owner = isOwner()

    if(!key || owner || location.hostname !== site) return

    trackClicks()

    window.addEventListener('load', () => {
        trackViews()
        ;(window.requestIdleCallback ?? setTimeout)(load)
    }, { once: true })

}

export default {
    mount,
    track,
}
