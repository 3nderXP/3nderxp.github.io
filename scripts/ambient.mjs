#!/usr/bin/env node
/**
 * Compõe o som ambiente do site (assets/audio/ambient.mp3): retrowave noturno em ré menor,
 * com baixo em oitavas, chorus e bateria eletrônica anos 80. Original, todo sintetizado aqui, sem sample nem música de terceiros. O botão da navbar toca (assets/js/ambient.js).
 *
 * A música é montada com Web Audio num Chromium sem janela e convertida com ffmpeg.
 *
 * Loop perfeito: a introdução (compassos 0 a 7) toca uma vez e o corpo (8 a 63) se repete. O
 * arquivo segue além do corpo, tocando de novo o começo dele, e o player salta do compasso 68
 * pro 12, dois trechos iguais. Longe da virada, as caudas de reverb e eco já são as mesmas.
 * Mudou o andamento ou os compassos? O ambient.json (andamento, loop e pausas, lido
 * pelo site) sai junto, sempre de acordo.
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
    // 84 BPM, com a batida num número inteiro de amostras: as repetições saem idênticas
    const BEAT = Math.round(60 / 84 * RATE) / RATE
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
    master.gain.linearRampToValueAtTime(.8, 2)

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
    reverb.connect(gain(.6, mix))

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

    // ---------- chorus: o que dá o som largo e macio dos sintetizadores da época ----------

    // LFO de 0,5 Hz: dá um número inteiro de voltas no corpo da música, então o loop emenda igual
    const pump = gain(1, mix, gain(.45, reverb))
    const chorus = gain(1, gain(.7, pump))

    ;[-1, 1].forEach(side => {
        const delay = context.createDelay(.1)
        delay.delayTime.value = .014
        oscillator('sine', .5, 0, 0, LENGTH, gain(.0032 * side, delay.delayTime))
        chorus.connect(delay)
        delay.connect(pan(side * .85, gain(.6, pump)))
    })

    // ---------- harmonia: um compasso por acorde, em ré menor ----------

    // As vozes andam pouco de um acorde pro outro; o grave fica livre pro baixo
    const CHORDS = [
        { root: 38, notes: [57, 60, 65, 69, 76] },   // Dm9
        { root: 38, notes: [57, 60, 65, 69, 74] },   // Dm7
        { root: 34, notes: [57, 62, 65, 69, 74] },   // Bbmaj7
        { root: 36, notes: [55, 60, 64, 67, 74] },   // Cadd9
        { root: 38, notes: [57, 60, 65, 69, 76] },   // Dm9
        { root: 38, notes: [57, 60, 65, 69, 74] },   // Dm7
        { root: 31, notes: [58, 62, 65, 70, 74] },   // Gm7
        { root: 33, notes: [57, 60, 64, 67, 72] },   // Am7
    ]

    // ---------- colchão ----------

    const pad = filter('lowpass', 700, .5, chorus)
    pad.frequency.setValueAtTime(500, 0)
    for(let bar = 0; bar <= LOOP[1]; bar += 8){
        pad.frequency.linearRampToValueAtTime(2000, (bar + 6) * BAR)
        pad.frequency.linearRampToValueAtTime(800, (bar + 8) * BAR)
    }

    layers.push((bar) => {

        const start = bar * BAR
        const end = start + BAR

        CHORDS[bar % 8].notes.forEach(note => {

            const envelope = gain(0, pad)
            envelope.gain.setValueAtTime(0, start)
            envelope.gain.linearRampToValueAtTime(.034, start + .25)
            envelope.gain.setValueAtTime(.034, end - .05)
            envelope.gain.linearRampToValueAtTime(0, end + .6)
            ;[-6, 6].forEach(detune => oscillator('sawtooth', hz(note), detune, start, end + .7, envelope))

        })

    })

    // ---------- baixo em colcheias, alternando a oitava ----------

    const BASS = [0, 0, 12, 0, 0, 12, 0, 12]

    layers.push((bar) => {

        if(bar < DRUMS || isBreak(bar)) return

        const { root } = CHORDS[bar % 8]
        const next = CHORDS[(bar + 1) % 8].root

        BASS.forEach((jump, step) => {

            const at = (bar * 8 + step) * BEAT / 2
            const stop = at + BEAT * .4
            // A última nota já aponta pro acorde seguinte
            const note = step === 7 && next !== root ? next + 12 : root + jump
            const envelope = gain(0, pump)
            const tone = filter('lowpass', 1100, 2, envelope)

            tone.frequency.setValueAtTime(jump ? 1400 : 1000, at)
            tone.frequency.exponentialRampToValueAtTime(260, at + BEAT * .3)
            envelope.gain.setValueAtTime(0, at)
            envelope.gain.linearRampToValueAtTime(jump ? .15 : .19, at + .006)
            envelope.gain.setValueAtTime(jump ? .13 : .17, stop - .06)
            envelope.gain.linearRampToValueAtTime(0, stop)
            oscillator('sawtooth', hz(note), 0, at, stop, gain(.7, tone))
            oscillator('square', hz(note), 5, at, stop, gain(.3, tone))
            oscillator('sine', hz(note), 0, at, stop, gain(.7, envelope))

        })

    })

    // ---------- arpejo em semicolcheias, subindo e descendo ----------

    const PATTERN = [0, 1, 2, 3, 4, 3, 2, 1]

    layers.push((bar) => {

        const { notes } = CHORDS[bar % 8]
        const level = isBreak(bar) || bar < DRUMS ? .04 : .022

        for(let index = 0; index < 16; index++){

            const at = (bar * 16 + index) * BEAT / 4
            const envelope = gain(0, pan(index % 2 ? .35 : -.35, gain(1, pump, gain(.7, echo))))
            const tone = filter('lowpass', 2400, 1.5, envelope)

            tone.frequency.setValueAtTime(2400, at)
            tone.frequency.exponentialRampToValueAtTime(600, at + .16)
            envelope.gain.setValueAtTime(0, at)
            envelope.gain.linearRampToValueAtTime(level * (index % 4 ? .7 : 1), at + .004)
            envelope.gain.exponentialRampToValueAtTime(.0004, at + .2)
            oscillator('square', hz(notes[PATTERN[index % 8]] + 12), 0, at, at + .22, tone)

        }

    })

    // ---------- melodia: um motivo de dois compassos que volta sempre, com finais diferentes ----------

    // [compasso, tempo, nota, duração]
    const VERSE = [
        [0, 0, 69, 1], [0, 1, 72, .5], [0, 1.5, 74, 2],
        [1, 0, 72, .5], [1, .5, 69, .5], [1, 1, 67, 1], [1, 2, 69, 1.5],
        [2, 0, 69, 1], [2, 1, 72, .5], [2, 1.5, 74, 2],
        [3, 0, 76, .5], [3, .5, 74, .5], [3, 1, 72, 1], [3, 2, 67, 1.5],
        [4, 0, 69, 1], [4, 1, 72, .5], [4, 1.5, 74, 2],
        [5, 0, 72, .5], [5, .5, 69, .5], [5, 1, 67, 1], [5, 2, 69, 1.5],
        [6, 0, 70, 1], [6, 1, 74, .5], [6, 1.5, 77, 2],
        [7, 0, 76, 1], [7, 1, 72, 1], [7, 2, 69, 1.5],
    ]
    const CHORUS = [
        [0, 0, 81, 2.5], [0, 2.5, 79, .5], [0, 3, 77, 1],
        [1, 0, 79, 1], [1, 1, 77, .5], [1, 1.5, 74, 2],
        [2, 0, 77, 2.5], [2, 2.5, 76, .5], [2, 3, 74, 1],
        [3, 0, 76, 1], [3, 1, 74, .5], [3, 1.5, 72, 2],
        [4, 0, 81, 2.5], [4, 2.5, 79, .5], [4, 3, 77, 1],
        [5, 0, 79, 1], [5, 1, 81, .5], [5, 1.5, 84, 2],
        [6, 0, 82, 1.5], [6, 1.5, 81, .5], [6, 2, 77, 2],
        [7, 0, 79, 1.5], [7, 1.5, 76, 2],
    ]
    const MELODY = [[8, VERSE], [16, CHORUS], [32, VERSE], [40, CHORUS]]
        .flatMap(([first, phrase]) => phrase.map(([bar, ...rest]) => [first + bar, ...rest]))
    const lead = gain(1, chorus, gain(.5, echo))

    layers.push((current) => MELODY.filter(([bar]) => bar === part(current)).forEach(([, beat, note, length]) => {

        const at = current * BAR + beat * BEAT
        const stop = at + length * BEAT * .95
        const envelope = gain(0, lead)
        const tone = filter('lowpass', 2300, .8, envelope)
        const vibrato = gain(0)

        // Vibrato leve, só nas notas seguradas
        oscillator('sine', 5, 0, at, stop + .3, vibrato)
        vibrato.gain.setValueAtTime(0, at + .4)
        vibrato.gain.linearRampToValueAtTime(8, at + .9)
        envelope.gain.setValueAtTime(0, at)
        envelope.gain.linearRampToValueAtTime(.075, at + .02)
        envelope.gain.exponentialRampToValueAtTime(.055, at + .25)
        envelope.gain.setValueAtTime(.055, Math.max(stop - .03, at + .26))
        envelope.gain.linearRampToValueAtTime(0, Math.max(stop, at + .27) + .22)

        ;[['sawtooth', -5, .5], ['sawtooth', 5, .5], ['square', 0, .3]].forEach(([type, detune, level]) => {
            vibrato.connect(oscillator(type, hz(note), detune, at, stop + .5, gain(level, tone)).detune)
        })

    }))

    // ---------- bateria de máquina, anos 80 ----------

    const noise = context.createBuffer(1, RATE, RATE)
    noise.getChannelData(0).forEach((_, index, data) => data[index] = random() * 2 - 1)

    const drums = gain(1.05, mix)
    const wash = gain(.7, reverb)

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

    /** Bumbo; o resto da música abaixa com ele e volta, a "respirada" do synthwave */
    const kick = (at, level = .5) => {
        skin(at, 140, 48, .32, level, drums)
        hit(at, { decay: .012, level: level * .3, type: 'lowpass', frequency: 3500 }, drums)
        pump.gain.setValueAtTime(.6, at)
        pump.gain.linearRampToValueAtTime(1, at + BEAT * .6)
    }

    /** Caixa com "gated reverb": a cauda fica cheia e é cortada de repente */
    const snare = (at, level = 1) => {
        skin(at, 230, 170, .18, .24 * level, drums)
        hit(at, { decay: .15, level: .15 * level, type: 'highpass', frequency: 1400 }, drums, wash)
        ;[-.7, .7].forEach(side => hit(at + .012, { hold: .24, decay: .05, level: .12 * level, type: 'bandpass', frequency: side < 0 ? 1000 : 1400 }, pan(side, drums)))
        ;[0, .012, .024].forEach(late => hit(at + late, { decay: .06, level: .08 * level, type: 'bandpass', frequency: 1700 }, drums))
    }

    const tom = (at, from, side) => {
        const output = gain(1, pan(side, drums), gain(.3, wash))
        skin(at, from * 1.6, from * .55, .45, .32, output)
        hit(at, { hold: .1, decay: .04, level: .04, type: 'bandpass', frequency: 900 }, output)
    }

    layers.push((bar) => {

        if(bar < DRUMS) return

        const at = (beat) => bar * BAR + beat * BEAT
        const place = part(bar)
        const fill = [7, 15, 23, 31, 39, 47, 55, 63].includes(place)

        // Prato abrindo cada parte
        if([8, 16, 28, 32, 40, 48, 60].includes(place)) hit(at(0), { hold: .02, decay: .95, level: .07, type: 'highpass', frequency: 5000 }, drums, wash)

        if(isBreak(bar)){
            // Pausa: só a virada que chama a volta
            if([27, 59].includes(place)) [[2, 220, -.6], [2.5, 220, -.3], [3, 165, 0], [3.25, 165, .2], [3.5, 120, .5], [3.75, 120, .6]].forEach(([beat, from, side]) => tom(at(beat), from, side))
            return
        }

        // Bumbo no 1 e no 3, caixa no 2 e no 4
        kick(at(0))
        kick(at(2))
        if(bar % 2 && !fill) kick(at(2.5), .38)
        snare(at(1))
        if(!fill) snare(at(3))

        for(let step = 0; step < 16; step++){
            const accent = step % 4 === 2 ? 1 : step % 2 ? .35 : .6
            hit(at(step / 4), { decay: .03, level: .034 * accent, type: 'highpass', frequency: 8500 }, pan(.25, drums))
        }

        if(fill) [[3, 220, -.5], [3.25, 220, -.2], [3.5, 165, .2], [3.75, 120, .5]].forEach(([beat, from, side]) => tom(at(beat), from, side))
        else hit(at(3.5), { decay: .2, level: .035, type: 'highpass', frequency: 7000 }, pan(.25, drums))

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
        reader.onload = () => resolve({
            wav: reader.result.split(',')[1],
            info: {
                bpm: 60 / BEAT,
                offset: 0,
                kickEvery: 2,
                loop: { start: LOOP[0] * BAR, end: LOOP[1] * BAR },
                quiet: [[0, DRUMS], ...BREAKS].map(range => range.map(bar => bar * BAR)),
            },
        })
        reader.readAsDataURL(new Blob([header, samples]))
    })

}

const work = mkdtempSync(join(tmpdir(), 'portfolio-ambient-'))
const browser = await chromium.launch()

try {

    const page = await browser.newPage()

    page.on('console', message => console.log(message.text()))
    const wav = join(work, 'ambient.wav')

    const song = await page.evaluate(compose)

    writeFileSync(wav, Buffer.from(song.wav, 'base64'))
    mkdirSync(dirname(OUTPUT), { recursive: true })
    writeFileSync(OUTPUT.replace('.mp3', '.json'), `${JSON.stringify(song.info, null, 4)}\n`)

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
