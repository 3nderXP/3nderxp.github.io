import Config from './config.js'

const API = 'https://api.github.com'
const CACHE_TTL = 60 * 60 * 1000

/**
 * Busca na API do GitHub guardando o resultado por 1 hora no navegador, pra não estourar
 * o limite de requisições anônimas (60 por hora) de quem visita o site.
 */
const cached = async (key, load) => {

    try {

        const { time, data } = JSON.parse(localStorage.getItem(key)) || {}

        if(time && Date.now() - time < CACHE_TTL) return data

    } catch {}

    const data = await load()

    try {
        localStorage.setItem(key, JSON.stringify({ time: Date.now(), data }))
    } catch {}

    return data

}

const request = async (url) => {

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

    try {

        return await fetch(url, { signal: controller.signal })

    } finally {

        clearTimeout(timeout)

    }

}

const getJSON = async (url) => {

    const response = await request(url)

    if(!response.ok) throw new Error(`GitHub API respondeu ${response.status}`)

    return response.json()

}

const getProfile = () => cached('github-profile', async () => {

    const { public_repos, followers, html_url } = await getJSON(`${API}/users/${Config.githubUser}`)

    return { public_repos, followers, html_url }

})

/**
 * Total de commits da branch principal com 1 requisição só: pede 1 commit por página
 * e lê o número da última página no cabeçalho Link.
 */
const getCommitCount = async (repo) => {

    const response = await request(`${API}/repos/${Config.githubUser}/${repo}/commits?per_page=1`)

    if(response.status === 409) return 0 // repositório vazio
    if(!response.ok) throw new Error(`GitHub API respondeu ${response.status}`)

    const last = (response.headers.get('Link') || '').match(/[?&]page=(\d+)>;\s*rel="last"/)

    return last ? Number(last[1]) : (await response.json()).length

}

/**
 * Mesma pontuação do scripts/github-data.py: estrelas x10, forks x6,
 * commits em escala log e bônus por atividade recente.
 */
const relevance = (repo) => {

    const days = (Date.now() - new Date(repo.pushedAt)) / 86400000
    const commits = Number.isFinite(repo.commits) ? repo.commits : 0

    return repo.stars * 10 + repo.forks * 6 + Math.log2(commits + 1) * 4 + (days <= 90 ? 6 : days <= 365 ? 3 : 0)

}

/** Próxima página no cabeçalho Link da API (rel="next") */
const nextPage = (response) => (response.headers.get('Link') || '').match(/<([^>]+)>;\s*rel="next"/)?.[1] || null

/**
 * Todos os repositórios públicos (estrelas, forks, último push), seguindo a paginação
 * da API (100 por página). Os commits vêm depois, só dos que forem aparecer.
 */
const getRepos = () => cached('github-repos-list-v1', async () => {

    const repos = []
    let url = `${API}/users/${Config.githubUser}/repos?sort=pushed&per_page=100`

    while(url){

        const response = await request(url)

        if(!response.ok) throw new Error(`GitHub API respondeu ${response.status}`)

        repos.push(...await response.json())
        url = nextPage(response)

    }

    return repos
        .filter(repo => !repo.fork && !repo.archived && repo.name.toLowerCase() !== Config.githubUser.toLowerCase())
        .map(repo => ({
            name: repo.name,
            description: repo.description,
            url: repo.html_url,
            language: repo.language,
            stars: repo.stargazers_count,
            forks: repo.forks_count,
            commits: null,
            pushedAt: repo.pushed_at,
        }))

})

/**
 * Commits ao vivo de uma lista de repos, cada um guardado 1 hora. Assim o "ver mais"
 * só gasta requisição com os repos que entram na tela.
 */
const getCommits = async (names) => {

    const key = 'github-commits-v1'
    let store = {}

    try { store = JSON.parse(localStorage.getItem(key)) || {} } catch {}

    const fresh = (name) => store[name] && Date.now() - store[name].time < CACHE_TTL
    const missing = names.filter(name => !fresh(name))

    const results = await Promise.allSettled(missing.map(getCommitCount))

    results.forEach((result, index) => {
        if(result.status === 'fulfilled') store[missing[index]] = { time: Date.now(), count: result.value }
    })

    try { localStorage.setItem(key, JSON.stringify(store)) } catch {}

    return Object.fromEntries(names.filter(name => store[name]).map(name => [name, store[name].count]))

}

/**
 * Ordena os dados ao vivo. O github.json (gerado pela Action) completa o que a API anônima
 * não dá de uma vez: commits de todos (pra ordenar sem 1 requisição por repo), quais estão
 * fixados no perfil e a cor da linguagem. Os commits ao vivo entram quando o card aparece.
 */
const mergeLive = (saved, live) => {

    const byName = new Map(saved.map(repo => [repo.name, repo]))

    return live
        .map(repo => {

            const base = byName.get(repo.name) || {}

            return {
                ...repo,
                commits: repo.commits ?? base.commits ?? null,
                languageColor: base.languageColor,
                pinned: base.pinned ?? false,
                featured: base.featured ?? false,
            }

        })
        .sort((a, b) => relevance(b) - relevance(a))

}

export default {
    getProfile,
    getRepos,
    getCommits,
    mergeLive,
}
