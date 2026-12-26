package sk.livepulse.studio

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

class NativeSpeech(
    context: Context,
    private val onFinished: (String) -> Unit,
    private val onFailure: (String) -> Unit
) : TextToSpeech.OnInitListener {
    private val tts = TextToSpeech(context, this)
    private val queue = ArrayDeque<String>()
    private var ready = false
    private var paused = false
    private var current: String? = null
    private var speed = 1f
    private var pitch = 1f

    override fun onInit(status: Int) {
        if (status != TextToSpeech.SUCCESS) {
            onFailure("Systémové čítanie textu sa nepodarilo spustiť.")
            return
        }
        val languageResult = tts.setLanguage(Locale.forLanguageTag("sk-SK"))
        if (languageResult == TextToSpeech.LANG_MISSING_DATA ||
            languageResult == TextToSpeech.LANG_NOT_SUPPORTED) {
            onFailure("Slovenský hlas nie je dostupný. Skontroluj hlasové dáta v Androide.")
            return
        }
        ready = true
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) = Unit
            override fun onError(utteranceId: String?) {
                val failed = synchronized(this@NativeSpeech) { current.also { current = null } }
                if (failed != null) onFailure("Text sa nepodarilo prečítať.")
                speakNext()
            }
            override fun onDone(utteranceId: String?) {
                val spoken = synchronized(this@NativeSpeech) { current.also { current = null } }
                if (spoken != null) onFinished(spoken)
                speakNext()
            }
        })
        speakNext()
    }

    @Synchronized fun enqueue(text: String) {
        queue.addLast(text)
        speakNext()
    }

    @Synchronized fun configure(settings: TtsSettings) {
        speed = settings.speed
        pitch = settings.pitch
    }

    @Synchronized fun pause() {
        if (!paused) {
            paused = true
            current?.let(queue::addFirst)
            current = null
            tts.stop()
        }
    }

    @Synchronized fun resume() {
        paused = false
        speakNext()
    }

    @Synchronized fun stop() {
        tts.stop()
        queue.clear()
        current = null
        paused = false
    }

    @Synchronized fun isPaused() = paused
    @Synchronized fun queueDescription() =
        "${queue.size + if (current == null) 0 else 1} položiek vo fronte${if (paused) " · pozastavená" else ""}"

    @Synchronized private fun speakNext() {
        if (!ready || paused || current != null || queue.isEmpty()) return
        val text = queue.removeFirst()
        current = text
        tts.setSpeechRate(speed)
        tts.setPitch(pitch)
        val result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pulse-${System.nanoTime()}")
        if (result == TextToSpeech.ERROR) {
            current = null
            onFailure("Text sa nepodarilo zaradiť do hlasovej fronty.")
            speakNext()
        }
    }

    fun close() {
        stop()
        tts.shutdown()
    }
}

class PulseSounds {
    private var tone: ToneGenerator? = null
    private var toneVolume = -1

    fun play(type: EventType, volume: Int = 70) {
        val safeVolume = volume.coerceIn(0, 100)
        if (tone == null || toneVolume != safeVolume) {
            tone?.release()
            tone = ToneGenerator(AudioManager.STREAM_MUSIC, safeVolume)
            toneVolume = safeVolume
        }
        val sound = when (type) {
            EventType.FOLLOW -> ToneGenerator.TONE_PROP_ACK
            EventType.GIFT -> ToneGenerator.TONE_PROP_BEEP2
            EventType.SHARE -> ToneGenerator.TONE_PROP_PROMPT
            EventType.COMMENT -> ToneGenerator.TONE_PROP_BEEP
            EventType.LIKE -> ToneGenerator.TONE_PROP_NACK
        }
        tone?.startTone(sound, 180)
    }

    fun playGift(soundId: GiftSoundId, volume: Int = 70) {
        val safeVolume = volume.coerceIn(0, 100)
        if (tone == null || toneVolume != safeVolume) {
            tone?.release()
            tone = ToneGenerator(AudioManager.STREAM_MUSIC, safeVolume)
            toneVolume = safeVolume
        }
        val toneType = when (soundId) {
            GiftSoundId.ROSE -> ToneGenerator.TONE_DTMF_1
            GiftSoundId.CHIME -> ToneGenerator.TONE_DTMF_2
            GiftSoundId.HEART -> ToneGenerator.TONE_DTMF_3
            GiftSoundId.SPARK -> ToneGenerator.TONE_DTMF_4
            GiftSoundId.BELL -> ToneGenerator.TONE_DTMF_5
            GiftSoundId.ARCADE -> ToneGenerator.TONE_DTMF_6
            GiftSoundId.FANFARE -> ToneGenerator.TONE_DTMF_7
            GiftSoundId.ORBIT -> ToneGenerator.TONE_DTMF_8
            GiftSoundId.STAR -> ToneGenerator.TONE_DTMF_9
            GiftSoundId.CASCADE -> ToneGenerator.TONE_DTMF_A
            GiftSoundId.GLASS -> ToneGenerator.TONE_DTMF_B
            GiftSoundId.TRIUMPH -> ToneGenerator.TONE_DTMF_C
        }
        tone?.startTone(toneType, 260)
    }
    fun close() {
        tone?.release()
        tone = null
    }
}

class GiftSoundPlayer(private val sounds: PulseSounds) {
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private val queue = ArrayDeque<GiftSoundId>()
    private var playing = false
    private var volume = 70
    private var cooldownMs = 500L
    private var lastPlayed = mutableMapOf<GiftSoundId, Long>()

    fun configure(volume: Int, cooldownSeconds: Int) {
        this.volume = volume.coerceIn(0, 100)
        this.cooldownMs = cooldownSeconds.coerceIn(0, 10) * 1000L
    }

    @Synchronized
    fun enqueue(soundId: GiftSoundId) {
        val now = System.currentTimeMillis()
        val previous = lastPlayed[soundId]
        if (previous != null && now - previous < cooldownMs) return
        if (queue.size >= 24) queue.removeFirst()
        queue.addLast(soundId)
        drain()
    }

    @Synchronized
    fun clear() {
        queue.clear()
        handler.removeCallbacksAndMessages(null)
        playing = false
    }

    private fun drain() {
        if (playing || queue.isEmpty()) return
        playing = true
        val sound = queue.removeFirst()
        lastPlayed[sound] = System.currentTimeMillis()
        sounds.playGift(sound, volume)
        handler.postDelayed({
            synchronized(this) {
                playing = false
                drain()
            }
        }, 280)
    }
}
