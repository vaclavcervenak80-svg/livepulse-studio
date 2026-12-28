package sk.livepulse.studio

import org.json.JSONObject
import java.util.Locale

enum class EventType(val label: String) {
    COMMENT("Komentár"),
    FOLLOW("Sledovanie"),
    SHARE("Zdieľanie"),
    LIKE("Páči sa mi"),
    GIFT("Darček")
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
    val source: String = "LIVE",
    val uniqueId: String = "",
    val giftId: String = "",
    val giftName: String = "",
    val comboCount: Int = 1
)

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
    private val emojiAndSymbols = Regex("[\\p{S}\\p{Cf}\\uFE0E\\uFE0F\\u200D\\u20E3]")
    private val symbolPunctuation = Regex("[#@$%&*+=<>~^|\\\\/`_]+")
    private val extraSpaces = Regex("\\s+")
    private val nonSpeechCharacters = Regex("[^\\p{L}\\p{N} ]")

    fun isBigGift(event: PulseEvent, settings: TtsSettings): Boolean =
        event.type == EventType.GIFT && settings.bigGifts &&
            event.amount.coerceAtLeast(0) >= settings.giftThreshold.coerceAtLeast(0)

    fun prepare(event: PulseEvent, settings: TtsSettings, previous: String? = null): String? {
        if (event.type == EventType.LIKE) return null
        if (event.type == EventType.COMMENT && event.text.isBlank()) return null
        if (event.type == EventType.GIFT && !isBigGift(event, settings)) return null
        if (event.type == EventType.COMMENT && !settings.comments) return null
        if (event.type == EventType.FOLLOW && !settings.follows) return null
        if (event.type == EventType.SHARE && !settings.shares) return null
        val raw = when (event.type) {
            EventType.COMMENT -> "${event.user}: ${event.text}"
            EventType.FOLLOW -> "${event.user} začal sledovať"
            EventType.SHARE -> "${event.user} zdieľal prenos"
            EventType.GIFT -> {
                val giftName = event.giftName.trim()
                if (giftName.isBlank()) {
                    "${event.user} poslal darček za ${event.amount} bodov"
                } else {
                    "${event.user} poslal darček $giftName za ${event.amount} bodov"
                }
            }
            EventType.LIKE -> return null
        }

        val cleaned = cleanForSpeech(raw) ?: return null
        val commentText = if (event.type == EventType.COMMENT) {
            cleaned.substringAfter(": ", cleaned)
        } else {
            cleaned
        }
        val normalizedBody = normalize(commentText)
        val previousBody = previous?.let { prev ->
            val body = if (event.type == EventType.COMMENT) prev.substringAfter(": ", prev) else prev
            normalize(body)
        }
        if (previousBody != null && previousBody == normalizedBody) return null
        if (isSpam(normalizedBody)) return null
        return if (event.user.trim().startsWith("@")) "@$cleaned" else cleaned
    }

    fun cleanForSpeech(raw: String): String? {
        val withoutBrackets = buildString {
            var roundDepth = 0
            var squareDepth = 0
            var curlyDepth = 0
            for (char in raw) {
                when (char) {
                    '(' -> roundDepth++
                    ')' -> if (roundDepth > 0) roundDepth--
                    '[' -> squareDepth++
                    ']' -> if (squareDepth > 0) squareDepth--
                    '{' -> curlyDepth++
                    '}' -> if (curlyDepth > 0) curlyDepth--
                    else -> if (roundDepth == 0 && squareDepth == 0 && curlyDepth == 0) append(char)
                }
            }
        }
        val cleaned = withoutBrackets
            .replace(emojiAndSymbols, " ")
            .replace(symbolPunctuation, " ")
            .replace(extraSpaces, " ")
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
        val mostCommon = words.groupingBy { it }.eachCount().values.maxOrNull() ?: 0
        return words.size >= 5 && mostCommon >= words.size - 1
    }

    private fun normalize(text: String) = text.lowercase(Locale.ROOT)
        .replace(nonSpeechCharacters, "")
        .replace(extraSpaces, " ")
        .trim()
}

object LiveEventParser {
    private const val MAX_RAW_LENGTH = 512 * 1024

    fun parse(raw: String, fallbackTime: Long = System.currentTimeMillis()): PulseEvent? {
        if (raw.isBlank() || raw.length > MAX_RAW_LENGTH) return null
        return try {
            parseObject(JSONObject(raw), fallbackTime)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseObject(root: JSONObject, fallbackTime: Long): PulseEvent? {
        val typeName = firstString(root, "type", "event", "method").lowercase(Locale.ROOT)
        val type = when {
            typeName.contains("chat") || typeName.contains("comment") -> EventType.COMMENT
            typeName.contains("follow") -> EventType.FOLLOW
            typeName.contains("share") -> EventType.SHARE
            typeName.contains("gift") -> EventType.GIFT
            typeName.contains("like") -> EventType.LIKE
            else -> return null
        }
        val userObject = root.optJSONObject("user")
        val uniqueId = firstString(root, "uniqueId", "unique_id", "username")
            .ifBlank { firstString(userObject, "uniqueId", "unique_id", "username") }
            .trim().trimStart('@')
        val displayName = firstString(root, "displayName", "nickname")
            .ifBlank { firstString(userObject, "nickname", "displayName", "display_name") }
            .trim()
        val avatarUrl = firstString(root, "avatarUrl", "avatar_url")
            .ifBlank { firstString(userObject, "avatarUrl", "avatar_url") }
            .trim()
        val messageId = firstString(root, "messageId", "msgId", "message_id", "id").trim()
        val text = firstString(root, "text", "comment", "content").trim()
        val amount = firstInt(root, "amount", "diamondCount", "diamond_count")
            .coerceAtLeast(0)
        val giftId = firstString(root, "giftId", "gift_id", "giftName", "gift_name")
            .ifBlank { firstString(root, "giftName", "gift_name") }
            .trim()
        val giftName = firstString(root, "giftName", "gift_name", "name").trim()
        val rawCombo = firstInt(root, "comboCount", "combo_count", "repeatCount", "repeat_count", "giftCount", "count")
        val comboCount = if (rawCombo > 0) rawCombo else 1
        if (uniqueId.isBlank() && displayName.isBlank()) return null
        val stableId = messageId.ifBlank { "live:${fallbackTime}:${uniqueId}:${text.hashCode()}" }
        val numericId = stableId.hashCode().toLong() and Long.MAX_VALUE
        val time = root.optLong("time", fallbackTime).takeIf { it > 0L } ?: fallbackTime
        return PulseEvent(
            id = numericId,
            type = type,
            user = if (uniqueId.isNotBlank()) "@$uniqueId" else displayName,
            text = text,
            amount = amount,
            time = time,
            read = false,
            messageId = stableId,
            displayName = displayName,
            avatarUrl = avatarUrl,
            source = "LIVE",
            uniqueId = uniqueId,
            giftId = giftId,
            giftName = giftName,
            comboCount = comboCount
        )
    }

    fun parseError(raw: String): LiveErrorCode? {
        if (raw.isBlank() || raw.length > MAX_RAW_LENGTH) return null
        return try {
            val root = JSONObject(raw)
            val code = firstString(root, "error", "code", "status").lowercase(Locale.ROOT)
            if (code.isBlank() || code == "ok" || code == "connected" || code == "pong") {
                null
            } else {
                LiveErrorCode.from(code)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun firstString(obj: JSONObject?, vararg keys: String): String {
        if (obj == null) return ""
        for (key in keys) {
            val value = obj.opt(key)
            val text = when (value) {
                is String -> value
                is Number -> value.toString()
                else -> null
            }
            if (!text.isNullOrBlank() && !text.equals("null", ignoreCase = true)) return text.trim()
        }
        return ""
    }

    private fun firstInt(obj: JSONObject?, vararg keys: String): Int {
        if (obj == null) return 0
        for (key in keys) {
            val value = obj.opt(key)
            val number = when (value) {
                is Number -> value.toLong()
                is String -> value.trim().toLongOrNull()
                else -> null
            }
            if (number != null) return number.coerceIn(Int.MIN_VALUE.toLong(), Int.MAX_VALUE.toLong()).toInt()
        }
        return 0
    }
}

object TikTokUsernameParser {
    private const val MAX_INPUT_LENGTH = 512
    private val validUsername = Regex("^[A-Za-z0-9._]{2,24}$")
    private val urlWithHandle = Regex("(?:https?://)?(?:www\\.|m\\.)?tiktok\\.com/@([^/?#\\s]+)", RegexOption.IGNORE_CASE)

    fun parse(raw: String): String? {
        if (raw.length > MAX_INPUT_LENGTH) return null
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
    NETWORK(LiveStatusFormatter.RECONNECTING),
    UNKNOWN(LiveStatusFormatter.RECONNECTING);

    companion object {
        fun from(code: String): LiveErrorCode = when {
            code.contains("not_live") || code.contains("offline") || code.contains("no_live") -> NOT_LIVE
            code.contains("private") -> PRIVATE
            code.contains("unavailable") || code.contains("404") -> UNAVAILABLE
            code.contains("rate") || code.contains("429") -> RATE_LIMIT
            code.contains("sign") || code.contains("401") || code.contains("403") ||
                code.contains("502") || code.contains("500") ||
                code.contains("network") || code.contains("timeout") -> NETWORK
            else -> UNKNOWN
        }
    }
}

class MessageDeduplicator(capacity: Int = 5000) {
    private val capacity = capacity.coerceAtLeast(1)
    private val seen = ArrayDeque<String>()
    private val set = LinkedHashSet<String>()

    @Synchronized
    fun accept(messageId: String): Boolean {
        if (messageId.isBlank()) return true
        if (!set.add(messageId)) return false
        seen.addLast(messageId)
        while (seen.size > capacity) {
            val oldest = seen.removeFirstOrNull() ?: break
            set.remove(oldest)
        }
        return true
    }
}

object ReconnectPolicy {
    const val MAX_BASE_DELAY_MS = 60_000L
    private const val JITTER_SPAN_MS = 500L

    fun delayMs(attempt: Int, random: Long = kotlin.random.Random.nextLong()): Long {
        val exponent = attempt.coerceIn(0, 8).toDouble()
        val base = (1000.0 * Math.pow(2.0, exponent)).coerceAtMost(MAX_BASE_DELAY_MS.toDouble())
        val normalizedRandom = ((random % JITTER_SPAN_MS) + JITTER_SPAN_MS) % JITTER_SPAN_MS
        return base.toLong() + normalizedRandom
    }
}

enum class WatchdogAction { NONE, HEARTBEAT, RECONNECT }

object LiveSessionPolicy {
    const val DEFAULT_HEARTBEAT_INTERVAL_MS = 10_000L
    const val DEFAULT_STALE_TIMEOUT_MS = 60_000L
    const val HEALTHY_SESSION_MS = 30_000L

    fun watchdogAction(
        nowMs: Long,
        lastDataMs: Long,
        lastHeartbeatMs: Long,
        staleTimeoutMs: Long = DEFAULT_STALE_TIMEOUT_MS,
        heartbeatIntervalMs: Long = DEFAULT_HEARTBEAT_INTERVAL_MS
    ): WatchdogAction {
        if (lastDataMs > 0L && nowMs - lastDataMs > staleTimeoutMs) return WatchdogAction.RECONNECT
        if (lastHeartbeatMs <= 0L || nowMs - lastHeartbeatMs >= heartbeatIntervalMs) return WatchdogAction.HEARTBEAT
        return WatchdogAction.NONE
    }

    fun isHealthySession(openedAtMs: Long, nowMs: Long, healthyMs: Long = HEALTHY_SESSION_MS): Boolean =
        openedAtMs > 0L && nowMs - openedAtMs >= healthyMs

    fun nextCdnIndex(currentIndex: Int, hostCount: Int): Int {
        if (hostCount <= 0) return 0
        return ((currentIndex % hostCount) + 1) % hostCount.coerceAtLeast(1)
    }

    fun shouldFlipCompress(attempt: Int): Boolean = attempt >= 1
}

class SpeechQueue(capacity: Int = 30) {
    data class Item(val text: String, val priority: Boolean = false)

    private val capacity = capacity.coerceAtLeast(1)
    private val items = mutableListOf<Item>()

    @Synchronized
    fun offer(text: String, priority: Boolean = false): Boolean {
        val clean = text.trim()
        if (clean.isBlank()) return false
        if (items.size >= capacity) {
            val oldestCommentIndex = items.indexOfFirst { !it.priority }
            if (oldestCommentIndex >= 0) {
                items.removeAt(oldestCommentIndex)
            } else if (!priority) {
                return false
            } else {
                items.removeAt(0)
            }
        }
        val item = Item(clean, priority)
        if (priority) {
            val firstCommentIndex = items.indexOfFirst { !it.priority }
            if (firstCommentIndex >= 0) items.add(firstCommentIndex, item) else items.add(item)
        } else {
            items.add(item)
        }
        return true
    }

    @Synchronized
    fun requeueFront(item: Item) {
        if (item.text.isBlank()) return
        while (items.size >= capacity) {
            val oldestCommentIndex = items.indexOfFirst { !it.priority }
            if (oldestCommentIndex >= 0) items.removeAt(oldestCommentIndex) else items.removeAt(0)
        }
        items.add(0, item)
    }

    @Synchronized
    fun poll(): Item? = if (items.isEmpty()) null else items.removeAt(0)

    @Synchronized
    fun peek(): Item? = items.firstOrNull()

    @Synchronized
    fun clear() = items.clear()

    @Synchronized
    fun size(): Int = items.size
}

enum class GiftSoundId(val label: String) {
    MINCA("Minca"),
    PENIAZE("Peniaze"),
    FOLLOW("Follow"),
    RUZICKA("Ruzicka"),
    RIEKA("Rieka"),
    PISTOLA("Pistola"),
    LABUT("Labut"),
    VLAK("Vlak"),
    GALAXIA("Galaxia"),
    LEV2("Lev2");

    companion object {
        val approvedLabels: List<String> get() = entries.map { it.label }

        fun fromStored(raw: String?): GiftSoundId? {
            val normalized = raw?.trim()?.uppercase(Locale.ROOT).orEmpty()
            if (normalized.isEmpty()) return null
            entries.firstOrNull { it.name == normalized }?.let { return it }
            entries.firstOrNull { it.label.equals(raw?.trim(), ignoreCase = true) }?.let { return it }
            return when (normalized) {
                "ROSE", "RUŽA", "RUŽIČKA", "RUZICKA" -> RUZICKA
                "CHIME", "ZVONKOHRA", "BELL", "ZVONČEK", "ZVONCEK", "GLASS", "SKLO", "SERIA", "MINCA" -> MINCA
                "HEART", "SRDCE", "FOLLOW" -> FOLLOW
                "SPARK", "JISKRA", "PENIAZE" -> PENIAZE
                "ARCADE", "ARKÁDA", "ARKADA", "PISTOLA" -> PISTOLA
                "FANFARE", "FANFA", "TRIUMPH", "VÍŤAZSTVO", "VITAZSTVO", "LEV2" -> LEV2
                "ORBIT", "OBEŽNÁ DRÁHA", "OBEZNA DRAHA", "STAR", "HVIEZDA", "GALAXIA" -> GALAXIA
                "CASCADE", "KASKÁDA", "KASKADA", "RIEKA" -> RIEKA
                "LABUT", "LABUŤ" -> LABUT
                "VLAK" -> VLAK
                else -> null
            }
        }
    }
}

data class GiftSoundSetting(
    val giftId: String,
    val giftName: String,
    val enabled: Boolean,
    val soundId: GiftSoundId
)

object GiftSoundCatalog {
    val defaults: List<GiftSoundSetting> = listOf(
        GiftSoundSetting("rose", "Rose", true, GiftSoundId.RUZICKA),
        GiftSoundSetting("gg", "GG", true, GiftSoundId.MINCA),
        GiftSoundSetting("finger-heart", "Finger Heart", true, GiftSoundId.FOLLOW),
        GiftSoundSetting("doughnut", "Doughnut", true, GiftSoundId.PENIAZE),
        GiftSoundSetting("perfume", "Perfume", true, GiftSoundId.LABUT),
        GiftSoundSetting("funny-cat", "Funny Cat", true, GiftSoundId.PISTOLA),
        GiftSoundSetting("galaxy", "Galaxy", true, GiftSoundId.GALAXIA),
        GiftSoundSetting("lion", "Lion", true, GiftSoundId.LEV2),
        GiftSoundSetting("drama-queen", "Drama Queen", true, GiftSoundId.RIEKA),
        GiftSoundSetting("fireworks", "Fireworks", true, GiftSoundId.VLAK)
    )
}

object GiftSoundPolicy {
    fun find(settings: List<GiftSoundSetting>, giftId: String, giftName: String): GiftSoundSetting? {
        val normalizedId = giftId.trim().lowercase(Locale.ROOT)
        val normalizedName = giftName.trim().lowercase(Locale.ROOT)
        return settings.firstOrNull {
            (normalizedId.isNotBlank() && it.giftId.lowercase(Locale.ROOT) == normalizedId) ||
                (normalizedName.isNotBlank() && it.giftName.lowercase(Locale.ROOT) == normalizedName)
        }
    }

    fun resolve(settings: List<GiftSoundSetting>, giftId: String, giftName: String): GiftSoundId? =
        find(settings, giftId, giftName)?.takeIf { it.enabled }?.soundId

    fun uniqueSoundAssignment(settings: List<GiftSoundSetting>): Boolean {
        val enabled = settings.filter { it.enabled }
        return enabled.map { it.soundId }.distinct().size == enabled.size
    }
}

class GiftMessageDeduplicator(capacity: Int = 3000) {
    private val capacity = capacity.coerceAtLeast(1)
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
        while (seen.size > capacity) {
            val oldest = seen.removeFirstOrNull() ?: break
            set.remove(oldest)
        }
        return true
    }
}

class GiftSoundQueue(
    private val capacity: Int = 24,
    private val cooldownMs: Long = 500,
    private val now: () -> Long = System::currentTimeMillis
) {
    private val safeCapacity = capacity.coerceAtLeast(1)
    private val queue = ArrayDeque<GiftSoundId>()
    private val lastPlayed = mutableMapOf<GiftSoundId, Long>()

    @Synchronized
    fun enqueue(soundId: GiftSoundId): Boolean {
        val current = now()
        val previous = lastPlayed[soundId]
        if (previous != null && current >= previous && current - previous < cooldownMs) return false
        if (queue.size >= safeCapacity) queue.removeFirstOrNull()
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

enum class GoalType(val label: String) {
    FOLLOW("Sledovania"),
    GIFTS("Darčeky"),
    POINTS("Body")
}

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
            GoalType.GIFTS -> if (event.type == EventType.GIFT) event.comboCount.coerceAtLeast(1) else 0
            GoalType.POINTS -> Scoring.points(event)
        }
        if (increase <= 0) return goal
        val safeProgress = goal.progress.coerceAtLeast(0)
        val progress = (safeProgress + increase).coerceAtMost(goal.target)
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
            RuleCondition.KEYWORD -> value.isNotBlank() &&
                (event.text.contains(value, ignoreCase = true) || event.user.contains(value, ignoreCase = true))
            RuleCondition.MINIMUM -> event.amount >= (value.toIntOrNull() ?: Int.MAX_VALUE)
        }
    }
}
