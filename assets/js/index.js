import Config from './config.js'
import Utils from './utils.js'
import View from './view.js'
import Skills from './skills.js'
import Sections from './sections.js'
import Github from './github.js'
import Animations from './animations.js'
import Terrain from './terrain.js'
import Previews from './previews.js'
import ReviewsNav from './reviews-nav.js'
import Voxels from './voxels.js'
import Repos from './repos.js'
import SixSeven from './six-seven.js'
import Resenha from './resenha.js'
import Elephpant from './elephpant.js'
import SmoothScroll from './smooth-scroll.js'
import Perf from './perf.js'
import Floor from './floor.js'
import Ambient from './ambient.js'
import ServicesTree from './services-tree.js'
import Hints from './hints.js'
import Analytics from './analytics.js'

const elementsTypingEffects = document.querySelectorAll('.typing-effect')
const menusHamburgueres = document.querySelectorAll('.menu-hamburguer')
const reviewsStage = document.querySelector('[data-reviews-stage]')

const projectsContainer = document.querySelector('[data-projects]')
const servicesContainer = document.querySelector('[data-services]')
const companiesContainer = document.querySelector('[data-companies]')
const processSection = document.querySelector('#processo')
const reposContainer = document.querySelector('[data-repos]')
const navbar = document.querySelector('#navbar')
const skillsSection = document.querySelector('#stacks')
const statsContainer = document.querySelector('[data-stats]')

const fetchJSON = async (name) => {

    const response = await fetch(`${Config.urlBase}/assets/json/${name}.json`)

    if(!response.ok) throw new Error(`Failed to load ${name}.json (${response.status})`)

    return response.json()

}

const projectsPromise = fetchJSON('projects')
const skillsPromise = fetchJSON('skills')
const techsPromise = skillsPromise.then(Sections.techLookup).catch(() => new Map())

// Evita "unhandled rejection" antes do load: quem usa as promises trata o erro.
projectsPromise.catch(() => {})
skillsPromise.catch(() => {})

SmoothScroll.mount()
Analytics.mount()
Terrain.mountTerrain(document.querySelector('[data-terrain]'))
Floor.mount(document.querySelectorAll('.synth-bg .floor'))
Voxels.mount(document.querySelectorAll('canvas.voxel'))
SixSeven.mount()
Resenha.mount()
Elephpant.mount()
Ambient.mount(document.querySelector('[data-ambient]'))
Perf.watch()

document.querySelectorAll('[data-current-year]').forEach(element => {
    element.textContent = new Date().getFullYear()
})

window.addEventListener('load', async () => {

    if(skillsSection){

        try {

            const [categories, projects] = await Promise.all([skillsPromise, projectsPromise.catch(() => [])])

            await Skills.setupSkills(skillsSection, categories, projects)

            if(statsContainer) Skills.renderStats(statsContainer, categories, projects)

        } catch (error) {
            console.error('Error loading skills:', error)
            skillsSection.querySelector('[data-skills]').innerHTML = '<p class="error">Failed to load skills. Please try again later.</p>'
        }

    }

    // Seções que mudam a altura da página renderizam juntas; as animações de scroll vêm depois
    await Promise.all([renderCompanies(), renderServices(), renderProjects(), renderProcess(), renderReviews()])

    Animations.hero(document.querySelector('#header'))
    Animations.services(servicesContainer)
    Animations.projects(projectsContainer)
    Animations.process(processSection)
    Animations.hooks(document.querySelectorAll('[data-hook]'))
    Animations.reviews(reviewsStage)
    ReviewsNav.mount(reviewsStage)
    Animations.reveal(document.querySelectorAll('[data-reveal]'))

    renderRepos()

    Hints.mountButtons()
    Hints.mountScroll()

    Animations.refresh()

    if(menusHamburgueres.length > 0){
    
        menusHamburgueres.forEach((menu) => {
    
            const sidebar = document.querySelector(`#${menu.dataset.for}`)
            const ResObserver = new ResizeObserver(() => {
    
                if(document.body.clientWidth < 1095) {
    
                    sidebar.classList.remove('show')
    
                }
    
                const nav = sidebar.querySelector('nav')
                const styles = getComputedStyle(nav)
                const sidebarPadding = styles.getPropertyValue('--padding')
    
                nav.style.paddingRight = nav.scrollHeight > nav.clientHeight ? sidebarPadding : 0
    
            })
    
            ResObserver.observe(sidebar)
    
            menu.addEventListener('click', () => {
    
                sidebar.classList.toggle('show')
    
            })
    
        })
    
    }
    
    if(elementsTypingEffects.length > 0){
    
        const backupElementsValues = []
    
        for(let [index, element] of elementsTypingEffects.entries()){
            
            backupElementsValues[index] = element.textContent
            element.style.height = `${element.clientHeight}px`
    
            element.innerHTML = null
    
        }
    
        for(let [index, text] of backupElementsValues.entries()){
    
            await typingEffect(elementsTypingEffects[index], text, 25)
    
        }
    
    }

})

async function typingEffect(element, text, time = 50) {

    let currentTextLetter = 0,
        interval = null

    return new Promise((resolve) => {

        interval = setInterval(() => {

            if(currentTextLetter >= text.length){

                clearInterval(interval)
                resolve()
                return

            }

            element.textContent += text[currentTextLetter]
            
            currentTextLetter++

        }, time)

    })

}

async function renderProjects() {

    if(!projectsContainer) return

    try {

        const skeletonView = await View.render('components/projects/project/skeleton')
        projectsContainer.innerHTML = skeletonView.repeat(2)

        const [projects, techs] = await Promise.all([projectsPromise, techsPromise])

        await Sections.renderProjects(projectsContainer, projects, techs)

        Previews.mount(projectsContainer)
        Voxels.mount(projectsContainer.querySelectorAll('canvas.voxel'))
        Floor.mount(projectsContainer.querySelectorAll('.synth-bg .floor'))

    } catch (error) {
        console.error('Error loading projects:', error)
        projectsContainer.classList.add('loaded')
        projectsContainer.innerHTML = '<p class="error">Failed to load projects. Please try again later.</p>'
    }

}

async function renderServices() {

    if(!servicesContainer) return

    try {

        const [services, techs] = await Promise.all([fetchJSON('services'), techsPromise])

        await Sections.renderServices(servicesContainer, services, techs)

        ServicesTree.mount(servicesContainer)

    } catch (error) {
        console.error('Error loading services:', error)
    }

}

async function renderCompanies() {

    if(!companiesContainer) return

    try {

        await Sections.renderCompanies(companiesContainer, await fetchJSON('companies'))

    } catch (error) {
        console.error('Error loading companies:', error)
    }

}

async function renderProcess() {

    if(!processSection) return

    try {

        await Sections.renderProcess(
            processSection.querySelector('[data-process]'),
            processSection.querySelector('[data-process-view]'),
            await fetchJSON('process'),
        )

    } catch (error) {
        console.error('Error loading process:', error)
    }

}

/**
 * github.json (gerado pela Action, com commits) + números ao vivo da API (estrelas, forks,
 * último push), reordenado na hora. Se faltar um dos dois, usa o que tiver.
 */
async function loadRepos() {

    const [saved, live] = await Promise.all([
        fetchJSON('github').then(data => data.repos || []).catch(() => []),
        Github.getRepos().catch(() => null),
    ])

    if(live) return Github.mergeLive(saved, live)
    if(saved.length) return saved

    throw new Error('Sem dados do GitHub')

}

async function renderRepos() {

    if(!reposContainer) return

    try {

        await Repos.mount(reposContainer, await loadRepos())

        Animations.refresh()

    } catch (error) {
        console.warn('Não foi possível carregar os repositórios do GitHub:', error)
        reposContainer.innerHTML = '<p class="error">Não deu pra carregar os repositórios agora, mas eles estão todos no meu perfil.</p>'
    }

}

// Navbar ganha fundo de vidro depois que a página desce
const updateNavbar = () => navbar?.classList.toggle('scrolled', window.scrollY > 40)

window.addEventListener('scroll', updateNavbar, { passive: true })
updateNavbar()

// Marca no menu a seção que está na tela
const menuLinks = [...document.querySelectorAll('.menus .menu a[href^="#"]')]
const sectionObserver = new IntersectionObserver((entries) => {

    entries.filter(entry => entry.isIntersecting).forEach(entry => {

        menuLinks.forEach(link => {
            link.parentElement.classList.toggle('active', link.getAttribute('href') === `#${entry.target.id}`)
        })

    })

}, { rootMargin: '-45% 0px -50% 0px' })

new Set(menuLinks.map(link => link.getAttribute('href')))
    .forEach(hash => {
        const section = document.querySelector(hash)
        if(section) sectionObserver.observe(section)
    })

async function renderReviews() {

    if(!reviewsStage) return

    const track = reviewsStage.querySelector('[data-reviews]')

    try {

        // Todas as avaliações ativas, numa ordem nova a cada carregamento
        const reviews = Utils.shuffle((await fetchJSON('customers_reviews')).filter(review => review.status))

        await Sections.renderReviews(track, reviews)

        reviewsStage.querySelector('[data-reviews-total]').textContent = String(track.children.length).padStart(2, '0')

    } catch (error) {
        console.error('Error loading customers reviews:', error)
        track.innerHTML = '<p class="error">Não deu pra carregar as avaliações agora. Tenta de novo daqui a pouco.</p>'
    }

}
