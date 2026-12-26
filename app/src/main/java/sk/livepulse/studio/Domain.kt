package sk.livepulse.studio

import java.util.Locale

enum class EventType(val label: String) {
    COMMENT("Komentár"), FOLLOW("Sledovanie"), SHARE("Zdieľanie"),
    LIKE("Páči sa mi"), GIFT("Darček")
}

data class PulseEvent(
    val id: Long,
    val type: EventType,
    val user: String,
    val text: String = "",
    val amount: Int = 0,
    val time: Long = System.currentTimeMillis(),
    val read: Boolean = false
)

interface EventSource {
    fun start(emit: (PulseEvent) -> Unit)
    fun stop()
}

data class TtsSettings(
    val comments: Boolean = true,
    val follows: Boolean = true,
    val shares: Boolean = true,
    val bigGifts: Boolean = true,
    val giftThreshold: Int = 100,
    val speed: Float = 1f,
    val pitch: Float = 1f
)

object TtsPolicy {
    private val emojiAndPresentation = Regex(
        "[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]|[\\uFE00-\\uFE0F]|[\\u200D\\u20E3]"
    )

    fun prepare(event: PulseEvent, settings: TtsSettings, previous: String? = null): String? {
        if (event.type == EventType.LIKE) return null
        if (event.type == EventType.GIFT && (!settings.bigGifts || event.amount < settings.giftThreshold)) return null
        if (event.type == EventType.COMMENT && !settings.comments) return null
        if (event.type == EventType.FOLLOW && !settings.follows) return null
        if (event.type == EventType.SHARE && !settings.shares) return null
        val raw = when (event.type) {
            EventType.COMMENT -> "${event.user}: ${event.text}"
            EventType.FOLLOW -> "${event.user} začal sledovať"
            EventType.SHARE -> "${event.user} zdieľal prenos"
            EventType.GIFT -> "${event.user} poslal darček za ${event.amount} bodov"
            EventType.LIKE -> return null
        }
        val cleaned = cleanForSpeech(raw) ?: return null
        val commentText = if (event.type == EventType.COMMENT) cleaned.substringAfter(": ", cleaned) else cleaned
        val normalizedBody = normalize(commentText)
        val previousBody = previous?.let {
            normalize(if (event.type == EventType.COMMENT) it.substringAfter(": ", it) else it)
        }
        if (previousBody != null && previousBody == normalizedBody) return null
        if (isSpam(normalizedBody)) return null
        return cleaned
    }

    fun cleanForSpeech(raw: String): String? {
        val withoutParentheses = buildString {
            var depth = 0
            raw.forEach { char ->
                when {
                    char == '(' -> depth++
                    char == ')' && depth > 0 -> depth--
                    depth == 0 -> append(char)
                }
            }
        }
        val cleaned = withoutParentheses
            .replace(emojiAndPresentation, " ")
            .replace(Regex("[\\p{So}\\p{Sk}]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .trim(',', ':', ';', '-', '—')
        if (cleaned.isBlank()) return null
        val normalized = normalize(cleaned)
        if (normalized.length < 2) return null
        if (isSpam(normalized)) return null
        return cleaned
    }

    private fun isSpam(normalized: String): Boolean {
        val words = normalized.split(' ').filter(String::isNotBlank)
        if (words.size >= 4 && words.distinct().size == 1) return true
        return words.size >= 5 && words.groupingBy { it }.eachCount().values.maxOrNull()!! >= words.size - 1
    }

    private fun normalize(text: String) = text.lowercase(Locale.ROOT)
        .replace(Regex("[^\\p{L}\\p{N} ]"), "")
        .replace(Regex("\\s+"), " ")
        .trim()
}

object Scoring {
    fun points(event: PulseEvent): Int = when (event.type) {
        EventType.COMMENT -> 2
        EventType.FOLLOW -> 10
        EventType.SHARE -> 5
        EventType.GIFT -> event.amount.coerceAtLeast(0)
        EventType.LIKE -> 0
    }
}

enum class GoalType(val label: String) { FOLLOW("Sledovania"), GIFTS("Darčeky"), POINTS("Body") }

data class StudioGoal(
    val id: Long,
    val name: String,
    val type: GoalType,
    val target: Int,
    val progress: Int = 0,
    val completed: Boolean = false
)

object GoalProgress {
    fun apply(goal: StudioGoal, event: PulseEvent): StudioGoal {
        if (goal.completed || goal.target <= 0) return goal
        val increase = when (goal.type) {
            GoalType.FOLLOW -> if (event.type == EventType.FOLLOW) 1 else 0
            GoalType.GIFTS -> if (event.type == EventType.GIFT) 1 else 0
            GoalType.POINTS -> Scoring.points(event)
        }
        val progress = (goal.progress + increase).coerceAtMost(goal.target)
        return goal.copy(progress = progress, completed = progress >= goal.target)
    }
}

enum class RuleCondition { ANY, KEYWORD, MINIMUM }
enum class RuleAction { TTS, SOUND, POINTS, NOTICE }

data class StudioRule(
    val id: Long,
    val name: String,
    val type: EventType,
    val condition: RuleCondition,
    val value: String,
    val action: RuleAction,
    val enabled: Boolean = true
) {
    fun matches(event: PulseEvent): Boolean {
        if (!enabled || type != event.type) return false
        return when (condition) {
            RuleCondition.ANY -> true
            RuleCondition.KEYWORD -> event.text.contains(value, ignoreCase = true) ||
                event.user.contains(value, ignoreCase = true)
            RuleCondition.MINIMUM -> event.amount >= (value.toIntOrNull() ?: Int.MAX_VALUE)
        }
    }
}
