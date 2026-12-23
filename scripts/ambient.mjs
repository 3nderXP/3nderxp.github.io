#!/usr/bin/env node
/**
 * Compõe o som ambiente do site (assets/audio/ambient.mp3): dreamwave calmo com bateria
 * anos 80, original, todo sintetizado aqui, sem sample nem música de terceiros. O botão da navbar toca (assets/js/ambient.js).
 *
 * A música é montada com Web Audio num Chromium sem janela e convertida com ffmpeg.
 *
 * Loop perfeito: a introdução (compassos 0 a 7) toca uma vez e o corpo (8 a 63) se repete. O
 * arquivo segue além do corpo, tocando de novo o começo dele, e o player salta do compasso 68
 * pro 12, dois trechos iguais. Longe da virada, as caudas de reverb e eco já são as mesmas.
 * Mudou o andamento ou os compassos? Atualize LOOP em assets/js/ambient.js.
 *
 * Uso: npm install && npx playwright install chromium && npm run ambient
 */

import { chromium } from 'playwright'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUTPUT = join(dirname(fileURLToPath(import.meta.url)), '../assets/audio/ambient.mp3')

/** Roda dentro do navegador e devolve o WAV (16 bits, estéreo) em base64 */
const compose = async () => {

    const RATE = 44100
    // 82 BPM, com a batida num número inteiro de amostras: as repetições saem idênticas
    const BEAT = Math.round(60 / 82 * RATE) / RATE
    const BAR = BEAT * 4

    // Partes da música, em compassos: [começo, fim)
    const BODY = [8, 64]
    const LOOP = [12, 68]
    const DRUMS = 4
    const BREAKS = [[24, 28], [56, 60]]
    const LENGTH = BAR * LOOP[1] + .5

    /** Compasso equivalente dentro da música: depois do fim do corpo, volta pro começo dele */
    const part = (bar) => bar < BODY[1] ? bar : bar - (BODY[1] - BODY[0])
    const isBreak = (bar) => BREAKS.some(([start, end]) => part(bar) >= start && part(bar) < end)

    // Cada camada é uma função que agenda um compasso
    const layers = []

    const context = new OfflineAudioContext(2, Math.ceil(LENGTH * RATE), RATE)
    const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)

    // Sorteio fixo: a música sai sempre igual
    let seed = 1984
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647

    const gain = (value, ...outputs) => {
        const node = context.createGain()
        node.gain.value = value
        outputs.forEach(output => node.connect(output))
        return node
    }

    const filter = (type, frequency, q, output) => {
        const node = context.createBiquadFilter()
        node.type = type
        node.frequency.value = frequency
        node.Q.value = q
        node.connect(output)
        return node
    }

    const oscillator = (type, frequency, detune, start, stop, output) => {
        const node = context.createOscillator()
        node.type = type
        node.frequency.value = frequency
        node.detune.value = detune
        node.connect(output)
        node.start(start)
        node.stop(stop)
        return node
    }

    const pan = (value, output) => {
        const node = context.createStereoPanner()
        node.pan.value = value
        node.connect(output)
        return node
    }

    // ---------- saída, reverb e eco ----------

    const master = gain(0, context.destination)
    master.gain.setValueAtTime(0, 0)
    master.gain.linearRampToValueAtTime(.8, 4)

    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -18
    compressor.ratio.value = 3
    compressor.connect(master)
    const mix = filter('lowpass', 13000, .3, compressor)

    const impulse = context.createBuffer(2, RATE * 3.6, RATE)
    for(let channel = 0; channel < 2; channel++){
        const data = impulse.getChannelData(channel)
        let smooth = 0
        for(let i = 0; i < data.length; i++){
            const t = i / data.length
            // Cauda que escurece conforme some
            smooth += ((random() * 2 - 1) - smooth) * (.55 - t * .45)
            data[i] = smooth * (1 - t) ** 2.6
        }
    }
    const reverb = context.createConvolver()
    reverb.buffer = impulse
    reverb.connect(gain(.55, mix))

    const echo = gain(1)
    const left = context.createDelay(2)
    const right = context.createDelay(2)
    left.delayTime.value = BEAT * .75
    right.delayTime.value = BEAT * .75
    echo.connect(left)
    left.connect(right)
    right.connect(gain(.42, left))
    left.connect(pan(-.6, gain(.4, mix, reverb)))
    right.connect(pan(.6, gain(.4, mix, reverb)))

    // ---------- harmonia: dois compassos por acorde ----------

    const CHORDS = [
        { root: 33, notes: [57, 60, 64, 67, 71] },   // Am9
        { root: 29, notes: [57, 60, 64, 65, 72] },   // Fmaj7
        { root: 36, notes: [55, 59, 64, 67, 74] },   // Cmaj9
        { root: 31, notes: [55, 59, 62, 64, 71] },   // G6
    ]

    // O colchão abaixa a cada bumbo e volta: a "respirada" típica do synthwave
    const pump = gain(1, mix, reverb)
    const pad = filter('lowpass', 500, .8, pump)
    pad.frequency.setValueAtTime(420, 0)
    for(let bar = 0; bar <= LOOP[1]; bar += 4){
        pad.frequency.linearRampToValueAtTime(2300, (bar + 2) * BAR)
        pad.frequency.linearRampToValueAtTime(750, (bar + 4) * BAR)
    }

    layers.push((bar) => {

        if(bar % 2) return

        const { root, notes } = CHORDS[bar / 2 % 4]
        const start = bar * BAR
        const end = start + BAR * 2

        // Colchão: serras levemente desafinadas, abertas no estéreo
        notes.forEach((note, index) => {

            const envelope = gain(0, pad)
            envelope.gain.setValueAtTime(0, start)
            envelope.gain.linearRampToValueAtTime(.04, start + 1.8)
            envelope.gain.setValueAtTime(.04, end - .4)
            envelope.gain.linearRampToValueAtTime(0, end + 2)

            ;[-13, 0, 12].forEach((detune, voice) => {
                oscillator('sawtooth', hz(note), detune + random() * 3, start, end + 2.1, pan((voice - 1) * .7 * (index % 2 ? -1 : 1), envelope))
            })

        })

        // Baixo em colcheias, pulando de oitava
        for(let step = 0; step < 16; step++){

            const at = start + step * BEAT / 2

            if(bar < DRUMS || isBreak(bar)) continue

            const stop = at + BEAT * .46
            const note = root + ([3, 6].includes(step % 8) ? 12 : 0)
            const envelope = gain(0, mix)
            const tone = filter('lowpass', 900, 3, envelope)

            tone.frequency.setValueAtTime(900, at)
            tone.frequency.exponentialRampToValueAtTime(220, stop)
            envelope.gain.setValueAtTime(0, at)
            envelope.gain.linearRampToValueAtTime(step % 2 ? .13 : .1, at + .012)
            envelope.gain.exponentialRampToValueAtTime(.04, stop - .03)
            envelope.gain.linearRampToValueAtTime(0, stop)
            oscillator('sawtooth', hz(note), -4, at, stop, gain(.6, tone))
            oscillator('square', hz(note), 4, at, stop, gain(.35, tone))
            oscillator('sine', hz(root), 0, at, stop, envelope)

        }

    })

    // ---------- arpejo em semicolcheias, com eco ----------

    const PATTERN = [0, 2, 4, 2, 3, 1, 4, 2, 0, 3, 4, 1, 2, 4, 3, 1]

    layers.push((bar) => {

        if(bar < 2) return

        const { notes } = CHORDS[Math.floor(bar / 2) % 4]
        // Vai aparecendo na introdução
        const level = Math.min(1, (bar - 1) / 5) * .032

        PATTERN.forEach((step, index) => {

            const at = (bar * 16 + index) * BEAT / 4 + random() * .004
            const envelope = gain(0, pan(index % 2 ? .3 : -.3, gain(1, mix, echo)))
            const tone = filter('lowpass', 1400 + random() * 900, 2, envelope)

            tone.frequency.exponentialRampToValueAtTime(500, at + .26)
            envelope.gain.setValueAtTime(0, at)
            envelope.gain.linearRampToValueAtTime(level * (index % 4 ? .75 : 1), at + .008)
            envelope.gain.exponentialRampToValueAtTime(.0004, at + .3)
            oscillator('square', hz(notes[step] + 12), 0, at, at + .32, gain(.5, tone))
            oscillator('triangle', hz(notes[step] + 12), 4, at, at + .32, tone)

        })

    })

    // ---------- sinos de piano elétrico (FM, estilo DX7), respondendo aos acordes ----------

    const bell = (at, note, level, side) => {

        const envelope = gain(0, pan(side, gain(1, mix, echo, reverb)))
        const depth = gain(0)
        const carrier = oscillator('sine', hz(note), 0, at, at + 2.4, envelope)

        // O brilho metálico do ataque vem da modulação, que some antes da nota
        oscillator('sine', hz(note) * 4, 3, at, at + 2.4, depth)
        depth.connect(carrier.frequency)
        depth.gain.setValueAtTime(hz(note) * 1.6, at)
        depth.gain.exponentialRampToValueAtTime(1, at + .5)
        envelope.gain.setValueAtTime(0, at)
        envelope.gain.linearRampToValueAtTime(level, at + .006)
        envelope.gain.exponentialRampToValueAtTime(.0004, at + 2.3)

    }

    layers.push((bar) => {

        if(bar % 2) return

        const { notes } = CHORDS[bar / 2 % 4]

        ;[[0, 4], [1.5, 3], [2.5, 2], [4.5, 4], [6, 1]].forEach(([beat, step], index) => {
            bell(bar * BAR + beat * BEAT, notes[step] + 12, index ? .028 : .038, index % 2 ? .45 : -.45)
        })

    })

    // ---------- melodia: poucas notas, longas ----------

    const THEME = [
        [0, 0, 76, 3], [0, 3, 79, 1], [1, 0, 76, 3.5], [2, 0, 72, 3], [2, 3, 74, 1], [3, 0, 76, 3.5],
        [4, 0, 79, 3], [4, 3, 83, 1], [5, 0, 79, 3.5], [6, 0, 74, 4], [7, 0, 71, 3.5],
    ]
    // Mesma frase, com outro final: a volta do meio sobe em vez de descansar
    const ANSWER = [
        [0, 0, 72, 3], [0, 3, 76, 1], [1, 0, 79, 3.5], [2, 0, 76, 3], [2, 3, 74, 1], [3, 0, 72, 3.5],
        [4, 0, 74, 3], [4, 3, 76, 1], [5, 0, 83, 3.5], [6, 0, 79, 3], [6, 3, 76, 1], [7, 0, 74, 3.5],
    ]
    const MELODY = [[16, THEME], [32, ANSWER], [48, THEME]]
        .flatMap(([first, phrase]) => phrase.map(([bar, ...rest]) => [first + bar, ...rest]))

    layers.push((current) => MELODY.filter(([bar]) => bar === current).forEach(([bar, beat, note, length]) => {

        const at = bar * BAR + beat * BEAT
        const stop = at + length * BEAT
        const envelope = gain(0, gain(1, mix, echo, reverb))
        const tone = filter('lowpass', 1500, 1, envelope)
        const vibrato = gain(6)

        oscillator('sine', 4.6, 0, at, stop + .7, vibrato)
        envelope.gain.setValueAtTime(0, at)
        envelope.gain.linearRampToValueAtTime(.05, at + .18)
        envelope.gain.setValueAtTime(.05, stop - .1)
        envelope.gain.linearRampToValueAtTime(0, stop + .6)

        ;[-6, 6].forEach(detune => vibrato.connect(oscillator('sawtooth', hz(note), detune, at, stop + .7, gain(.6, tone)).detune))

    }))

    // ---------- bateria de máquina, anos 80 ----------

    const noise = context.createBuffer(1, RATE, RATE)
    noise.getChannelData(0).forEach((_, index, data) => data[index] = random() * 2 - 1)

    const drums = gain(.92, mix)
    const wash = gain(.8, reverb)

    /** Ruído com envelope: chimbal, esteira e palma. hold segura o volume antes de cair */
    const hit = (at, { hold = 0, decay, level, type, frequency }, ...outputs) => {
        const source = context.createBufferSource()
        const envelope = gain(0, ...outputs)
        source.buffer = noise
        source.connect(filter(type, frequency, .7, envelope))
        envelope.gain.setValueAtTime(level, at)
        envelope.gain.setValueAtTime(level * (hold ? .7 : 1), at + hold)
        envelope.gain.exponentialRampToValueAtTime(.0005, at + hold + decay)
        source.start(at, random() * .3, hold + decay)
    }

    /** Pele: tom que cai rápido (bumbo, corpo da caixa e tons) */
    const skin = (at, from, to, length, level, output) => {
        const envelope = gain(0, output)
        const tone = oscillator('sine', from, 0, at, at + length + .05, envelope)
        tone.frequency.setValueAtTime(from, at)
        tone.frequency.exponentialRampToValueAtTime(to, at + length * .35)
        envelope.gain.setValueAtTime(level, at)
        envelope.gain.exponentialRampToValueAtTime(.001, at + length)
    }

    const kick = (at, level = .42) => {
        skin(at, 150, 46, .34, level, drums)
        hit(at, { decay: .015, level: level * .25, type: 'lowpass', frequency: 3000 }, drums)
        pump.gain.setValueAtTime(.62, at)
        pump.gain.linearRampToValueAtTime(1, at + BEAT * .7)
    }

    /** Caixa com "gated reverb": a cauda fica cheia e é cortada de repente */
    const snare = (at, level = 1) => {
        skin(at, 240, 175, .16, .17 * level, drums)
        hit(at, { decay: .13, level: .12 * level, type: 'highpass', frequency: 1500 }, drums, wash)
        hit(at + .012, { hold: .24, decay: .09, level: .085 * level, type: 'bandpass', frequency: 1100 }, pan(-.5, drums), pan(.5, drums))
        ;[0, .011, .023].forEach(late => hit(at + late, { decay: .07, level: .05 * level, type: 'bandpass', frequency: 1700 }, drums))
    }

    const tom = (at, from, side) => {
        const output = pan(side, drums)
        skin(at, from, from * .55, .34, .26, output)
        hit(at, { hold: .13, decay: .04, level: .035, type: 'bandpass', frequency: 700 }, output)
    }

    layers.push((bar) => {

        if(bar < DRUMS) return

        const start = bar * BAR
        const at = (beat) => start + beat * BEAT
        const quiet = isBreak(bar)
        const full = bar >= BODY[0] && !quiet
        // Virada de tons no último compasso antes de cada parte nova
        const fill = [15, 23, 27, 31, 39, 47, 55, 59, 63].includes(part(bar))

        kick(at(0))
        if(!quiet) kick(at(2))
        if(full && bar % 2) kick(at(2.5), .3)

        if(!quiet) snare(at(1), full ? 1 : .7)
        if(!quiet && !fill) snare(at(3), full ? 1 : .7)

        // Chimbal em semicolcheias, com acento no contratempo
        for(let step = 0; step < 16; step++){
            if(!full && step % 2) continue
            const accent = step % 4 === 2 ? 1 : step % 2 ? .4 : .65
            hit(at(step / 4), { decay: .035, level: .032 * accent, type: 'highpass', frequency: 8000 }, pan(.25, drums))
        }

        if(full && !fill) hit(at(3.5), { decay: .2, level: .035, type: 'highpass', frequency: 7000 }, pan(.25, drums))

        if(fill) [[3, 210, -.5], [3.25, 210, -.4], [3.5, 160, 0], [3.75, 120, .5]].forEach(([beat, from, side]) => tom(at(beat), from, side))

        // Prato abrindo cada parte
        if([8, 16, 28, 32, 40, 48, 60].includes(part(bar))) hit(at(0), { decay: 1, level: .06, type: 'highpass', frequency: 5000 }, drums, reverb)

    })

    // ---------- montagem ----------

    /** Agenda um compasso; o sorteio depende só da posição na música, então repetição sai igual */
    const schedule = (bar) => layers.forEach((layer, index) => {
        seed = 1984 + part(bar) * 97 + index * 7919
        for(let i = 0; i < 5; i++) random()
        layer(bar)
    })

    schedule(0)

    // Um compasso por vez, pouco antes da hora: com tudo criado de uma vez o render leva minutos
    for(let bar = 1; bar <= LOOP[1]; bar++){
        context.suspend(bar * BAR - .1).then(() => {
            schedule(bar)
            context.resume()
        })
    }

    // ---------- WAV ----------

    const buffer = await context.startRendering()
    const channels = [buffer.getChannelData(0), buffer.getChannelData(1)]
    const samples = new Int16Array(buffer.length * 2)

    // Garantia: os últimos 50 ms antes do salto se fundem com os que vêm antes do destino
    const [from, to] = LOOP.map(bar => Math.round(bar * BAR * RATE))
    const blend = Math.round(.05 * RATE)
    let gap = 0
    let peak = 0

    channels.forEach(data => {
        for(let i = 0; i < blend; i++){
            const amount = (i + 1) / blend
            const source = data[from - blend + i]
            const target = data[to - blend + i]
            gap = Math.max(gap, Math.abs(source - target))
            data[to - blend + i] = target + (source - target) * amount
        }
        data.forEach(value => peak = Math.max(peak, Math.abs(value)))
    })

    for(let i = 0; i < buffer.length; i++) for(let c = 0; c < 2; c++) samples[i * 2 + c] = Math.max(-1, Math.min(1, channels[c][i])) * 32767

    console.log(`loop de ${(from / RATE).toFixed(6)} a ${(to / RATE).toFixed(6)} s, pico ${peak.toFixed(3)}, diferença na emenda ${gap.toFixed(5)}`)

    const header = new DataView(new ArrayBuffer(44))
    const text = (offset, value) => [...value].forEach((letter, index) => header.setUint8(offset + index, letter.charCodeAt(0)))

    text(0, 'RIFF'); header.setUint32(4, 36 + samples.byteLength, true); text(8, 'WAVEfmt ')
    header.setUint32(16, 16, true); header.setUint16(20, 1, true); header.setUint16(22, 2, true)
    header.setUint32(24, RATE, true); header.setUint32(28, RATE * 4, true)
    header.setUint16(32, 4, true); header.setUint16(34, 16, true)
    text(36, 'data'); header.setUint32(40, samples.byteLength, true)

    const reader = new FileReader()

    return new Promise(resolve => {
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.readAsDataURL(new Blob([header, samples]))
    })

}

const work = mkdtempSync(join(tmpdir(), 'portfolio-ambient-'))
const browser = await chromium.launch()

try {

    const page = await browser.newPage()

    page.on('console', message => console.log(message.text()))
    const wav = join(work, 'ambient.wav')

    writeFileSync(wav, Buffer.from(await page.evaluate(compose), 'base64'))
    mkdirSync(dirname(OUTPUT), { recursive: true })

    // Ganho fixo: um normalizador que varia com o tempo deixaria os dois lados da emenda diferentes
    const measure = spawnSync('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'loudnorm=I=-19:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    const { input_i: loudness, input_tp: truePeak } = JSON.parse(measure.slice(measure.lastIndexOf('{'), measure.lastIndexOf('}') + 1))
    const volume = Math.min(-19 - loudness, -1.5 - truePeak).toFixed(2)

    console.log(`volume medido ${loudness} LUFS, pico ${truePeak} dB, ajuste ${volume} dB`)

    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-af', `volume=${volume}dB`, '-ar', '44100', '-b:a', '96k', '-map_metadata', '-1', OUTPUT])

} finally {
    await browser.close()
    rmSync(work, { recursive: true, force: true })
}

console.log('Pronto: assets/audio/ambient.mp3')
