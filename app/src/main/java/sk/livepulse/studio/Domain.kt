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
    val read: Boolean = false,
    val messageId: String = "",
    val displayName: String = "",
    val avatarUrl: String = "",
    val source: String = "SIMULATOR",
    val uniqueId: String = "",
    val giftId: String = "",
    val giftName: String = "",
    val comboCount: Int = 1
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
        val withoutBrackets = buildString {
            var roundDepth = 0
            var squareDepth = 0
            var curlyDepth = 0
            raw.forEach { char ->
                when {
                    char == '(' -> roundDepth++
                    char == ')' && roundDepth > 0 -> roundDepth--
                    char == '[' -> squareDepth++
                    char == ']' && squareDepth > 0 -> squareDepth--
                    char == '{' -> curlyDepth++
                    char == '}' && curlyDepth > 0 -> curlyDepth--
                    roundDepth == 0 && squareDepth == 0 && curlyDepth == 0 -> append(char)
                }
            }
        }
        val cleaned = withoutBrackets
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

object LiveEventParser {
    fun parse(raw: String, fallbackTime: Long = System.currentTimeMillis()): PulseEvent? {
        val root = try {
            org.json.JSONObject(raw)
        } catch (_: org.json.JSONException) {
            return null
        }
        val typeName = root.optString("type",
            root.optString("event",
                root.optString("method", ""))).lowercase(Locale.ROOT)
        val type = when {
            typeName.contains("chat") || typeName.contains("comment") -> EventType.COMMENT
            typeName.contains("follow") -> EventType.FOLLOW
            typeName.contains("share") -> EventType.SHARE
            typeName.contains("gift") -> EventType.GIFT
            typeName.contains("like") -> EventType.LIKE
            else -> return null
        }
        val userObject = root.optJSONObject("user")
        val uniqueId = root.optString("uniqueId",
            root.optString("unique_id",
                userObject?.optString("uniqueId", "") ?: ""))
            .trim().trimStart('@')
        val displayName = root.optString("displayName",
            root.optString("nickname",
                userObject?.optString("nickname",
                    userObject?.optString("displayName", "") ?: "") ?: ""))
            .trim()
        val avatarUrl = root.optString("avatarUrl",
            root.optString("avatar_url",
                userObject?.optString("avatarUrl",
                    userObject?.optString("avatar_url", "") ?: "") ?: ""))
            .trim()
        val messageId = root.optString("messageId",
            root.optString("msgId",
                root.optString("id", ""))).trim()
        val text = root.optString("text",
            root.optString("comment",
                root.optString("content", ""))).trim()
        val amount = root.optInt("amount",
            root.optInt("diamondCount",
                root.optInt("giftCount", 0)))
        val giftId = root.optString("giftId",
            root.optString("gift_id",
                root.optString("giftName", ""))).trim()
        val giftName = root.optString("giftName",
            root.optString("gift_name",
                root.optString("name", ""))).trim()
        val comboCount = root.optInt("comboCount",
            root.optInt("repeatCount", 1)).coerceAtLeast(1)
        if (uniqueId.isBlank() && displayName.isBlank()) return null
        val stableId = messageId.ifBlank { "live:${fallbackTime}:${uniqueId}:${text.hashCode()}" }
        val numericId = stableId.hashCode().toLong() and Long.MAX_VALUE
        return PulseEvent(numericId, type, if (uniqueId.isNotBlank()) "@$uniqueId" else displayName,
            text, amount, root.optLong("time", fallbackTime), false, stableId,
            displayName, avatarUrl, "LIVE", uniqueId, giftId, giftName, comboCount)
    }

    fun parseError(raw: String): LiveErrorCode? {
        val root = try {
            org.json.JSONObject(raw)
        } catch (_: org.json.JSONException) {
            return null
        }
        val code = root.optString("error",
            root.optString("code",
                root.optString("status", ""))).lowercase(Locale.ROOT)
        if (code.isBlank() || code == "ok" || code == "connected" || code == "pong") return null
        return LiveErrorCode.from(code)
    }
}

object TikTokUsernameParser {
    private val validUsername = Regex("^[A-Za-z0-9._]{2,24}$")
    private val urlWithHandle = Regex("(?:https?://)?(?:www\\.|m\\.)?tiktok\\.com/@([^/?#\\s]+)", RegexOption.IGNORE_CASE)

    fun parse(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isBlank()) return null
        val urlMatch = urlWithHandle.find(trimmed)
        val candidate = if (urlMatch != null) {
            urlMatch.groupValues[1]
        } else {
            trimmed
                .trimStart('@')
                .substringBefore('/')
                .substringBefore('?')
                .substringBefore('#')
        }.trim().trimStart('@')
        if (!validUsername.matches(candidate)) return null
        return candidate.lowercase(Locale.ROOT)
    }
}

object LiveStatusFormatter {
    const val OFFLINE = "Odpojené"
    const val CONNECTING = "Pripájam…"
    const val NOT_LIVE = "Používateľ nie je naživo"
    const val RECONNECTING = "Spojenie spadlo, skúšam znova"
    const val INVALID_USERNAME = "Zadaj svoje TikTok meno."

    fun offline(): String = OFFLINE
    fun connecting(): String = CONNECTING
    fun notLive(): String = NOT_LIVE
    fun reconnecting(): String = RECONNECTING
    fun invalidUsername(): String = INVALID_USERNAME

    fun connected(username: String): String {
        val clean = TikTokUsernameParser.parse(username) ?: username.trim().trimStart('@')
        return if (clean.isNotBlank()) "Pripojené na LIVE používateľa $clean" else "Pripojené na LIVE"
    }

    fun format(state: LiveConnectionState, username: String, message: String?): String {
        val cleanMessage = message?.trim().orEmpty()
        return when (state) {
            LiveConnectionState.OFFLINE -> if (cleanMessage == NOT_LIVE) NOT_LIVE else OFFLINE
            LiveConnectionState.CONNECTING -> CONNECTING
            LiveConnectionState.CONNECTED -> connected(username)
            LiveConnectionState.RECONNECTING -> RECONNECTING
            LiveConnectionState.ERROR -> when (cleanMessage) {
                INVALID_USERNAME -> INVALID_USERNAME
                NOT_LIVE -> NOT_LIVE
                else -> RECONNECTING
            }
        }
    }
}

enum class LiveConnectionState(val label: String) {
    OFFLINE(LiveStatusFormatter.OFFLINE),
    CONNECTING(LiveStatusFormatter.CONNECTING),
    CONNECTED("Pripojené na LIVE"),
    RECONNECTING(LiveStatusFormatter.RECONNECTING),
    ERROR(LiveStatusFormatter.RECONNECTING)
}

enum class LiveErrorCode(val label: String) {
    NOT_LIVE(LiveStatusFormatter.NOT_LIVE),
    PRIVATE(LiveStatusFormatter.NOT_LIVE),
    UNAVAILABLE(LiveStatusFormatter.NOT_LIVE),
    RATE_LIMIT(LiveStatusFormatter.RECONNECTING),
    SIGNATURE(LiveStatusFormatter.RECONNECTING),
    NETWORK(LiveStatusFormatter.RECONNECTING),
    CONNECTOR(LiveStatusFormatter.RECONNECTING),
    UNKNOWN(LiveStatusFormatter.RECONNECTING);

    companion object {
        fun from(code: String): LiveErrorCode = when {
            code.contains("not_live") || code.contains("offline") || code.contains("no_live") -> NOT_LIVE
            code.contains("private") -> PRIVATE
            code.contains("unavailable") || code.contains("404") -> UNAVAILABLE
            code.contains("rate") || code.contains("429") -> RATE_LIMIT
            code.contains("sign") || code.contains("401") || code.contains("403") -> SIGNATURE
            code.contains("network") || code.contains("timeout") -> NETWORK
            code.contains("connector") || code.contains("502") || code.contains("500") -> CONNECTOR
            else -> UNKNOWN
        }
    }
}

class MessageDeduplicator(private val capacity: Int = 5000) {
    private val seen = ArrayDeque<String>()
    private val set = LinkedHashSet<String>()

    @Synchronized
    fun accept(messageId: String): Boolean {
        if (messageId.isBlank()) return true
        if (!set.add(messageId)) return false
        seen.addLast(messageId)
        if (seen.size > capacity) set.remove(seen.removeFirst())
        return true
    }
}

object ReconnectPolicy {
    fun delayMs(attempt: Int, random: Long = kotlin.random.Random.nextLong()): Long {
        val exponent = attempt.coerceIn(0, 8).toDouble()
        val base = (1000.0 * Math.pow(2.0, exponent)).coerceAtMost(60_000.0)
        val jitter = kotlin.math.abs(random % 500)
        return (base + jitter).toLong()
    }
}

enum class GiftSoundId(val label: String) {
        ROSE("Ruža"),
        CHIME("Zvonkohra"),
        HEART("Srdce"),
        SPARK("Jiskra"),
        BELL("Zvonček"),
        ARCADE("Arkáda"),
        FANFARE("Fanfa"),
        ORBIT("Obežná dráha"),
        STAR("Hviezda"),
        CASCADE("Kaskáda"),
        GLASS("Sklo"),
        TRIUMPH("Víťazstvo")
    }

data class GiftSoundSetting(
        val giftId: String,
        val giftName: String,
        val enabled: Boolean,
        val soundId: GiftSoundId
    )

object GiftSoundCatalog {
        val defaults = listOf(
            GiftSoundSetting("rose", "Rose", true, GiftSoundId.ROSE),
            GiftSoundSetting("gg", "GG", true, GiftSoundId.CHIME),
            GiftSoundSetting("finger-heart", "Finger Heart", true, GiftSoundId.HEART),
            GiftSoundSetting("doughnut", "Doughnut", true, GiftSoundId.SPARK),
            GiftSoundSetting("perfume", "Perfume", true, GiftSoundId.BELL),
            GiftSoundSetting("funny-cat", "Funny Cat", true, GiftSoundId.ARCADE),
            GiftSoundSetting("galaxy", "Galaxy", true, GiftSoundId.ORBIT),
            GiftSoundSetting("lion", "Lion", true, GiftSoundId.FANFARE),
            GiftSoundSetting("drama-queen", "Drama Queen", true, GiftSoundId.CASCADE),
            GiftSoundSetting("im-very-rich", "I'm Very Rich", true, GiftSoundId.TRIUMPH),
            GiftSoundSetting("fireworks", "Fireworks", true, GiftSoundId.STAR),
            GiftSoundSetting("diamond", "Diamond", true, GiftSoundId.GLASS)
        )
    }

object GiftSoundPolicy {
        fun find(settings: List<GiftSoundSetting>, giftId: String, giftName: String): GiftSoundSetting? {
            val normalizedId = giftId.trim().lowercase(Locale.ROOT)
            val normalizedName = giftName.trim().lowercase(Locale.ROOT)
            return settings.firstOrNull {
                it.giftId.lowercase(Locale.ROOT) == normalizedId ||
                    (normalizedName.isNotBlank() && it.giftName.lowercase(Locale.ROOT) == normalizedName)
            }
        }

        fun resolve(settings: List<GiftSoundSetting>, giftId: String, giftName: String): GiftSoundId? =
            find(settings, giftId, giftName)?.takeIf { it.enabled }?.soundId

        fun uniqueSoundAssignment(settings: List<GiftSoundSetting>): Boolean =
            settings.filter { it.enabled }.map { it.soundId }.distinct().size ==
                settings.filter { it.enabled }.size
    }

class GiftMessageDeduplicator(private val capacity: Int = 3000) {
        private val seen = ArrayDeque<String>()
        private val set = LinkedHashSet<String>()

        @Synchronized
        fun accept(event: PulseEvent): Boolean {
            val key = buildString {
                append(event.messageId.ifBlank { "${event.uniqueId}:${event.giftId}:${event.time}:${event.comboCount}" })
                append(":")
                append(event.comboCount)
            }
            if (!set.add(key)) return false
            seen.addLast(key)
            if (seen.size > capacity) set.remove(seen.removeFirst())
            return true
        }
    }

class GiftSoundQueue(
        private val capacity: Int = 24,
        private val cooldownMs: Long = 500,
        private val now: () -> Long = System::currentTimeMillis
    ) {
        private val queue = ArrayDeque<GiftSoundId>()
        private val lastPlayed = mutableMapOf<GiftSoundId, Long>()

        @Synchronized
        fun enqueue(soundId: GiftSoundId): Boolean {
            val current = now()
            val previous = lastPlayed[soundId]
            if (previous != null && current - previous < cooldownMs) return false
            if (queue.size >= capacity) queue.removeFirst()
            queue.addLast(soundId)
            return true
        }

        @Synchronized
        fun dequeue(): GiftSoundId? {
            val sound = queue.removeFirstOrNull() ?: return null
            lastPlayed[sound] = now()
            return sound
        }

        @Synchronized
        fun size(): Int = queue.size

        @Synchronized
        fun clear() = queue.clear()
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
