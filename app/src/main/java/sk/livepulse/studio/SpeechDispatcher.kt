package sk.livepulse.studio

/** Applies brief-mode truncation for comments before speech preparation. */
internal fun speechEventForMode(readMode: String, event: PulseEvent): PulseEvent =
    if (readMode == StudioDataCodec.READ_MODE_BRIEF && event.type == EventType.COMMENT) {
        event.copy(text = event.text.take(120))
    } else {
        event
    }

/** Result of a comment/event accepted by the speech pipeline. */
internal data class DeliveredSpeech(
    val text: String,
    val rememberAsLastComment: Boolean
)

/**
 * Decides whether an event should be spoken, applies the speech filters and forwards the cleaned
 * text to the supplied queue/engine callback.
 *
 * The callback returns false when the speech queue rejects the item, in which case the event is not
 * marked as read and is not remembered for duplicate suppression.
 */
internal class SpeechDispatcher(private val enqueue: (String, Boolean) -> Boolean) {
    /** Returns the delivered speech item, or null when filtered or rejected by the queue. */
    fun deliver(
        event: PulseEvent,
        data: StudioData,
        matchingRules: List<StudioRule>,
        lastQueuedTts: String?
    ): DeliveredSpeech? {
        if (!data.ttsEnabled || !isSpeechAllowed(event, data.rules, matchingRules)) return null
        val spoken = TtsPolicy.prepare(
            speechEventForMode(data.readMode, event),
            data.settings,
            lastQueuedTts ?: data.history.firstOrNull()
        ) ?: return null
        val priority = event.type == EventType.GIFT
        if (!enqueue(spoken, priority)) return null
        return DeliveredSpeech(spoken, event.type == EventType.COMMENT)
    }

    private fun isSpeechAllowed(
        event: PulseEvent,
        rules: List<StudioRule>,
        matchingRules: List<StudioRule>
    ): Boolean {
        val ruleControlsTts = rules.any {
            it.enabled && it.type == event.type && it.action == RuleAction.TTS
        }
        return !ruleControlsTts || matchingRules.any { it.action == RuleAction.TTS }
    }
}
