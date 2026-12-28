package sk.livepulse.studio

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.util.concurrent.CopyOnWriteArraySet

/**
 * Listener notified about studio data, LIVE status, announcements and speech history changes.
 */
interface StudioListener {
    /** Called when stored studio data changes. */
    fun onStudioDataChanged() = Unit

    /** Called when the LIVE connection state or Slovak status text changes. */
    fun onLiveStatusChanged(state: LiveConnectionState, status: String) = Unit

    /** Called when a Slovak TalkBack announcement should be shown or spoken by the UI. */
    fun onAnnouncement(message: String) = Unit

    /** Called when the spoken history changes. */
    fun onSpeechHistoryChanged() = Unit
}

/**
 * Thread-safe registry that dispatches session changes to listeners safely.
 */
internal class StudioListenerRegistry {
    private val listeners = CopyOnWriteArraySet<StudioListener>()

    /** Adds a listener to the registry. */
    fun register(listener: StudioListener) {
        listeners.add(listener)
    }

    /** Removes a listener from the registry. */
    fun unregister(listener: StudioListener) {
        listeners.remove(listener)
    }

    /** Notifies listeners that studio data changed. */
    fun notifyDataChanged() {
        dispatch { it.onStudioDataChanged() }
    }

    /** Notifies listeners that LIVE state or status text changed. */
    fun notifyStatus(state: LiveConnectionState, status: String) {
        dispatch { it.onLiveStatusChanged(state, status) }
    }

    /** Notifies listeners that spoken history changed. */
    fun notifyHistoryChanged() {
        dispatch { it.onSpeechHistoryChanged() }
    }

    /** Sends a TalkBack announcement to all listeners. */
    fun announce(message: String) {
        dispatch { it.onAnnouncement(message) }
    }

    private fun dispatch(action: (StudioListener) -> Unit) {
        for (listener in listeners) {
            runCatching { action(listener) }
        }
    }
}

/** Runs a block on the main thread, catching callback failures. */
internal fun runOnMain(handler: Handler, block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
        runCatching { block() }
    } else {
        handler.post {
            runCatching { block() }
        }
    }
}

/** Applies brief-mode truncation for comments before speech preparation. */
internal fun speechEventForMode(readMode: String, event: PulseEvent): PulseEvent =
    if (readMode == StudioDataCodec.READ_MODE_BRIEF && event.type == EventType.COMMENT) {
        event.copy(text = event.text.take(120))
    } else {
        event
    }

private class SessionEventProcessor(private val session: StudioSession) {
    fun process(event: PulseEvent) {
        recordEvent(event)
        handleGiftSound(event)
        addEventScore(event)
        val completed = updateGoals(event)
        val matchingRules = session.data.rules.filter { it.matches(event) }
        processSpeech(event, matchingRules)
        applyRules(event, matchingRules)
        playConfiguredSound(event)
        announceCompletedGoals(completed)
        session.persist()
        session.listeners.notifyDataChanged()
    }

    private fun recordEvent(event: PulseEvent) {
        val events = session.data.events
        events.add(0, event)
        while (events.size > StudioDataCodec.MAX_EVENTS) {
            events.removeAt(events.lastIndex)
        }
    }

    private fun addEventScore(event: PulseEvent) {
        val points = Scoring.points(event)
        if (points > 0) {
            val scores = session.data.scores
            scores[event.user] = (scores[event.user] ?: 0) + points
        }
    }

    private fun handleGiftSound(event: PulseEvent) {
        if (event.type != EventType.GIFT || !session.giftDeduplicator.accept(event)) return
        val resolved = GiftSoundPolicy.resolve(session.data.giftSounds, event.giftId, event.giftName)
        val fallback = if (session.data.giftFallbackEnabled) GiftSoundId.MINCA else null
        val selected = resolved ?: fallback
        if (selected != null) session.giftSounds.enqueue(selected)
    }

    private fun updateGoals(event: PulseEvent): MutableList<String> {
        val completed = mutableListOf<String>()
        val goals = session.data.goals
        for (index in goals.indices) {
            val previous = goals[index]
            val next = GoalProgress.apply(previous, event)
            goals[index] = next
            if (!previous.completed && next.completed) completed.add(next.name)
        }
        return completed
    }

    private fun processSpeech(event: PulseEvent, matchingRules: List<StudioRule>) {
        if (!session.data.ttsEnabled || !isSpeechAllowed(event, matchingRules)) return
        val spoken = TtsPolicy.prepare(
            speechEventForMode(session.data.readMode, event),
            session.data.settings,
            session.lastQueuedTts ?: session.data.history.firstOrNull()
        )
        if (spoken == null) return
        session.speech.enqueue(spoken, priority = event.type == EventType.GIFT)
        if (event.type == EventType.COMMENT) session.lastQueuedTts = spoken
        if (session.data.events.isNotEmpty()) session.data.events[0] = event.copy(read = true)
    }

    private fun isSpeechAllowed(event: PulseEvent, matchingRules: List<StudioRule>): Boolean {
        val ruleControlsTts = session.data.rules.any {
            it.enabled && it.type == event.type && it.action == RuleAction.TTS
        }
        return !ruleControlsTts || matchingRules.any { it.action == RuleAction.TTS }
    }

    private fun applyRules(event: PulseEvent, matchingRules: List<StudioRule>) {
        for (rule in matchingRules) {
            when (rule.action) {
                RuleAction.TTS -> Unit
                RuleAction.SOUND -> if (session.data.soundsEnabled) {
                    session.sounds.play(event.type, session.data.soundVolume)
                }
                RuleAction.POINTS -> {
                    val scores = session.data.scores
                    scores[event.user] = (scores[event.user] ?: 0) + 1
                }
                RuleAction.NOTICE -> session.listeners.announce(
                    "Pravidlo ${rule.name}: ${event.type.label} od ${event.user}"
                )
            }
        }
    }

    private fun playConfiguredSound(event: PulseEvent) {
        if (event.type == EventType.GIFT) return
        val data = session.data
        if (!data.soundsEnabled) return
        if (data.soundMask and (1 shl event.type.ordinal) == 0) return
        session.sounds.play(event.type, data.soundVolume)
    }

    private fun announceCompletedGoals(completed: List<String>) {
        for (name in completed) {
            val message = "Cieľ splnený: $name"
            session.listeners.announce(message)
            if (session.data.ttsEnabled) {
                TtsPolicy.cleanForSpeech(message)?.let { session.speech.enqueue(it, priority = true) }
            }
            if (session.data.soundsEnabled) session.sounds.play(EventType.GIFT, session.data.soundVolume)
        }
    }
}

/**
 * Singleton application session coordinating persistence, speech, sounds and LIVE reading.
 */
class StudioSession private constructor(context: Context) {
    internal val appContext = context.applicationContext ?: context
    internal val mainHandler = Handler(Looper.getMainLooper())
    internal val store = PreferenceStore(appContext)

    /** Current studio data loaded from persistence. */
    var data: StudioData = store.load()
        internal set

    internal val listeners = StudioListenerRegistry()
    internal val giftDeduplicator = GiftMessageDeduplicator()

    /** Last comment queued for speech, used for duplicate suppression. */
    var lastQueuedTts: String? = null
        internal set

    /** Native Slovak speech engine. */
    val speech = NativeSpeech(appContext, ::handleSpeechFinished, ::handleSpeechFailure)

    /** Device-generated event tone player. */
    val sounds = PulseSounds()

    /** Sequenced approved gift sound player. */
    val giftSounds = GiftSoundPlayer(sounds)

    /** Direct TikTok LIVE WebSocket connection. */
    val liveConnection = LiveConnection(appContext, ::handleLiveEvent, ::handleLiveState)

    init {
        speech.configure(data.settings)
        giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
    }

    /** Registers a UI or service listener for session changes. */
    fun registerListener(listener: StudioListener) {
        listeners.register(listener)
    }

    /** Unregisters a previously registered session listener. */
    fun unregisterListener(listener: StudioListener) {
        listeners.unregister(listener)
    }

    /** Returns true while the LIVE connection is active or reconnecting. */
    fun isConnectionActive(): Boolean = liveConnection.isActive()

    /** Persists current studio data and returns true on success. */
    fun persist(): Boolean = store.save(data)

    /** Releases resources when the UI and background service are both idle. */
    fun releaseIfIdle() {
        if (data.liveEnabled || liveConnection.isActive()) return
        speech.close()
        giftSounds.clear()
        sounds.close()
        liveConnection.close()
        synchronized(COMPANION_LOCK) {
            if (instance === this) instance = null
        }
    }

    private fun handleLiveEvent(event: PulseEvent) {
        runOnMain(mainHandler) {
            SessionEventProcessor(this).process(event)
        }
    }

    private fun handleLiveState(state: LiveConnectionState, message: String?) {
        runOnMain(mainHandler) {
            val formatted = LiveStatusFormatter.format(state, data.liveUsername, message)
            data.liveState = state
            data.liveStatusMessage = formatted
            if (state == LiveConnectionState.OFFLINE && formatted == LiveStatusFormatter.NOT_LIVE) {
                data.liveEnabled = false
            }
            persist()
            listeners.notifyStatus(state, formatted)
        }
    }

    private fun handleSpeechFinished(spoken: String) {
        mainHandler.post {
            runCatching {
                data.history.add(0, spoken.take(StudioDataCodec.MAX_TEXT))
                while (data.history.size > StudioDataCodec.MAX_HISTORY) {
                    data.history.removeAt(data.history.lastIndex)
                }
                persist()
                listeners.notifyHistoryChanged()
            }
        }
    }

    private fun handleSpeechFailure(message: String) {
        mainHandler.post {
            listeners.announce(message)
        }
    }

    /**
     * Companion singleton access for [StudioSession].
     */
    companion object {
        private val COMPANION_LOCK = Any()

        @Volatile
        private var instance: StudioSession? = null

        /** Returns the shared session instance, creating it on first access. */
        fun get(context: Context): StudioSession {
            val appContext = context.applicationContext ?: context
            return instance ?: synchronized(COMPANION_LOCK) {
                instance ?: StudioSession(appContext).also { instance = it }
            }
        }
    }
}
