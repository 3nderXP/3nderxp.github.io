const config = {
    // Raiz do site a partir deste arquivo (assets/js/config.js), funciona no GitHub Pages e localmente
    urlBase: new URL('../../', import.meta.url).href.replace(/\/$/, ''),
    githubUser: '3nderXP',
    codingSince: 2018,
    // Telemetria (assets/js/analytics.js). A chave do projeto no PostHog é pública; sem ela, nada é enviado
    analytics: {
        key: 'phc_vzgqGmB85F75QAvSYzNqaVL5wPzbVrpXuGzixytZRneQ',
        host: 'https://us.i.posthog.com',
        site: '3nderxp.github.io',
    },
}

export default config