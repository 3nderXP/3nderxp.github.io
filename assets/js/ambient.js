/**
 * Som ambiente (botão da navbar). A faixa é gerada por scripts/ambient.mjs e só é baixada no
 * primeiro clique; nunca toca sozinha. Pausa com a aba escondida e volta com ela.
 *
 * Toca por Web Audio, e não por <audio loop>, que deixa um vão de silêncio a cada volta do MP3.
 */

import Config from './config.js'
import Beat from './beat.js'

const VOLUME = .2
const FADE = .9

const mount = (button) => {

    if(!button) return

    let context = null
    let output = null
    let playing = false
    let timer = null
    let track = null

    const bars = [...button.querySelectorAll('.bars i')]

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

        // Andamento e loop da faixa ficam no ambient.json; sem ele, toca do mesmo jeito
        const [response, info] = await Promise.all([
            fetch(`${Config.urlBase}/assets/audio/ambient.mp3`),
            fetch(`${Config.urlBase}/assets/audio/ambient.json`).then(data => data.ok ? data.json() : {}).catch(() => ({})),
        ])

        if(!response.ok) throw new Error(`Failed to load ambient.mp3 (${response.status})`)

        const source = context.createBufferSource()

        source.buffer = await context.decodeAudioData(await response.arrayBuffer())
        source.loop = true
        // A introdução toca uma vez; depois fica no trecho que se repete
        if(info.loop){
            source.loopStart = info.loop.start
            source.loopEnd = info.loop.end
        }

        source.connect(output)
        source.start()
        track = Beat.listen(context, source, context.currentTime, info)

        // Pausou enquanto baixava: fica pronta, parada no começo
        if(!playing) return context.suspend()

        fade(VOLUME)
        Beat.start(track, bars)

    }

    const play = async () => {

        playing = true
        clearTimeout(timer)
        render()

        try {

            if(context){

                await context.resume()

                // Ainda baixando: quem termina de carregar é que começa
                if(playing && track){
                    fade(VOLUME)
                    Beat.start(track, bars)
                }

            } else {
                await load()
            }

        } catch (error) {

            // Sem áudio, o botão volta ao normal e o próximo clique tenta de novo
            console.warn('Não foi possível tocar o som ambiente:', error)
            context?.close()
            context = null
            track = null
            playing = false
            render()

        }

    }

    const pause = () => {

        playing = false
        render()
        Beat.stop()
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
