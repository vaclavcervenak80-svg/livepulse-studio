package sk.livepulse.studio

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

private const val MSG_TTS_INIT_FAILED = "Systémové čítanie textu sa nepodarilo spustiť."
private const val MSG_TTS_LANGUAGE_MISSING = "Slovenský hlas nie je dostupný. Skontroluj hlasové dáta v Androide."
private const val MSG_TTS_READ_FAILED = "Text sa nepodarilo prečítať."
private const val MSG_TTS_ENQUEUE_FAILED = "Text sa nepodarilo zaradiť do hlasovej fronty."

/**
 * Wrapper around Android TextToSpeech with a bounded priority speech queue.
 */
class NativeSpeech(
    context: Context,
    private val onFinished: (String) -> Unit,
    private val onFailure: (String) -> Unit
) : TextToSpeech.OnInitListener {
    private val appContext = context.applicationContext ?: context
    private val queue = SpeechQueue(MAX_QUEUE_ITEMS)
    private var engine: TextToSpeech? = try {
        TextToSpeech(appContext, this)
    } catch (_: Exception) {
        null
    }
    @Volatile
    private var ready = false
    private var paused = false
    private var closed = false
    private var current: SpeechQueue.Item? = null
    private var currentUtteranceId = ""
    private var speed = 1f
    private var pitch = 1f
    private val utteranceCounter = AtomicLong(0L)

    /**
     * Initializes the Slovak TTS engine and starts speech processing.
     */
    override fun onInit(status: Int) {
        if (status != TextToSpeech.SUCCESS) {
            ready = false
            notifyFailure(MSG_TTS_INIT_FAILED)
            return
        }
        val tts = engine ?: return
        try {
            val languageResult = tts.setLanguage(Locale.forLanguageTag("sk-SK"))
            if (languageResult == TextToSpeech.LANG_MISSING_DATA ||
                languageResult == TextToSpeech.LANG_NOT_SUPPORTED
            ) {
                ready = false
                notifyFailure(MSG_TTS_LANGUAGE_MISSING)
                return
            }
            tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) = Unit

                override fun onError(utteranceId: String?) {
                    if (consumeCurrent(utteranceId) != null) notifyFailure(MSG_TTS_READ_FAILED)
                    speakNext()
                }

                override fun onDone(utteranceId: String?) {
                    val spoken = consumeCurrent(utteranceId)
                    if (spoken != null) {
                        try {
                            onFinished(spoken.text)
                        } catch (_: Exception) {
                            // UI callback must never crash the speech engine thread.
                        }
                    }
                    speakNext()
                }

                override fun onStop(utteranceId: String?, interrupted: Boolean) {
                    // Pause/stop already requeued or cleared the current utterance.
                }
            })
            synchronized(this) { ready = true }
            speakNext()
        } catch (_: Exception) {
            ready = false
            notifyFailure(MSG_TTS_INIT_FAILED)
        }
    }

    /**
     * Enqueues text for speech and returns true when accepted.
     */
    fun enqueue(text: String, priority: Boolean = false): Boolean {
        val accepted = synchronized(this) {
            if (closed) false else queue.offer(text, priority)
        }
        if (accepted) speakNext()
        return accepted
    }

    /**
     * Applies speech speed and pitch settings within safe bounds.
     */
    @Synchronized
    fun configure(settings: TtsSettings) {
        speed = settings.speed.coerceIn(0.5f, 2f)
        pitch = settings.pitch.coerceIn(0.5f, 2f)
    }

    /**
     * Pauses speech and returns the current utterance to the queue front.
     */
    @Synchronized
    fun pause() {
        if (!paused) {
            paused = true
            current?.let { queue.requeueFront(it) }
            current = null
            currentUtteranceId = ""
            runCatching { engine?.stop() }
        }
    }

    /**
     * Resumes speech processing after a pause.
     */
    fun resume() {
        synchronized(this) { paused = false }
        speakNext()
    }

    /**
     * Starts the next queued utterance when the engine is ready and not busy.
     */
    fun speakNext() {
        synchronized(this) {
            if (!canStartNext()) return
            val orb = engine ?: return
            val next = queue.poll() ?: return
            speakItem(orb, next)
        }
        if (shouldContinue()) speakNext()
    }

    /**
     * Stops current speech and clears the pending queue.
     */
    @Synchronized
    fun stop() {
        runCatching { engine?.stop() }
        queue.clear()
        current = null
        currentUtteranceId = ""
        paused = false
    }

    /**
     * Returns true while speech playback is paused.
     */
    @Synchronized
    fun isPaused(): Boolean = paused

    /**
     * Returns a Slovak TalkBack description of the current speech queue.
     */
    @Synchronized
    fun queueDescription(): String {
        val total = queue.size() + if (current == null) 0 else 1
        return "$total položiek vo fronte z $MAX_QUEUE_ITEMS${if (paused) " · pozastavená" else ""}"
    }

    /**
     * Shuts down the TTS engine and clears all queued speech.
     */
    fun close() {
        synchronized(this) {
            if (closed) return
            closed = true
            ready = false
            queue.clear()
            current = null
            currentUtteranceId = ""
            paused = false
            val orb = engine
            engine = null
            runCatching { orb?.stop() }
            runCatching { orb?.shutdown() }
        }
    }

    private fun canStartNext(): Boolean = isRunning() && current == null

    private fun isRunning(): Boolean = !closed && ready && !paused

    private fun shouldContinue(): Boolean = synchronized(this) {
        isRunning() && current == null && queue.size() > 0
    }

    private fun speakItem(orb: TextToSpeech, next: SpeechQueue.Item) {
        val utteranceId = "pulse-${utteranceCounter.incrementAndGet()}"
        current = next
        currentUtteranceId = utteranceId
        try {
            orb.setSpeechRate(speed)
            orb.setPitch(pitch)
            val result = orb.speak(next.text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
            if (result == TextToSpeech.ERROR) failCurrent(MSG_TTS_ENQUEUE_FAILED)
        } catch (_: Exception) {
            failCurrent(MSG_TTS_READ_FAILED)
        }
    }

    private fun failCurrent(message: String) {
        current = null
        currentUtteranceId = ""
        notifyFailure(message)
    }

    private fun consumeCurrent(utteranceId: String?): SpeechQueue.Item? = synchronized(this) {
        if (utteranceId == null || utteranceId == currentUtteranceId) {
            val previous = current
            current = null
            currentUtteranceId = ""
            previous
        } else {
            null
        }
    }

    private fun notifyFailure(message: String) {
        try {
            onFailure(message)
        } catch (_: Exception) {
            // Callback failures are ignored to keep the app stable.
        }
    }

    /**
     * Queue size constant used by the speech subsystem.
     */
    companion object {
        const val MAX_QUEUE_ITEMS = 30
    }
}

/**
 * Device-generated tone player for event and gift sound effects.
 */
class PulseSounds {
    private var tone: ToneGenerator? = null
    private var toneVolume = -1

    /**
     * Plays the configured tone for an event type.
     */
    @Synchronized
    fun play(type: EventType, volume: Int = 70) {
        val generator = ensureTone(volume) ?: return
        val sound = when (type) {
            EventType.FOLLOW -> ToneGenerator.TONE_PROP_ACK
            EventType.GIFT -> ToneGenerator.TONE_PROP_BEEP2
            EventType.SHARE -> ToneGenerator.TONE_PROP_PROMPT
            EventType.COMMENT -> ToneGenerator.TONE_PROP_BEEP
            EventType.LIKE -> ToneGenerator.TONE_PROP_NACK
        }
        runCatching { generator.startTone(sound, EVENT_TONE_MS) }
    }

    /**
     * Plays the approved tone for a gift sound identifier.
     */
    @Synchronized
    fun playGift(soundId: GiftSoundId, volume: Int = 70) {
        val generator = ensureTone(volume) ?: return
        val toneType = when (soundId) {
            GiftSoundId.MINCA -> ToneGenerator.TONE_DTMF_1
            GiftSoundId.PENIAZE -> ToneGenerator.TONE_DTMF_2
            GiftSoundId.FOLLOW -> ToneGenerator.TONE_DTMF_3
            GiftSoundId.RUZICKA -> ToneGenerator.TONE_DTMF_4
            GiftSoundId.RIEKA -> ToneGenerator.TONE_DTMF_5
            GiftSoundId.PISTOLA -> ToneGenerator.TONE_DTMF_6
            GiftSoundId.LABUT -> ToneGenerator.TONE_DTMF_7
            GiftSoundId.VLAK -> ToneGenerator.TONE_DTMF_8
            GiftSoundId.GALAXIA -> ToneGenerator.TONE_DTMF_9
            GiftSoundId.LEV2 -> ToneGenerator.TONE_DTMF_0
        }
        runCatching { generator.startTone(toneType, GIFT_TONE_MS) }
    }

    /**
     * Releases the underlying tone generator.
     */
    @Synchronized
    fun close() {
        runCatching { tone?.release() }
        tone = null
        toneVolume = -1
    }

    private fun ensureTone(volume: Int): ToneGenerator? {
        val safeVolume = volume.coerceIn(0, 100)
        if (tone == null || toneVolume != safeVolume) {
            runCatching { tone?.release() }
            tone = try {
                ToneGenerator(AudioManager.STREAM_MUSIC, safeVolume)
            } catch (_: Exception) {
                null
            }
            toneVolume = if (tone == null) -1 else safeVolume
        }
        return tone
    }

    /**
     * Tone duration constants for events and gifts.
     */
    companion object {
        private const val EVENT_TONE_MS = 180
        private const val GIFT_TONE_MS = 260
    }
}

/**
 * Sequential player for queued gift sounds with cooldown support.
 */
class GiftSoundPlayer(private val sounds: PulseSounds) {
    private val handler = Handler(Looper.getMainLooper())
    private var queue = GiftSoundQueue(capacity = MAX_QUEUE_ITEMS, cooldownMs = 500L)
    private var playing = false
    private var volume = 70
    private val playbackFinished = Runnable {
        synchronized(this) {
            playing = false
            drain()
        }
    }

    /**
     * Applies gift sound volume and cooldown settings.
     */
    @Synchronized
    fun configure(volume: Int, cooldownSeconds: Int) {
        this.volume = volume.coerceIn(0, 100)
        val cooldownMs = cooldownSeconds.coerceIn(0, 10) * 1000L
        queue = GiftSoundQueue(capacity = MAX_QUEUE_ITEMS, cooldownMs = cooldownMs)
    }

    /**
     * Enqueues a gift sound and starts playback when idle.
     */
    @Synchronized
    fun enqueue(soundId: GiftSoundId) {
        if (queue.enqueue(soundId)) drain()
    }

    /**
     * Clears all pending gift sounds and cancels scheduled callbacks.
     */
    @Synchronized
    fun clear() {
        queue.clear()
        handler.removeCallbacks(playbackFinished)
        handler.removeCallbacksAndMessages(null)
        playing = false
    }

    /**
     * Returns the number of pending gift sounds.
     */
    @Synchronized
    fun pendingCount(): Int = queue.size()

    private fun drain() {
        if (playing) return
        val sound = queue.dequeue() ?: return
        playing = true
        runCatching { sounds.playGift(sound, volume) }
        handler.removeCallbacks(playbackFinished)
        handler.postDelayed(playbackFinished, GIFT_SOUND_DURATION_MS)
    }

    /**
     * Gift sound queue constants.
     */
    companion object {
        const val MAX_QUEUE_ITEMS = 24
        private const val GIFT_SOUND_DURATION_MS = 280L
    }
}
