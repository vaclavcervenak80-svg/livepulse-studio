package sk.livepulse.studio

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

private const val KEY_SCHEMA = "schema"
private const val KEY_TTS = "tts"
private const val KEY_COMMENTS = "comments"
private const val KEY_FOLLOWS = "follows"
private const val KEY_SHARES = "shares"
private const val KEY_BIG_GIFTS = "bigGifts"
private const val KEY_GIFT_THRESHOLD = "giftThreshold"
private const val KEY_SPEED = "speed"
private const val KEY_PITCH = "pitch"
private const val KEY_SOUNDS_ENABLED = "soundsEnabled"
private const val KEY_TTS_ENABLED = "ttsEnabled"
private const val KEY_SOUND_MASK = "soundMask"
private const val KEY_SOUND_VOLUME = "soundVolume"
private const val KEY_READ_MODE = "readMode"
private const val KEY_GIFT_SOUND_VOLUME = "giftSoundVolume"
private const val KEY_GIFT_FALLBACK_ENABLED = "giftFallbackEnabled"
private const val KEY_GIFT_MAX_CONCURRENT = "giftMaxConcurrent"
private const val KEY_GIFT_COOLDOWN_SECONDS = "giftCooldownSeconds"
private const val KEY_GIFT_SOUNDS = "giftSounds"
private const val KEY_LIVE = "live"
private const val KEY_USERNAME = "username"
private const val KEY_ENABLED = "enabled"
private const val KEY_EVENTS = "events"
private const val KEY_ID = "id"
private const val KEY_TYPE = "type"
private const val KEY_USER = "user"
private const val KEY_TEXT = "text"
private const val KEY_AMOUNT = "amount"
private const val KEY_TIME = "time"
private const val KEY_READ = "read"
private const val KEY_MESSAGE_ID = "messageId"
private const val KEY_DISPLAY_NAME = "displayName"
private const val KEY_AVATAR_URL = "avatarUrl"
private const val KEY_SOURCE = "source"
private const val KEY_UNIQUE_ID = "uniqueId"
private const val KEY_GIFT_ID = "giftId"
private const val KEY_GIFT_NAME = "giftName"
private const val KEY_COMBO_COUNT = "comboCount"
private const val KEY_RULES = "rules"
private const val KEY_NAME = "name"
private const val KEY_CONDITION = "condition"
private const val KEY_VALUE = "value"
private const val KEY_ACTION = "action"
private const val KEY_GOALS = "goals"
private const val KEY_TARGET = "target"
private const val KEY_PROGRESS = "progress"
private const val KEY_COMPLETED = "completed"
private const val KEY_SCORES = "scores"
private const val KEY_HISTORY = "history"

/**
 * Complete persistent application state, settings and LIVE history.
 */
data class StudioData(
    val events: MutableList<PulseEvent> = mutableListOf(),
    val rules: MutableList<StudioRule> = mutableListOf(),
    val goals: MutableList<StudioGoal> = mutableListOf(),
    val scores: MutableMap<String, Int> = mutableMapOf(),
    var settings: TtsSettings = TtsSettings(),
    var ttsEnabled: Boolean = true,
    var soundsEnabled: Boolean = true,
    var soundMask: Int = ALL_SOUND_MASK,
    var soundVolume: Int = 70,
    var readMode: String = StudioDataCodec.READ_MODE_NATURAL,
    var liveUsername: String = "",
    var liveEnabled: Boolean = false,
    val giftSounds: MutableList<GiftSoundSetting> =
        GiftSoundCatalog.defaults.map { it.copy() }.toMutableList(),
    var giftSoundVolume: Int = 70,
    var giftFallbackEnabled: Boolean = false,
    var giftMaxConcurrent: Int = 1,
    var giftCooldownSeconds: Int = 1,
    var liveState: LiveConnectionState = LiveConnectionState.OFFLINE,
    var liveStatusMessage: String = "",
    val history: MutableList<String> = mutableListOf()
) {
    /**
     * Shared constants for stored studio data.
     */
    companion object {
        const val ALL_SOUND_MASK = (1 shl 5) - 1
    }
}

private object StudioDataEncoder {
    fun encode(data: StudioData): String {
        return try {
            val root = JSONObject()
            root.put(KEY_SCHEMA, StudioDataCodec.SCHEMA_VERSION)
                .put(KEY_TTS, encodeTts(data.settings))
                .put(KEY_SOUNDS_ENABLED, data.soundsEnabled)
                .put(KEY_TTS_ENABLED, data.ttsEnabled)
                .put(KEY_SOUND_MASK, data.soundMask)
                .put(KEY_SOUND_VOLUME, data.soundVolume)
                .put(KEY_READ_MODE, StudioDataCodec.safeReadMode(data.readMode))
                .put(KEY_GIFT_SOUND_VOLUME, data.giftSoundVolume)
                .put(KEY_GIFT_FALLBACK_ENABLED, data.giftFallbackEnabled)
                .put(KEY_GIFT_MAX_CONCURRENT, data.giftMaxConcurrent.coerceIn(1, 3))
                .put(KEY_GIFT_COOLDOWN_SECONDS, data.giftCooldownSeconds.coerceIn(0, 10))
                .put(KEY_GIFT_SOUNDS, encodeGiftSounds(data.giftSounds))
                .put(KEY_LIVE, encodeLive(data.liveUsername, data.liveEnabled))
                .put(KEY_EVENTS, encodeEvents(data.events))
                .put(KEY_RULES, encodeRules(data.rules))
                .put(KEY_GOALS, encodeGoals(data.goals))
                .put(KEY_SCORES, encodeScores(data.scores))
                .put(KEY_HISTORY, encodeHistory(data.history))
            root.toString()
        } catch (_: Exception) {
            "{}"
        }
    }

    private fun encodeTts(settings: TtsSettings): JSONObject = JSONObject()
        .put(KEY_COMMENTS, settings.comments)
        .put(KEY_FOLLOWS, settings.follows)
        .put(KEY_SHARES, settings.shares)
        .put(KEY_BIG_GIFTS, settings.bigGifts)
        .put(KEY_GIFT_THRESHOLD, settings.giftThreshold)
        .put(KEY_SPEED, settings.speed.toDouble())
        .put(KEY_PITCH, settings.pitch.toDouble())

    private fun encodeLive(username: String, enabled: Boolean): JSONObject = JSONObject()
        .put(KEY_USERNAME, username.take(StudioDataCodec.MAX_USERNAME))
        .put(KEY_ENABLED, enabled)

    private fun encodeGiftSounds(giftSounds: List<GiftSoundSetting>): JSONArray = JSONArray().apply {
        giftSounds.take(StudioDataCodec.MAX_GIFT_SOUNDS).forEach { gift ->
            put(
                JSONObject()
                    .put(KEY_GIFT_ID, gift.giftId.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_GIFT_NAME, gift.giftName.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_ENABLED, gift.enabled)
                    .put("soundId", gift.soundId.name)
            )
        }
    }

    private fun encodeEvents(events: List<PulseEvent>): JSONArray = JSONArray().apply {
        events.take(StudioDataCodec.MAX_EVENTS).forEach { event ->
            put(
                JSONObject()
                    .put(KEY_ID, event.id)
                    .put(KEY_TYPE, event.type.name)
                    .put(KEY_USER, event.user.take(StudioDataCodec.MAX_USERNAME))
                    .put(KEY_TEXT, event.text.take(StudioDataCodec.MAX_TEXT))
                    .put(KEY_AMOUNT, event.amount.coerceAtLeast(0))
                    .put(KEY_TIME, event.time)
                    .put(KEY_READ, event.read)
                    .put(KEY_MESSAGE_ID, event.messageId.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_DISPLAY_NAME, event.displayName.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_AVATAR_URL, event.avatarUrl.take(StudioDataCodec.MAX_URL))
                    .put(KEY_SOURCE, event.source.take(40))
                    .put(KEY_UNIQUE_ID, event.uniqueId.take(StudioDataCodec.MAX_USERNAME))
                    .put(KEY_GIFT_ID, event.giftId.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_GIFT_NAME, event.giftName.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_COMBO_COUNT, event.comboCount.coerceIn(1, 10_000))
            )
        }
    }

    private fun encodeRules(rules: List<StudioRule>): JSONArray = JSONArray().apply {
        rules.take(StudioDataCodec.MAX_RULES).forEach { rule ->
            put(
                JSONObject()
                    .put(KEY_ID, rule.id)
                    .put(KEY_NAME, rule.name.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_TYPE, rule.type.name)
                    .put(KEY_CONDITION, rule.condition.name)
                    .put(KEY_VALUE, rule.value.take(StudioDataCodec.MAX_TEXT))
                    .put(KEY_ACTION, rule.action.name)
                    .put(KEY_ENABLED, rule.enabled)
            )
        }
    }

    private fun encodeGoals(goals: List<StudioGoal>): JSONArray = JSONArray().apply {
        goals.take(StudioDataCodec.MAX_GOALS).forEach { goal ->
            put(
                JSONObject()
                    .put(KEY_ID, goal.id)
                    .put(KEY_NAME, goal.name.take(StudioDataCodec.MAX_NAME))
                    .put(KEY_TYPE, goal.type.name)
                    .put(KEY_TARGET, goal.target.coerceIn(1, 1_000_000))
                    .put(KEY_PROGRESS, goal.progress.coerceAtLeast(0))
                    .put(KEY_COMPLETED, goal.completed)
            )
        }
    }

    private fun encodeScores(scores: Map<String, Int>): JSONObject = JSONObject().apply {
        scores.entries.take(StudioDataCodec.MAX_SCORES).forEach { (name, points) ->
            if (name.isNotBlank()) put(name.take(StudioDataCodec.MAX_USERNAME), points.coerceAtLeast(0))
        }
    }

    private fun encodeHistory(history: List<String>): JSONArray = JSONArray().apply {
        history.take(StudioDataCodec.MAX_HISTORY).forEach { put(it.take(StudioDataCodec.MAX_TEXT)) }
    }
}

/**
 * JSON codec that safely encodes and decodes all persistent studio data.
 */
object StudioDataCodec {
    const val SCHEMA_VERSION = 2
    const val MAX_EVENTS = 300
    const val MAX_RULES = 100
    const val MAX_GOALS = 100
    const val MAX_HISTORY = 100
    const val MAX_SCORES = 200
    const val MAX_GIFT_SOUNDS = 100
    const val MAX_TEXT = 500
    const val MAX_NAME = 120
    const val MAX_USERNAME = 64
    const val MAX_URL = 500
    const val READ_MODE_NATURAL = "Prirodzený"
    const val READ_MODE_BRIEF = "Stručný"
    const val READ_MODE_SLOW = "Pomaly"
    private val allowedReadModes = setOf(READ_MODE_NATURAL, READ_MODE_BRIEF, READ_MODE_SLOW)

    /**
     * Result of decoding persisted data with corruption indication.
     */
    data class DecodeResult(val data: StudioData, val corrupted: Boolean)

    /**
     * Encodes studio data to a bounded JSON string.
     */
    fun encode(data: StudioData): String = StudioDataEncoder.encode(data)

    /**
     * Decodes persisted data, returning empty data on corruption.
     */
    fun decode(raw: String?): StudioData = decodeResult(raw).data

    /**
     * Decodes persisted data and reports whether the stored payload was corrupted.
     */
    fun decodeResult(raw: String?): DecodeResult {
        if (raw.isNullOrBlank()) return DecodeResult(StudioData(), corrupted = false)
        val root = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return DecodeResult(StudioData(), corrupted = true)
        }
        return try {
            DecodeResult(decodeRoot(root), corrupted = false)
        } catch (_: Exception) {
            DecodeResult(StudioData(), corrupted = true)
        }
    }

    private fun decodeRoot(root: JSONObject): StudioData {
        val data = StudioData()
        val schema = root.optInt(KEY_SCHEMA, 0)
        val legacySchema = schema < SCHEMA_VERSION

        val tts = root.optJSONObject(KEY_TTS) ?: JSONObject()
        data.settings = TtsSettings(
            comments = tts.optBoolean(KEY_COMMENTS, true),
            follows = tts.optBoolean(KEY_FOLLOWS, true),
            shares = tts.optBoolean(KEY_SHARES, true),
            bigGifts = tts.optBoolean(KEY_BIG_GIFTS, true),
            giftThreshold = tts.optInt(KEY_GIFT_THRESHOLD, 100).coerceIn(1, 100_000),
            speed = finiteFloat(tts.optDouble(KEY_SPEED, 1.0), 1f).coerceIn(0.5f, 2f),
            pitch = finiteFloat(tts.optDouble(KEY_PITCH, 1.0), 1f).coerceIn(0.5f, 2f)
        )
        data.soundsEnabled = root.optBoolean(KEY_SOUNDS_ENABLED, true)
        data.ttsEnabled = root.optBoolean(KEY_TTS_ENABLED, true)
        data.soundMask = root.optInt(KEY_SOUND_MASK, StudioData.ALL_SOUND_MASK) and StudioData.ALL_SOUND_MASK
        data.soundVolume = root.optInt(KEY_SOUND_VOLUME, 70).coerceIn(0, 100)
        data.readMode = safeReadMode(root.optString(KEY_READ_MODE, READ_MODE_NATURAL))
        data.giftSoundVolume = root.optInt(KEY_GIFT_SOUND_VOLUME, 70).coerceIn(0, 100)
        data.giftFallbackEnabled = root.optBoolean(KEY_GIFT_FALLBACK_ENABLED, false)
        data.giftMaxConcurrent = root.optInt(KEY_GIFT_MAX_CONCURRENT, 1).coerceIn(1, 3)
        data.giftCooldownSeconds = root.optInt(KEY_GIFT_COOLDOWN_SECONDS, 1).coerceIn(0, 10)

        val live = root.optJSONObject(KEY_LIVE) ?: JSONObject()
        val storedUsername = live.optString(KEY_USERNAME, "").trim().take(MAX_USERNAME)
        data.liveUsername = TikTokUsernameParser.parse(storedUsername) ?: storedUsername
        data.liveEnabled = live.optBoolean(KEY_ENABLED, false) && data.liveUsername.isNotBlank()

        decodeGiftSounds(root.optJSONArray(KEY_GIFT_SOUNDS), data.giftSounds)
        if (!legacySchema) {
            decodeEvents(root.optJSONArray(KEY_EVENTS), data.events)
            decodeHistory(root.optJSONArray(KEY_HISTORY), data.history)
        }
        decodeRules(root.optJSONArray(KEY_RULES), data.rules)
        decodeGoals(root.optJSONArray(KEY_GOALS), data.goals)
        decodeScores(root.optJSONObject(KEY_SCORES), data.scores)
        return data
    }

    private fun decodeEvents(array: JSONArray?, into: MutableList<PulseEvent>) {
        decodeArrayItems(array, MAX_EVENTS, into) { parseStoredEvent(it) }
    }

    private fun decodeRules(array: JSONArray?, into: MutableList<StudioRule>) {
        decodeArrayItems(array, MAX_RULES, into) { parseStoredRule(it) }
    }

    private fun decodeGoals(array: JSONArray?, into: MutableList<StudioGoal>) {
        decodeArrayItems(array, MAX_GOALS, into) { parseStoredGoal(it) }
    }

    /** Returns the stored read mode when valid, otherwise the natural default. */
    internal fun safeReadMode(value: String): String =
        if (value in allowedReadModes) value else READ_MODE_NATURAL
}

private fun decodeGiftSounds(array: JSONArray?, into: MutableList<GiftSoundSetting>) {
    if (array == null) return
    val parsed = mutableListOf<GiftSoundSetting>()
    val count = minOf(array.length(), StudioDataCodec.MAX_GIFT_SOUNDS * 2)
    for (i in 0 until count) {
        val item = array.optJSONObject(i) ?: continue
        val giftId = item.optString(KEY_GIFT_ID, "").trim().take(StudioDataCodec.MAX_NAME)
        val giftName = item.optString(KEY_GIFT_NAME, "").trim().take(StudioDataCodec.MAX_NAME)
        if (giftId.isBlank() && giftName.isBlank()) continue
        val soundId = GiftSoundId.fromStored(item.optString("soundId", "")) ?: continue
        parsed.add(
            GiftSoundSetting(
                giftId = giftId,
                giftName = giftName,
                enabled = item.optBoolean(KEY_ENABLED, true),
                soundId = soundId
            )
        )
        if (parsed.size >= StudioDataCodec.MAX_GIFT_SOUNDS) break
    }
    if (parsed.isNotEmpty()) {
        into.clear()
        into.addAll(parsed)
    }
}

private fun decodeScores(source: JSONObject?, into: MutableMap<String, Int>) {
    if (source == null) return
    val keys = source.keys()
    var count = 0
    while (keys.hasNext() && count < StudioDataCodec.MAX_SCORES) {
        val key = keys.next()
        val name = key.trim().take(StudioDataCodec.MAX_USERNAME)
        if (name.isBlank()) continue
        into[name] = source.optInt(key, 0).coerceAtLeast(0)
        count++
    }
}

private fun decodeHistory(array: JSONArray?, into: MutableList<String>) {
    if (array == null) return
    val limit = minOf(array.length(), StudioDataCodec.MAX_HISTORY * 2)
    for (i in 0 until limit) {
        if (into.size >= StudioDataCodec.MAX_HISTORY) break
        val line = array.optString(i, "").trim().take(StudioDataCodec.MAX_TEXT)
        if (line.isNotBlank()) into.add(line)
    }
}

private fun <T> decodeArrayItems(
    array: JSONArray?,
    maxItems: Int,
    into: MutableList<T>,
    parse: (JSONObject) -> T?
) {
    if (array == null) return
    val limit = minOf(array.length(), maxItems * 2)
    for (i in 0 until limit) {
        if (into.size >= maxItems) break
        val item = array.optJSONObject(i) ?: continue
        val parsed = try {
            parse(item)
        } catch (_: Exception) {
            null
        }
        if (parsed != null) into.add(parsed)
    }
}

private fun parseStoredEvent(item: JSONObject): PulseEvent? {
    val source = item.optString(KEY_SOURCE, LIVE_SOURCE).trim().take(40)
    if (source.isNotBlank() && !source.equals(LIVE_SOURCE, ignoreCase = true)) return null
    val event = PulseEvent(
        id = item.optLong(KEY_ID, 0L),
        type = EventType.valueOf(item.getString(KEY_TYPE)),
        user = item.optString(KEY_USER, "").take(StudioDataCodec.MAX_USERNAME),
        text = item.optString(KEY_TEXT, "").take(StudioDataCodec.MAX_TEXT),
        amount = item.optInt(KEY_AMOUNT, 0).coerceAtLeast(0),
        time = item.optLong(KEY_TIME, System.currentTimeMillis()),
        read = item.optBoolean(KEY_READ, false),
        messageId = item.optString(KEY_MESSAGE_ID, "").take(StudioDataCodec.MAX_NAME),
        displayName = item.optString(KEY_DISPLAY_NAME, "").take(StudioDataCodec.MAX_NAME),
        avatarUrl = item.optString(KEY_AVATAR_URL, "").take(StudioDataCodec.MAX_URL),
        source = LIVE_SOURCE,
        uniqueId = item.optString(KEY_UNIQUE_ID, "").take(StudioDataCodec.MAX_USERNAME),
        giftId = item.optString(KEY_GIFT_ID, "").take(StudioDataCodec.MAX_NAME),
        giftName = item.optString(KEY_GIFT_NAME, "").take(StudioDataCodec.MAX_NAME),
        comboCount = item.optInt(KEY_COMBO_COUNT, 1).coerceIn(1, 10_000)
    )
    return event.takeIf { it.user.isNotBlank() }
}

private fun parseStoredRule(item: JSONObject): StudioRule? {
    val name = item.optString(KEY_NAME, "").trim().take(StudioDataCodec.MAX_NAME)
    if (name.isBlank()) return null
    return StudioRule(
        id = item.optLong(KEY_ID, 0L),
        name = name,
        type = EventType.valueOf(item.getString(KEY_TYPE)),
        condition = RuleCondition.valueOf(item.getString(KEY_CONDITION)),
        value = item.optString(KEY_VALUE, "").take(StudioDataCodec.MAX_TEXT),
        action = RuleAction.valueOf(item.getString(KEY_ACTION)),
        enabled = item.optBoolean(KEY_ENABLED, true)
    )
}

private fun parseStoredGoal(item: JSONObject): StudioGoal? {
    val name = item.optString(KEY_NAME, "").trim().take(StudioDataCodec.MAX_NAME)
    val target = item.getInt(KEY_TARGET).coerceIn(1, 1_000_000)
    if (name.isBlank()) return null
    val progress = item.optInt(KEY_PROGRESS, 0).coerceIn(0, target)
    return StudioGoal(
        id = item.optLong(KEY_ID, 0L),
        name = name,
        type = GoalType.valueOf(item.getString(KEY_TYPE)),
        target = target,
        progress = progress,
        completed = progress >= target || item.optBoolean(KEY_COMPLETED, false)
    )
}

private fun finiteFloat(value: Double, fallback: Float): Float {
    if (!value.isFinite() || value <= 0.0) return fallback
    return value.toFloat()
}

/**
 * SharedPreferences-backed persistence for [StudioData].
 */
class PreferenceStore(context: Context) {
    private val appContext = context.applicationContext ?: context
    private val preferences = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /**
     * Loads saved studio data and removes corrupted payloads automatically.
     */
    fun load(): StudioData {
        return try {
            val raw = preferences.getString(KEY_DATA, null)
            val result = StudioDataCodec.decodeResult(raw)
            if (result.corrupted) {
                runCatching { preferences.edit().remove(KEY_DATA).apply() }
            }
            result.data
        } catch (_: Exception) {
            runCatching { preferences.edit().remove(KEY_DATA).apply() }
            StudioData()
        }
    }

    /**
     * Saves studio data as bounded JSON and returns true on success.
     */
    fun save(data: StudioData): Boolean {
        return try {
            val encoded = StudioDataCodec.encode(data)
            preferences.edit().putString(KEY_DATA, encoded).apply()
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Clears all current and legacy persisted preferences.
     */
    fun reset() {
        try {
            preferences.edit().clear().apply()
        } catch (_: Exception) {
            runCatching { preferences.edit().clear().apply() }
        }
        runCatching { appContext.deleteSharedPreferences(LEGACY_SECURE_PREFS) }
        runCatching {
            appContext.getSharedPreferences(LEGACY_SECURE_PREFS, Context.MODE_PRIVATE)
                .edit().clear().commit()
        }
    }

    /**
     * Preference storage names shared with tests and legacy migration.
     */
    companion object {
        const val PREFS_NAME = "livepulse-studio"
        const val KEY_DATA = "data"
        const val LEGACY_SECURE_PREFS = "livepulse-secure"
    }
}
