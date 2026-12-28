package sk.livepulse.studio

import org.json.JSONObject
import java.util.Locale

internal const val LIVE_SOURCE = "LIVE"
private const val KEY_GIFT_NAME = "giftName"
private const val KEY_GIFT_NAME_SNAKE = "gift_name"
private const val KEY_GIFT_ID = "giftId"
private const val KEY_GIFT_ID_SNAKE = "gift_id"

private val EMOJI_AND_SYMBOLS = Regex("[\\p{S}\\p{Cf}\\uFE0E\\uFE0F\\u200D\\u20E3]")
private val SYMBOL_PUNCTUATION = Regex("[#@$%&*+=<>~^|\\\\/`_]+")
private val EXTRA_SPACES = Regex("\\s+")
private val NON_SPEECH_CHARACTERS = Regex("[^\\p{L}\\p{N} ]")

private fun normalizeForSpeech(text: String): String = text.lowercase(Locale.ROOT)
    .replace(NON_SPEECH_CHARACTERS, "")
    .replace(EXTRA_SPACES, " ")
    .trim()

private fun isSpamSpeech(normalized: String): Boolean {
    val words = normalized.split(' ').filter(String::isNotBlank)
    if (words.size >= 4 && words.distinct().size == 1) return true
    val mostCommon = words.groupingBy { it }.eachCount().values.maxOrNull() ?: 0
    return words.size >= 5 && mostCommon >= words.size - 1
}

private fun speechBody(event: PulseEvent, text: String): String =
    if (event.type == EventType.COMMENT) text.substringAfter(": ", text) else text

private fun isDuplicateSpeech(event: PulseEvent, cleaned: String, previous: String?): Boolean {
    if (previous == null) return false
    val normalizedBody = normalizeForSpeech(speechBody(event, cleaned))
    val previousBody = normalizeForSpeech(speechBody(event, previous))
    return previousBody == normalizedBody
}

/**
 * Types of TikTok LIVE events recognized by LivePulse Studio.
 */
enum class EventType(val label: String) {
    COMMENT("Komentár"),
    FOLLOW("Sledovanie"),
    SHARE("Zdieľanie"),
    LIKE("Páči sa mi"),
    GIFT("Darček")
}

/**
 * Single normalized LIVE event stored in history and shown in the application.
 */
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
    val source: String = LIVE_SOURCE,
    val uniqueId: String = "",
    val giftId: String = "",
    val giftName: String = "",
    val comboCount: Int = 1
)

/**
 * User configuration for which events are spoken and how the voice sounds.
 */
data class TtsSettings(
    val comments: Boolean = true,
    val follows: Boolean = true,
    val shares: Boolean = true,
    val bigGifts: Boolean = true,
    val giftThreshold: Int = 100,
    val speed: Float = 1f,
    val pitch: Float = 1f
)

/**
 * Applies Slovak speech filtering rules and builds the spoken text for an event.
 */
object TtsPolicy {
    /**
     * Returns true when the gift event reaches the configured big-gift threshold.
     */
    fun isBigGift(event: PulseEvent, settings: TtsSettings): Boolean =
        event.type == EventType.GIFT && settings.bigGifts &&
            event.amount.coerceAtLeast(0) >= settings.giftThreshold.coerceAtLeast(0)

    /**
     * Prepares clean Slovak speech text for an event, or null when it must stay silent.
     */
    fun prepare(event: PulseEvent, settings: TtsSettings, previous: String? = null): String? {
        if (!isEnabledForSpeech(event, settings)) return null
        if (event.type == EventType.COMMENT && cleanForSpeech(event.text) == null) return null
        val raw = rawSpeechText(event) ?: return null
        val cleaned = cleanForSpeech(raw) ?: return null
        if (isDuplicateSpeech(event, cleaned, previous)) return null
        if (isSpamSpeech(normalizeForSpeech(speechBody(event, cleaned)))) return null
        return if (event.user.trim().startsWith("@")) "@$cleaned" else cleaned
    }

    /**
     * Removes brackets, emoji, symbols and spam so only speakable Slovak text remains.
     */
    fun cleanForSpeech(raw: String): String? {
        val cleaned = sanitizeSpeech(stripBracketContent(raw))
        if (cleaned.isBlank()) return null
        val normalized = normalizeForSpeech(cleaned)
        if (normalized.length < 2 || isSpamSpeech(normalized)) return null
        return cleaned
    }

    private fun isEnabledForSpeech(event: PulseEvent, settings: TtsSettings): Boolean = when (event.type) {
        EventType.LIKE -> false
        EventType.COMMENT -> settings.comments && event.text.isNotBlank()
        EventType.FOLLOW -> settings.follows
        EventType.SHARE -> settings.shares
        EventType.GIFT -> isBigGift(event, settings)
    }

    private fun rawSpeechText(event: PulseEvent): String? = when (event.type) {
        EventType.COMMENT -> "${event.user}: ${event.text}"
        EventType.FOLLOW -> "${event.user} začal sledovať"
        EventType.SHARE -> "${event.user} zdieľal prenos"
        EventType.GIFT -> giftSpeechText(event)
        EventType.LIKE -> null
    }

    private fun giftSpeechText(event: PulseEvent): String {
        val giftName = event.giftName.trim()
        return if (giftName.isBlank()) {
            "${event.user} poslal darček za ${event.amount} bodov"
        } else {
            "${event.user} poslal darček $giftName za ${event.amount} bodov"
        }
    }

    private fun sanitizeSpeech(text: String): String = text
        .replace(EMOJI_AND_SYMBOLS, " ")
        .replace(SYMBOL_PUNCTUATION, " ")
        .replace(EXTRA_SPACES, " ")
        .trim()
        .trim(',', ':', ';', '-', '—')

    private fun stripBracketContent(raw: String): String = buildString {
        val state = BracketFilterState()
        for (char in raw) state.accept(char, this)
    }
}

private class BracketFilterState {
    private var roundDepth = 0
    private var squareDepth = 0
    private var curlyDepth = 0

    fun accept(char: Char, out: StringBuilder) {
        when (char) {
            '(' -> roundDepth++
            '[' -> squareDepth++
            '{' -> curlyDepth++
            ')' -> closeRound()
            ']' -> closeSquare()
            '}' -> closeCurly()
            else -> appendIfOutside(char, out)
        }
    }

    private fun closeRound() {
        if (roundDepth > 0) roundDepth--
    }

    private fun closeSquare() {
        if (squareDepth > 0) squareDepth--
    }

    private fun closeCurly() {
        if (curlyDepth > 0) curlyDepth--
    }

    private fun appendIfOutside(char: Char, out: StringBuilder) {
        if (roundDepth == 0 && squareDepth == 0 && curlyDepth == 0) out.append(char)
    }
}

/**
 * Parses JSON event payloads into normalized [PulseEvent] instances.
 */
object LiveEventParser {
    private const val MAX_RAW_LENGTH = 512 * 1024
    private val IGNORED_ERROR_CODES = setOf("ok", "connected", "pong")

    /**
     * Parses a JSON event payload, returning null for invalid or oversized input.
     */
    fun parse(raw: String, fallbackTime: Long = System.currentTimeMillis()): PulseEvent? {
        if (raw.isBlank() || raw.length > MAX_RAW_LENGTH) return null
        return try {
            parseObject(JSONObject(raw), fallbackTime)
        } catch (_: Exception) {
            null
        }
    }

    private fun parseObject(root: JSONObject, fallbackTime: Long): PulseEvent? {
        val type = parseEventType(firstString(root, "type", "event", "method")) ?: return null
        val userObject = root.optJSONObject("user")
        val identity = parseIdentity(root, userObject)
        if (identity.uniqueId.isBlank() && identity.displayName.isBlank()) return null
        val text = firstString(root, "text", "comment", "content").trim()
        val amount = firstInt(root, "amount", "diamondCount", "diamond_count").coerceAtLeast(0)
        val gift = parseGift(root)
        val stableId = identity.messageId.ifBlank { "live:${fallbackTime}:${identity.uniqueId}:${text.hashCode()}" }
        return PulseEvent(
            id = stableId.hashCode().toLong() and Long.MAX_VALUE,
            type = type,
            user = if (identity.uniqueId.isNotBlank()) "@${identity.uniqueId}" else identity.displayName,
            text = text,
            amount = amount,
            time = parseEventTime(root, fallbackTime),
            read = false,
            messageId = stableId,
            displayName = identity.displayName,
            avatarUrl = identity.avatarUrl,
            source = LIVE_SOURCE,
            uniqueId = identity.uniqueId,
            giftId = gift.giftId,
            giftName = gift.giftName,
            comboCount = gift.comboCount
        )
    }

    private fun parseEventType(rawType: String): EventType? {
        val typeName = rawType.lowercase(Locale.ROOT)
        return when {
            typeName.contains("chat") || typeName.contains("comment") -> EventType.COMMENT
            typeName.contains("follow") -> EventType.FOLLOW
            typeName.contains("share") -> EventType.SHARE
            typeName.contains("gift") -> EventType.GIFT
            typeName.contains("like") -> EventType.LIKE
            else -> null
        }
    }

    private fun parseIdentity(root: JSONObject, userObject: JSONObject?): ParsedIdentity {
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
        return ParsedIdentity(uniqueId, displayName, avatarUrl, messageId)
    }

    private fun parseGift(root: JSONObject): ParsedGift {
        val giftId = firstString(root, KEY_GIFT_ID, KEY_GIFT_ID_SNAKE, KEY_GIFT_NAME, KEY_GIFT_NAME_SNAKE)
            .ifBlank { firstString(root, KEY_GIFT_NAME, KEY_GIFT_NAME_SNAKE) }
            .trim()
        val giftName = firstString(root, KEY_GIFT_NAME, KEY_GIFT_NAME_SNAKE, "name").trim()
        val rawCombo = firstInt(root, "comboCount", "combo_count", "repeatCount", "repeat_count", "giftCount", "count")
        return ParsedGift(giftId, giftName, if (rawCombo > 0) rawCombo else 1)
    }

    private fun parseEventTime(root: JSONObject, fallbackTime: Long): Long =
        root.optLong("time", fallbackTime).takeIf { it > 0L } ?: fallbackTime

    /**
     * Parses an error payload into a user-facing [LiveErrorCode], or null for non-errors.
     */
    fun parseError(raw: String): LiveErrorCode? {
        if (raw.isBlank() || raw.length > MAX_RAW_LENGTH) return null
        return try {
            val root = JSONObject(raw)
            val code = firstString(root, "error", "code", "status").lowercase(Locale.ROOT)
            if (code.isBlank() || code in IGNORED_ERROR_CODES) {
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

private data class ParsedIdentity(
    val uniqueId: String,
    val displayName: String,
    val avatarUrl: String,
    val messageId: String
)

private data class ParsedGift(
    val giftId: String,
    val giftName: String,
    val comboCount: Int
)

/**
 * Validates and normalizes TikTok usernames and profile URLs.
 */
object TikTokUsernameParser {
    private const val MAX_INPUT_LENGTH = 512
    private val validUsername = Regex("^[A-Za-z0-9._]{2,24}$")
    private val urlWithHandle = Regex("(?:https?://)?(?:www\\.|m\\.)?tiktok\\.com/@([^/?#\\s]+)", RegexOption.IGNORE_CASE)

    /**
     * Extracts a lowercase TikTok username from plain text or a profile/live URL.
     */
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

/**
 * Formats connection states into Slovak status text for TalkBack.
 */
object LiveStatusFormatter {
    const val OFFLINE = "Odpojené"
    const val CONNECTING = "Pripájam…"
    const val NOT_LIVE = "Používateľ nie je naživo"
    const val RECONNECTING = "Spojenie spadlo, skúšam znova"
    const val INVALID_USERNAME = "Zadaj svoje TikTok meno."

    /** Returns the offline status message. */
    fun offline(): String = OFFLINE

    /** Returns the connecting status message. */
    fun connecting(): String = CONNECTING

    /** Returns the not-live status message. */
    fun notLive(): String = NOT_LIVE

    /** Returns the reconnecting status message. */
    fun reconnecting(): String = RECONNECTING

    /** Returns the invalid-username status message. */
    fun invalidUsername(): String = INVALID_USERNAME

    /** Returns the connected status message including the normalized username. */
    fun connected(username: String): String {
        val clean = TikTokUsernameParser.parse(username) ?: username.trim().trimStart('@')
        return if (clean.isNotBlank()) "Pripojené na LIVE používateľa $clean" else "Pripojené na LIVE"
    }

    /** Formats the complete Slovak status description for a connection state. */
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

/**
 * Lifecycle states of the TikTok LIVE connection.
 */
enum class LiveConnectionState(val label: String) {
    OFFLINE(LiveStatusFormatter.OFFLINE),
    CONNECTING(LiveStatusFormatter.CONNECTING),
    CONNECTED("Pripojené na LIVE"),
    RECONNECTING(LiveStatusFormatter.RECONNECTING),
    ERROR(LiveStatusFormatter.RECONNECTING)
}

/**
 * User-facing categories of LIVE connection errors.
 */
enum class LiveErrorCode(val label: String) {
    NOT_LIVE(LiveStatusFormatter.NOT_LIVE),
    PRIVATE(LiveStatusFormatter.NOT_LIVE),
    UNAVAILABLE(LiveStatusFormatter.NOT_LIVE),
    RATE_LIMIT(LiveStatusFormatter.RECONNECTING),
    NETWORK(LiveStatusFormatter.RECONNECTING),
    UNKNOWN(LiveStatusFormatter.RECONNECTING);

    /**
     * Companion helpers for mapping raw error texts.
     */
    companion object {
        /**
         * Maps a raw error code or status text to a user-facing error category.
         */
        fun from(code: String): LiveErrorCode = when {
            containsAny(code, "not_live", "offline", "no_live") -> NOT_LIVE
            containsAny(code, "private") -> PRIVATE
            containsAny(code, "unavailable", "404") -> UNAVAILABLE
            containsAny(code, "rate", "429") -> RATE_LIMIT
            containsAny(code, "sign", "401", "403", "502", "500", "network", "timeout") -> NETWORK
            else -> UNKNOWN
        }

        private fun containsAny(code: String, vararg needles: String): Boolean =
            needles.any { code.contains(it) }
    }
}

private class BoundedSeenSet(capacity: Int) {
    private val capacity = capacity.coerceAtLeast(1)
    private val order = ArrayDeque<String>()
    private val keys = LinkedHashSet<String>()

    fun accept(key: String): Boolean {
        if (!keys.add(key)) return false
        order.addLast(key)
        trim()
        return true
    }

    fun clear() {
        order.clear()
        keys.clear()
    }

    private fun trim() {
        while (order.size > capacity) {
            val oldest = order.removeFirstOrNull() ?: return
            keys.remove(oldest)
        }
    }
}

/**
 * Bounded deduplicator for LIVE message identifiers.
 */
class MessageDeduplicator(capacity: Int = 5000) {
    private val seen = BoundedSeenSet(capacity)

    /**
     * Returns true when the message ID has not been seen yet.
     */
    @Synchronized
    fun accept(messageId: String): Boolean {
        if (messageId.isBlank()) return true
        return seen.accept(messageId)
    }

    /** Clears all remembered message identifiers. */
    @Synchronized
    fun clear() = seen.clear()
}

/**
 * Exponential reconnect backoff with bounded jitter.
 */
object ReconnectPolicy {
    const val MAX_BASE_DELAY_MS = 60_000L
    private const val JITTER_SPAN_MS = 500L

    /**
     * Computes the reconnect delay in milliseconds for the given attempt.
     */
    fun delayMs(attempt: Int, random: Long = kotlin.random.Random.nextLong()): Long {
        val exponent = attempt.coerceIn(0, 8).toDouble()
        val base = (1000.0 * Math.pow(2.0, exponent)).coerceAtMost(MAX_BASE_DELAY_MS.toDouble())
        val normalizedRandom = ((random % JITTER_SPAN_MS) + JITTER_SPAN_MS) % JITTER_SPAN_MS
        return base.toLong() + normalizedRandom
    }
}

/**
 * Watchdog decision for an active LIVE WebSocket.
 */
enum class WatchdogAction { NONE, HEARTBEAT, RECONNECT }

/**
 * Policies controlling heartbeats, stale sessions and CDN rotation.
 */
object LiveSessionPolicy {
    const val DEFAULT_HEARTBEAT_INTERVAL_MS = 10_000L
    const val DEFAULT_STALE_TIMEOUT_MS = 60_000L
    const val HEALTHY_SESSION_MS = 30_000L

    /** Decides whether the watchdog should heartbeat, reconnect or do nothing. */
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

    /** Returns true when a session stayed open long enough to be considered healthy. */
    fun isHealthySession(openedAtMs: Long, nowMs: Long, healthyMs: Long = HEALTHY_SESSION_MS): Boolean =
        openedAtMs > 0L && nowMs - openedAtMs >= healthyMs

    /** Returns the next CDN host index in round-robin order. */
    fun nextCdnIndex(currentIndex: Int, hostCount: Int): Int {
        if (hostCount <= 0) return 0
        return ((currentIndex % hostCount) + 1) % hostCount.coerceAtLeast(1)
    }

    /** Returns true when gzip compression should be flipped for the attempt. */
    fun shouldFlipCompress(attempt: Int): Boolean = attempt >= 1
}

/**
 * Bounded priority queue for spoken items.
 */
class SpeechQueue(capacity: Int = 30) {
    /**
     * Single queued speech item.
     */
    data class Item(val text: String, val priority: Boolean = false)

    private val capacity = capacity.coerceAtLeast(1)
    private val items = mutableListOf<Item>()

    /** Adds a non-blank item, dropping an oldest comment when full. */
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

    /** Puts an interrupted item back at the front of the queue. */
    @Synchronized
    fun requeueFront(item: Item) {
        if (item.text.isBlank()) return
        while (items.size >= capacity) {
            val oldestCommentIndex = items.indexOfFirst { !it.priority }
            if (oldestCommentIndex >= 0) items.removeAt(oldestCommentIndex) else items.removeAt(0)
        }
        items.add(0, item)
    }

    /** Removes and returns the next item, or null when empty. */
    @Synchronized
    fun poll(): Item? = if (items.isEmpty()) null else items.removeAt(0)

    /** Returns the next item without removing it. */
    @Synchronized
    fun peek(): Item? = items.firstOrNull()

    /** Clears all queued items. */
    @Synchronized
    fun clear() = items.clear()

    /** Returns the current number of queued items. */
    @Synchronized
    fun size(): Int = items.size
}

/**
 * Identifiers of approved device-generated gift sounds.
 */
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

    /**
     * Companion helpers for approved sound labels and legacy aliases.
     */
    companion object {
        /** Returns Slovak labels for all approved gift sounds. */
        val approvedLabels: List<String> get() = entries.map { it.label }

        private val legacyAliases: Map<String, GiftSoundId> = mapOf(
            "ROSE" to RUZICKA,
            "RUŽA" to RUZICKA,
            "RUŽIČKA" to RUZICKA,
            "RUZICKA" to RUZICKA,
            "CHIME" to MINCA,
            "ZVONKOHRA" to MINCA,
            "BELL" to MINCA,
            "ZVONČEK" to MINCA,
            "ZVONCEK" to MINCA,
            "GLASS" to MINCA,
            "SKLO" to MINCA,
            "SERIA" to MINCA,
            "MINCA" to MINCA,
            "HEART" to FOLLOW,
            "SRDCE" to FOLLOW,
            "FOLLOW" to FOLLOW,
            "SPARK" to PENIAZE,
            "JISKRA" to PENIAZE,
            "PENIAZE" to PENIAZE,
            "ARCADE" to PISTOLA,
            "ARKÁDA" to PISTOLA,
            "ARKADA" to PISTOLA,
            "PISTOLA" to PISTOLA,
            "FANFARE" to LEV2,
            "FANFA" to LEV2,
            "TRIUMPH" to LEV2,
            "VÍŤAZSTVO" to LEV2,
            "VITAZSTVO" to LEV2,
            "LEV2" to LEV2,
            "ORBIT" to GALAXIA,
            "OBEŽNÁ DRÁHA" to GALAXIA,
            "OBEZNA DRAHA" to GALAXIA,
            "STAR" to GALAXIA,
            "HVIEZDA" to GALAXIA,
            "GALAXIA" to GALAXIA,
            "CASCADE" to RIEKA,
            "KASKÁDA" to RIEKA,
            "KASKADA" to RIEKA,
            "RIEKA" to RIEKA,
            "LABUT" to LABUT,
            "LABUŤ" to LABUT,
            "VLAK" to VLAK
        )

        /**
         * Resolves a stored gift sound identifier or legacy alias to an approved sound.
         */
        fun fromStored(raw: String?): GiftSoundId? {
            val normalized = normalizeStored(raw) ?: return null
            return exactMatch(raw, normalized) ?: legacyAliases[normalized]
        }

        private fun normalizeStored(raw: String?): String? =
            raw?.trim()?.uppercase(Locale.ROOT)?.takeIf { it.isNotEmpty() }

        private fun exactMatch(raw: String?, normalized: String): GiftSoundId? {
            entries.firstOrNull { it.name == normalized }?.let { return it }
            return entries.firstOrNull { it.label.equals(raw?.trim(), ignoreCase = true) }
        }
    }
}

/**
 * Stored mapping between a TikTok gift and its playback sound.
 */
data class GiftSoundSetting(
    val giftId: String,
    val giftName: String,
    val enabled: Boolean,
    val soundId: GiftSoundId
)

/**
 * Built-in list of approved gift sound assignments.
 */
object GiftSoundCatalog {
    /** Default gift sounds used for new installations and reset. */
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

/**
 * Resolves which approved sound should play for a gift event.
 */
object GiftSoundPolicy {
    /** Finds a configured gift setting by gift ID or gift name. */
    fun find(settings: List<GiftSoundSetting>, giftId: String, giftName: String): GiftSoundSetting? {
        val normalizedId = giftId.trim().lowercase(Locale.ROOT)
        val normalizedName = giftName.trim().lowercase(Locale.ROOT)
        return settings.firstOrNull {
            (normalizedId.isNotBlank() && it.giftId.lowercase(Locale.ROOT) == normalizedId) ||
                (normalizedName.isNotBlank() && it.giftName.lowercase(Locale.ROOT) == normalizedName)
        }
    }

    /** Returns the enabled sound for a gift, or null when no sound should play. */
    fun resolve(settings: List<GiftSoundSetting>, giftId: String, giftName: String): GiftSoundId? =
        find(settings, giftId, giftName)?.takeIf { it.enabled }?.soundId

    /** Returns true when every enabled gift uses a different approved sound. */
    fun uniqueSoundAssignment(settings: List<GiftSoundSetting>): Boolean {
        val enabled = settings.filter { it.enabled }
        return enabled.map { it.soundId }.distinct().size == enabled.size
    }
}

/**
 * Bounded deduplicator for gift event IDs and combo counts.
 */
class GiftMessageDeduplicator(capacity: Int = 3000) {
    private val seen = BoundedSeenSet(capacity)

    /**
     * Returns true when the gift event and combo count have not been seen yet.
     */
    @Synchronized
    fun accept(event: PulseEvent): Boolean {
        val key = buildString {
            append(event.messageId.ifBlank { "${event.uniqueId}:${event.giftId}:${event.time}:${event.comboCount}" })
            append(":")
            append(event.comboCount)
        }
        return seen.accept(key)
    }

    /** Clears all remembered gift identifiers and combo counts. */
    @Synchronized
    fun clear() = seen.clear()
}

/**
 * FIFO queue of gift sounds with per-sound cooldown and bounded capacity.
 */
class GiftSoundQueue(
    private val capacity: Int = 24,
    private val cooldownMs: Long = 500,
    private val now: () -> Long = System::currentTimeMillis
) {
    private val safeCapacity = capacity.coerceAtLeast(1)
    private val queue = ArrayDeque<GiftSoundId>()
    private val lastPlayed = mutableMapOf<GiftSoundId, Long>()

    /** Enqueues a sound unless it is still in cooldown. */
    @Synchronized
    fun enqueue(soundId: GiftSoundId): Boolean {
        val current = now()
        val previous = lastPlayed[soundId]
        if (previous != null && current >= previous && current - previous < cooldownMs) return false
        if (queue.size >= safeCapacity) queue.removeFirstOrNull()
        queue.addLast(soundId)
        return true
    }

    /** Removes and returns the next sound, marking it as played now. */
    @Synchronized
    fun dequeue(): GiftSoundId? {
        val sound = queue.removeFirstOrNull() ?: return null
        lastPlayed[sound] = now()
        return sound
    }

    /** Returns the number of queued sounds. */
    @Synchronized
    fun size(): Int = queue.size

    /** Clears the queue and cooldown history. */
    @Synchronized
    fun clear() {
        queue.clear()
        lastPlayed.clear()
    }
}

/**
 * Community scoring rules for LIVE events.
 */
object Scoring {
    /** Returns the community points awarded for an event. */
    fun points(event: PulseEvent): Int = when (event.type) {
        EventType.COMMENT -> 2
        EventType.FOLLOW -> 10
        EventType.SHARE -> 5
        EventType.GIFT -> event.amount.coerceAtLeast(0)
        EventType.LIKE -> 0
    }
}

/**
 * Supported goal progress units.
 */
enum class GoalType(val label: String) {
    FOLLOW("Sledovania"),
    GIFTS("Darčeky"),
    POINTS("Body")
}

/**
 * Saved community goal with current progress.
 */
data class StudioGoal(
    val id: Long,
    val name: String,
    val type: GoalType,
    val target: Int,
    val progress: Int = 0,
    val completed: Boolean = false
)

/**
 * Applies LIVE events to community goal progress.
 */
object GoalProgress {
    /** Returns an updated goal after applying an event. */
    fun apply(goal: StudioGoal, event: PulseEvent): StudioGoal {
        if (goal.completed || goal.target <= 0) return goal
        val increase = when (goal.type) {
            GoalType.FOLLOW -> if (event.type == EventType.FOLLOW) 1L else 0L
            GoalType.GIFTS -> if (event.type == EventType.GIFT) event.comboCount.coerceAtLeast(1).toLong() else 0L
            GoalType.POINTS -> Scoring.points(event).toLong()
        }
        if (increase <= 0L) return goal
        val safeProgress = goal.progress.coerceAtLeast(0).toLong()
        val progress = (safeProgress + increase).coerceAtMost(goal.target.toLong()).toInt()
        return goal.copy(progress = progress, completed = progress >= goal.target)
    }
}

/**
 * Condition used by an automation rule.
 */
enum class RuleCondition { ANY, KEYWORD, MINIMUM }

/**
 * Action performed when an automation rule matches.
 */
enum class RuleAction { TTS, SOUND, POINTS, NOTICE }

/**
 * Automation rule matching LIVE events and triggering an action.
 */
data class StudioRule(
    val id: Long,
    val name: String,
    val type: EventType,
    val condition: RuleCondition,
    val value: String,
    val action: RuleAction,
    val enabled: Boolean = true
) {
    /** Returns true when this enabled rule matches the given event. */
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
