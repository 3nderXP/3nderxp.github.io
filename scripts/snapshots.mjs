#!/usr/bin/env node
/**
 * Print longo (do topo até MAX_HEIGHT) de cada projeto que tem "site" no assets/json/projects.json.
 * Grava em assets/img/projects/live/<slug>.webp (+ <slug>-thumb.webp, só o topo) e anota no
 * JSON os caminhos ("snapshot", "snapshotThumb") e a data ("snapshotDate").
 *
 * O print é feito em fatias: a página é rolada uma tela por vez e as fatias são emendadas,
 * então conteúdo que só aparece no scroll (reveal, lazy-load, scroll suavizado) entra na
 * imagem. Projeto com tela de carregamento longa pode pedir
 * espera extra com "snapshotWait": <segundos>.
 *
 * Uso: npm install && npx playwright install chromium && npm run snapshots
 * Requer: Node 18+ e ImageMagick (convert com suporte a WebP).
 */

import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const JSON_PATH = join(ROOT, 'assets/json/projects.json')
const OUT_DIR = join(ROOT, 'assets/img/projects/live')

const WIDTH = 1280
const VIEWPORT_HEIGHT = 800
// Páginas longas são cortadas aqui: já dá um bom passeio no hover (6 telas)
const MAX_HEIGHT = 4800
// Largura gravada: o quadro tem no máximo ~930px. Com o corte acima a imagem fica em até
// 960x3600 (~14 MB descompactada); com 1280x9000 eram 46 MB, e PC fraco engasgava
const OUTPUT_WIDTH = 960
const QUALITY = 50
// Miniatura: só o topo da página, é o que aparece no quadro sem passar o mouse. O print
// longo só é baixado no hover (desktop). Altura em px da página, antes de reduzir
const THUMB_HEIGHT = 1100

const slugify = (name) => name
    .normalize('NFKD')
    .replace(/[^\x00-\x7f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Print em fatias: rola uma tela por vez, fotografa só o que está visível e emenda tudo.
 * O print "página inteira" do navegador não serve pra todo site: com scroll suavizado
 * (conteúdo num container fixo que se move) ele sai em branco depois da primeira tela.
 */
const capture = async (browser, site, wait, output) => {

    const context = await browser.newContext({
        viewport: { width: WIDTH, height: VIEWPORT_HEIGHT },
        // Sites que respeitam a preferência mostram o estado final em vez de animação pela metade
        reducedMotion: 'reduce',
        locale: 'pt-BR',
    })

    try {

        const page = await context.newPage()

        await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60_000 })
        await page.waitForLoadState('load', { timeout: 30_000 }).catch(() => {})
        await sleep(1000 + wait * 1000)

        // Primeira passada até o fim: carrega as imagens lazy e dispara os reveals
        const total = await page.evaluate(async ({ step, max }) => {

            const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

            for(let y = 0; y < Math.min(document.documentElement.scrollHeight, max); y += step){
                window.scrollTo(0, y)
                await sleep(200)
            }

            window.scrollTo(0, 0)

            return Math.min(document.documentElement.scrollHeight, max)

        }, { step: Math.round(VIEWPORT_HEIGHT * .7), max: MAX_HEIGHT })

        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})
        await sleep(1200)

        const tiles = []

        for(let y = 0; y < total; y += VIEWPORT_HEIGHT){

            // Última fatia: a rolagem para no fim da página, então recorta só o que falta
            const scroll = Math.min(y, Math.max(0, total - VIEWPORT_HEIGHT))

            await page.evaluate((top) => window.scrollTo(0, top), scroll)
            await sleep(y === 0 ? 300 : 1100)

            const tile = join(dirname(output), `${tiles.length}-${Date.now()}.png`)

            await page.screenshot({
                path: tile,
                clip: { x: 0, y: y - scroll, width: WIDTH, height: Math.min(VIEWPORT_HEIGHT, total - y) },
            })

            tiles.push(tile)

            // Header e botões fixos aparecem só na primeira fatia, não repetidos na emenda
            if(y === 0){
                await page.evaluate((viewport) => {
                    document.querySelectorAll('body *').forEach(element => {
                        const { position } = getComputedStyle(element)
                        const fixed = position === 'fixed' || position === 'sticky'
                        if(fixed && element.getBoundingClientRect().height < viewport * .5) element.style.setProperty('visibility', 'hidden', 'important')
                    })
                }, VIEWPORT_HEIGHT)
            }

        }

        execFileSync('convert', [...tiles, '-append', output])
        tiles.forEach(tile => rmSync(tile))

    } finally {
        await context.close()
    }

}

const projects = JSON.parse(readFileSync(JSON_PATH, 'utf-8'))
const work = mkdtempSync(join(tmpdir(), 'portfolio-snapshots-'))
const browser = await chromium.launch()
const today = new Date().toISOString().slice(0, 10)

try {

    for(const project of projects){

        if(!project.site) continue

        const slug = slugify(project.name)
        const png = join(work, `${slug}.png`)
        const relative = `./assets/img/projects/live/${slug}.webp`

        console.log(`→ ${project.site}`)

        try {
            await capture(browser, project.site, Number(project.snapshotWait) || 0, png)
            execFileSync('convert', [png, '-resize', `${OUTPUT_WIDTH}x`, '-strip', '-quality', String(QUALITY), '-define', 'webp:method=6', join(OUT_DIR, `${slug}.webp`)])
            execFileSync('convert', [png, '-crop', `${WIDTH}x${THUMB_HEIGHT}+0+0`, '+repage', '-resize', `${OUTPUT_WIDTH}x`, '-strip', '-quality', String(QUALITY), '-define', 'webp:method=6', join(OUT_DIR, `${slug}-thumb.webp`)])
        } catch (error) {
            console.error(`  falhou, mantendo o print anterior (se houver): ${error.message.split('\n')[0]}`)
            continue
        }

        // Print antigo em outro formato sai, e a capa que apontava pra ele passa pro novo
        const old = join(OUT_DIR, `${slug}.jpg`)
        if(existsSync(old)) rmSync(old)
        if(project.image === `./assets/img/projects/live/${slug}.jpg`) project.image = relative

        project.snapshot = relative
        project.snapshotThumb = relative.replace(/\.webp$/, '-thumb.webp')
        project.snapshotDate = today

        console.log(`  ok: ${relative.slice(2)}`)

    }

} finally {
    await browser.close()
    rmSync(work, { recursive: true, force: true })
}

writeFileSync(JSON_PATH, JSON.stringify(projects, null, 4) + '\n')

console.log('Pronto.')
