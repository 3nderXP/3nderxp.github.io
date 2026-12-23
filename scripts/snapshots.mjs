#!/usr/bin/env node
/**
 * Print 16:9 do topo de cada projeto que tem "site" no assets/json/projects.json.
 * Grava em assets/img/projects/live/<slug>.webp (960x540) e <slug>-sm.webp (640x360, celular) e
 * anota no JSON o caminho ("image") e a data ("snapshotDate"). Projeto com tela de carregamento
 * longa pode pedir espera extra com "snapshotWait": <segundos>.
 *
 * Projeto sem "site" usa uma imagem própria em "image", também 16:9 e com a versão -sm ao lado.
 *
 * Uso: npm install && npx playwright install chromium && npm run snapshots
 * Requer: Node 18+ e ImageMagick (convert com suporte a WebP).
 */

import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const JSON_PATH = join(ROOT, 'assets/json/projects.json')
const OUT_DIR = join(ROOT, 'assets/img/projects/live')

const VIEWPORT = { width: 1280, height: 720 }
// O quadro tem no máximo ~1000px no desktop e ~400px no celular
const SIZES = { '': '960x540', '-sm': '640x360' }
const QUALITY = 60

const slugify = (name) => name
    .normalize('NFKD')
    .replace(/[^\x00-\x7f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

const capture = async (browser, site, wait, output) => {

    const context = await browser.newContext({
        viewport: VIEWPORT,
        // Sites que respeitam a preferência mostram o estado final em vez de animação pela metade
        reducedMotion: 'reduce',
        locale: 'pt-BR',
    })

    try {

        const page = await context.newPage()

        await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60_000 })
        await page.waitForLoadState('load', { timeout: 30_000 }).catch(() => {})
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})
        await sleep(1500 + wait * 1000)
        await page.screenshot({ path: output })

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

            for(const [suffix, size] of Object.entries(SIZES)){
                execFileSync('convert', [png, '-resize', size, '-strip', '-quality', String(QUALITY), '-define', 'webp:method=6', join(OUT_DIR, `${slug}${suffix}.webp`)])
            }

        } catch (error) {
            console.error(`  falhou, mantendo o print anterior (se houver): ${error.message.split('\n')[0]}`)
            continue
        }

        project.image = relative
        project.snapshotDate = today

        console.log(`  ok: ${relative.slice(2)}`)

    }

} finally {
    await browser.close()
    rmSync(work, { recursive: true, force: true })
}

writeFileSync(JSON_PATH, JSON.stringify(projects, null, 4) + '\n')

console.log('Pronto.')
