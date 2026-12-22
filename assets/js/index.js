import Config from './config.js'
import Utils from './utils.js'
import View from './view.js'
import Skills from './skills.js'
import Sections from './sections.js'
import Github from './github.js'
import Animations from './animations.js'

const elementsTypingEffects = document.querySelectorAll('.typing-effect')
const menusHamburgueres = document.querySelectorAll('.menu-hamburguer')
const customersReviewsContainer = document.querySelector('.customers-reviews .reviews')

let customersReviews

const projectsContainer = document.querySelector('[data-projects]')
const servicesContainer = document.querySelector('[data-services]')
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
    await Promise.all([renderServices(), renderProjects(), renderProcess()])

    Animations.hero(document.querySelector('#header'))
    Animations.projects(projectsContainer)
    Animations.process(processSection)
    Animations.reveal(document.querySelectorAll('[data-reveal]'))

    renderRepos()

    if(customersReviewsContainer){

        try {
            
            customersReviews = Utils.shuffle(await (await fetch(`${Config.urlBase}/assets/json/customers_reviews.json`)).json()).filter(customerReview => customerReview.status)

            const viewLocale = 'components/reviews/review'
            const customersReviewsView = await Promise.all(customersReviews.slice(0, 2).map(async (customerReview) => {
        
                return Utils.toHTML(await View.render(`${viewLocale}`, {
                    stars: (await View.render(`${viewLocale}/stars/star`)).repeat(customerReview.stars),
                    starsCount: customerReview.stars,
                    message: customerReview.message,
                    avatar: customerReview.avatar,
                    name: customerReview.name,
                    service: customerReview.service,
                }))
                
            }))
        
            customersReviewsContainer.innerHTML = null
        
            customersReviewsView.forEach((customerReview) => {

                customersReviewsContainer.appendChild(customerReview)
                
                const message = customerReview.querySelector('.message')
                const seeMore = message.querySelector('.see-more')

                const styles = getComputedStyle(message)
                const minHeight = styles.getPropertyValue('min-height').replace(/\D/g, '')
                
                if(message.clientHeight <= minHeight){

                    seeMore.remove()
                    return

                }

                message.style.maxHeight = `${message.clientHeight}px`
                message.style.height = `0%`

                seeMore.addEventListener('click', () => {

                    message.classList.toggle('see-more')

                })
        
            })

        } catch (error) {
            console.error('Error loading customers reviews:', error)
            customersReviewsContainer.innerHTML = '<p class="error">Failed to load customers reviews. Please try again later.</p>'
        }
    
    }
    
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

    } catch (error) {
        console.error('Error loading services:', error)
    }

}

async function renderProcess() {

    if(!processSection) return

    try {

        await Sections.renderProcess(processSection.querySelector('[data-process]'), await fetchJSON('process'))

    } catch (error) {
        console.error('Error loading process:', error)
    }

}

async function renderRepos() {

    if(!reposContainer) return

    try {

        await Sections.renderRepos(reposContainer, await Github.getRepos())

        Animations.reveal(reposContainer.querySelectorAll('[data-reveal]'))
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
