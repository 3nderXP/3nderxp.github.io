import Config from './config.js'

const API = 'https://api.github.com'

/**
 * Busca na API do GitHub guardando o resultado na sessão, pra não estourar o limite
 * de requisições anônimas (60 por hora) navegando pelo site.
 */
const cachedFetch = async (key, url, transform = (data) => data) => {

    const cached = sessionStorage.getItem(key)

    if(cached) return JSON.parse(cached)

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 6000)

    try {

        const response = await fetch(url, { signal: controller.signal })

        if(!response.ok) throw new Error(`GitHub API respondeu ${response.status}`)

        const data = transform(await response.json())

        sessionStorage.setItem(key, JSON.stringify(data))

        return data

    } finally {

        clearTimeout(timeout)

    }

}

const getProfile = () => cachedFetch(
    'github-profile',
    `${API}/users/${Config.githubUser}`,
    ({ public_repos, followers, html_url }) => ({ public_repos, followers, html_url }),
)

const getRepos = () => cachedFetch(
    'github-repos',
    `${API}/users/${Config.githubUser}/repos?sort=pushed&per_page=30`,
    (repos) => repos
        .filter(repo => !repo.fork && !repo.archived && repo.name.toLowerCase() !== Config.githubUser.toLowerCase())
        .map(({ name, description, html_url, language, stargazers_count, forks_count, pushed_at }) => ({
            name, description, html_url, language, stargazers_count, forks_count, pushed_at,
        })),
)

export default {
    getProfile,
    getRepos,
}
