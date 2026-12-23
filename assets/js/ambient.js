/**
 * Som ambiente (botão da navbar). A faixa é gerada por scripts/ambient.mjs e só é baixada no
 * primeiro clique; nunca toca sozinha. Pausa com a aba escondida e volta com ela.
 *
 * Toca por Web Audio, e não por <audio loop>, que deixa um vão de silêncio a cada volta do MP3.
 */

import Config from './config.js'

const VOLUME = .2
const FADE = .9

/** Em segundos: a introdução toca uma vez, depois fica entre os compassos 12 e 68 (82 BPM) */
const BAR = 32268 * 4 / 44100
const LOOP = { start: BAR * 12, end: BAR * 68 }

const mount = (button) => {

    if(!button) return

    let context = null
    let output = null
    let playing = false
    let timer = null

    const render = () => {

        const label = playing ? 'Pausar som ambiente' : 'Tocar som ambiente'

        button.classList.toggle('is-playing', playing)
        button.setAttribute('aria-label', label)
        button.title = label

    }

    /** Sobe ou desce o volume aos poucos */
    const fade = (target) => {

        const now = context.currentTime

        output.gain.cancelScheduledValues(now)
        output.gain.setValueAtTime(output.gain.value, now)
        output.gain.linearRampToValueAtTime(target, now + FADE)

    }

    const load = async () => {

        // 32 kHz sobra pra essa faixa e ocupa bem menos memória que o padrão
        context = new AudioContext({ sampleRate: 32000 })
        output = context.createGain()
        output.gain.value = 0
        output.connect(context.destination)

        const response = await fetch(`${Config.urlBase}/assets/audio/ambient.mp3`)

        if(!response.ok) throw new Error(`Failed to load ambient.mp3 (${response.status})`)

        const source = context.createBufferSource()

        source.buffer = await context.decodeAudioData(await response.arrayBuffer())
        source.loop = true
        source.loopStart = LOOP.start
        source.loopEnd = LOOP.end
        source.connect(output)
        source.start()

        // Pausou enquanto baixava: fica pronta, parada no começo
        if(playing) fade(VOLUME)
        else context.suspend()

    }

    const play = async () => {

        playing = true
        clearTimeout(timer)
        render()

        try {

            if(context){
                await context.resume()
                if(playing) fade(VOLUME)
            } else {
                await load()
            }

        } catch (error) {

            // Sem áudio, o botão volta ao normal e o próximo clique tenta de novo
            console.warn('Não foi possível tocar o som ambiente:', error)
            context?.close()
            context = null
            playing = false
            render()

        }

    }

    const pause = () => {

        playing = false
        render()
        fade(0)
        timer = setTimeout(() => context?.suspend(), FADE * 1000)

    }

    button.addEventListener('click', () => playing ? pause() : play())

    document.addEventListener('visibilitychange', () => {

        if(!playing || !context) return

        if(document.hidden) context.suspend()
        else context.resume()

    })

    render()

}

export default {
    mount,
}
