package sk.livepulse.studio

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.util.concurrent.CopyOnWriteArraySet

interface StudioListener {
    fun onStudioDataChanged() = Unit
    fun onLiveStatusChanged(state: LiveConnectionState, status: String) = Unit
    fun onAnnouncement(message: String) = Unit
    fun onSpeechHistoryChanged() = Unit
}

class StudioSession private constructor(context: Context) {
    private val appContext = context.applicationContext ?: context
    private val mainHandler = Handler(Looper.getMainLooper())
    private val store = PreferenceStore(appContext)
    var data: StudioData = store.load()
        private set
    private val listeners = CopyOnWriteArraySet<StudioListener>()
    private val giftDeduplicator = GiftMessageDeduplicator()
    var lastQueuedTts: String? = null
        private set

    val speech = NativeSpeech(appContext, ::handleSpeechFinished, ::handleSpeechFailure)
    val sounds = PulseSounds()
    val giftSounds = GiftSoundPlayer(sounds)
    val liveConnection = LiveConnection(appContext, ::handleLiveEvent, ::handleLiveState)

    init {
        speech.configure(data.settings)
        giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
    }

    fun registerListener(listener: StudioListener) {
        listeners.add(listener)
    }

    fun unregisterListener(listener: StudioListener) {
        listeners.remove(listener)
    }

    fun isConnectionActive(): Boolean = liveConnection.isActive()

    fun persist(): Boolean = store.save(data)

    fun startLive(rawUsername: String) {
        onMain {
            val parsed = TikTokUsernameParser.parse(rawUsername)
            if (parsed == null) {
                data.liveEnabled = false
                data.liveState = LiveConnectionState.ERROR
                data.liveStatusMessage = LiveStatusFormatter.invalidUsername()
                persist()
                notifyStatus(LiveConnectionState.ERROR, LiveStatusFormatter.invalidUsername())
                announce(LiveStatusFormatter.invalidUsername())
                return@onMain
            }
            data.liveUsername = parsed
            data.liveEnabled = true
            persist()
            val started = LiveReadingService.startReading(appContext, parsed)
            if (!started) connectInternal(parsed)
        }
    }

    fun connectInternal(rawUsername: String) {
        onMain {
            val parsed = TikTokUsernameParser.parse(rawUsername)
            if (parsed == null) {
                data.liveEnabled = false
                data.liveState = LiveConnectionState.ERROR
                data.liveStatusMessage = LiveStatusFormatter.invalidUsername()
                persist()
                notifyStatus(LiveConnectionState.ERROR, LiveStatusFormatter.invalidUsername())
                return@onMain
            }
            data.liveUsername = parsed
            data.liveEnabled = true
            persist()
            liveConnection.connect(parsed)
        }
    }

    fun disconnectLive(markDisabled: Boolean = true) {
        onMain {
            if (markDisabled) {
                data.liveEnabled = false
                persist()
            }
            liveConnection.stop()
            if (!liveConnection.isActive()) {
                speech.stop()
            }
        }
    }

    fun resetAll() {
        onMain {
            data.liveEnabled = false
            liveConnection.stop()
            speech.stop()
            giftSounds.clear()
            lastQueuedTts = null
            store.reset()
            data = StudioData()
            speech.configure(data.settings)
            giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
            persist()
            LiveReadingService.stopReading(appContext)
            notifyDataChanged()
            notifyStatus(LiveConnectionState.OFFLINE, LiveStatusFormatter.offline())
            announce("Dáta boli resetované a LIVE bolo zastavené")
        }
    }

    fun speakEvent(event: PulseEvent) {
        onMain {
            val text = if (data.ttsEnabled) {
                TtsPolicy.prepare(eventForSpeech(event), data.settings, lastQueuedTts ?: data.history.firstOrNull())
            } else {
                null
            }
            if (text == null) {
                announce("Táto udalosť neprešla filtrami hlasu")
                return@onMain
            }
            speech.enqueue(text, priority = event.type == EventType.GIFT)
            if (event.type == EventType.COMMENT) lastQueuedTts = text
            val index = data.events.indexOfFirst { it.id == event.id }
            if (index >= 0) data.events[index] = event.copy(read = true)
            persist()
            notifyDataChanged()
            announce("Udalosť pridaná do fronty hlasu")
        }
    }

    fun stopSpeech() {
        onMain {
            speech.stop()
            lastQueuedTts = null
        }
    }

    fun repeatLastSpoken() {
        onMain {
            val last = data.history.firstOrNull()
            if (last.isNullOrBlank()) {
                announce("Zatiaľ nie je čo zopakovať")
            } else {
                speech.enqueue(last, priority = true)
                announce("Opakujem poslednú vetu")
            }
        }
    }

    fun updateSettingsAndPersist() {
        speech.configure(data.settings)
        persist()
    }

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
        onMain {
            data.events.add(0, event)
            while (data.events.size > StudioDataCodec.MAX_EVENTS) {
                data.events.removeAt(data.events.lastIndex)
            }
            if (event.type == EventType.GIFT && giftDeduplicator.accept(event)) {
                val giftSound = GiftSoundPolicy.resolve(data.giftSounds, event.giftId, event.giftName)
                if (giftSound != null) {
                    giftSounds.enqueue(giftSound)
                } else if (data.giftFallbackEnabled) {
                    giftSounds.enqueue(GiftSoundId.MINCA)
                }
            }
            val points = Scoring.points(event)
            if (points > 0) {
                data.scores[event.user] = (data.scores[event.user] ?: 0) + points
            }
            val completed = mutableListOf<String>()
            for (index in data.goals.indices) {
                val previous = data.goals[index]
                val next = GoalProgress.apply(previous, event)
                data.goals[index] = next
                if (!previous.completed && next.completed) completed.add(next.name)
            }
            val matchingRules = data.rules.filter { it.matches(event) }
            val ruleControlsTts = data.rules.any {
                it.enabled && it.type == event.type && it.action == RuleAction.TTS
            }
            val matchingTtsRule = matchingRules.any { it.action == RuleAction.TTS }
            val spoken = if (data.ttsEnabled && (!ruleControlsTts || matchingTtsRule)) {
                TtsPolicy.prepare(
                    eventForSpeech(event),
                    data.settings,
                    lastQueuedTts ?: data.history.firstOrNull()
                )
            } else {
                null
            }
            if (spoken != null) {
                speech.enqueue(spoken, priority = event.type == EventType.GIFT)
                if (event.type == EventType.COMMENT) lastQueuedTts = spoken
                if (data.events.isNotEmpty()) data.events[0] = event.copy(read = true)
            }
            matchingRules.forEach { rule ->
                when (rule.action) {
                    RuleAction.TTS -> Unit
                    RuleAction.SOUND -> if (data.soundsEnabled) sounds.play(event.type, data.soundVolume)
                    RuleAction.POINTS -> data.scores[event.user] = (data.scores[event.user] ?: 0) + 1
                    RuleAction.NOTICE -> announce("Pravidlo ${rule.name}: ${event.type.label} od ${event.user}")
                }
            }
            if (event.type != EventType.GIFT &&
                data.soundsEnabled &&
                data.soundMask and (1 shl event.type.ordinal) != 0
            ) {
                sounds.play(event.type, data.soundVolume)
            }
            completed.forEach { name ->
                announce("Cieľ splnený: $name")
                if (data.ttsEnabled) {
                    TtsPolicy.cleanForSpeech("Cieľ splnený: $name")?.let { speech.enqueue(it, priority = true) }
                }
                if (data.soundsEnabled) sounds.play(EventType.GIFT, data.soundVolume)
            }
            persist()
            notifyDataChanged()
        }
    }

    private fun handleLiveState(state: LiveConnectionState, message: String?) {
        onMain {
            val formatted = LiveStatusFormatter.format(state, data.liveUsername, message)
            data.liveState = state
            data.liveStatusMessage = formatted
            if (state == LiveConnectionState.OFFLINE && formatted == LiveStatusFormatter.NOT_LIVE) {
                data.liveEnabled = false
            }
            persist()
            notifyStatus(state, formatted)
        }
    }

    private fun eventForSpeech(event: PulseEvent): PulseEvent {
        return if (data.readMode == StudioDataCodec.READ_MODE_BRIEF && event.type == EventType.COMMENT) {
            event.copy(text = event.text.take(120))
        } else {
            event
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
                notifyHistoryChanged()
            }
        }
    }

    private fun handleSpeechFailure(message: String) {
        mainHandler.post {
            announce(message)
        }
    }

    private fun notifyDataChanged() {
        for (listener in listeners) {
            runCatching { listener.onStudioDataChanged() }
        }
    }

    private fun notifyStatus(state: LiveConnectionState, status: String) {
        for (listener in listeners) {
            runCatching { listener.onLiveStatusChanged(state, status) }
        }
    }

    private fun notifyHistoryChanged() {
        for (listener in listeners) {
            runCatching { listener.onSpeechHistoryChanged() }
        }
    }

    private fun announce(message: String) {
        for (listener in listeners) {
            runCatching { listener.onAnnouncement(message) }
        }
    }

    private fun onMain(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            runCatching { block() }
        } else {
            mainHandler.post {
                runCatching { block() }
            }
        }
    }

    companion object {
        private val COMPANION_LOCK = Any()
        @Volatile
        private var instance: StudioSession? = null

        fun get(context: Context): StudioSession {
            val appContext = context.applicationContext ?: context
            return instance ?: synchronized(COMPANION_LOCK) {
                instance ?: StudioSession(appContext).also { instance = it }
            }
        }
    }
}
