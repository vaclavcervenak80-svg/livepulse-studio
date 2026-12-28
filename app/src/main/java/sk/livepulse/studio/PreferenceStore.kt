package sk.livepulse.studio

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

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
    companion object {
        const val ALL_SOUND_MASK = (1 shl 5) - 1
    }
}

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

    data class DecodeResult(val data: StudioData, val corrupted: Boolean)

    fun encode(data: StudioData): String {
        return try {
            val root = JSONObject()
            val tts = JSONObject()
                .put("comments", data.settings.comments)
                .put("follows", data.settings.follows)
                .put("shares", data.settings.shares)
                .put("bigGifts", data.settings.bigGifts)
                .put("giftThreshold", data.settings.giftThreshold)
                .put("speed", data.settings.speed.toDouble())
                .put("pitch", data.settings.pitch.toDouble())
            root.put("schema", SCHEMA_VERSION)
                .put("tts", tts)
                .put("soundsEnabled", data.soundsEnabled)
                .put("ttsEnabled", data.ttsEnabled)
                .put("soundMask", data.soundMask)
                .put("soundVolume", data.soundVolume)
                .put("readMode", safeReadMode(data.readMode))
                .put("giftSoundVolume", data.giftSoundVolume)
                .put("giftFallbackEnabled", data.giftFallbackEnabled)
                .put("giftMaxConcurrent", data.giftMaxConcurrent.coerceIn(1, 3))
                .put("giftCooldownSeconds", data.giftCooldownSeconds.coerceIn(0, 10))
                .put("giftSounds", JSONArray().apply {
                    data.giftSounds.take(MAX_GIFT_SOUNDS).forEach { gift ->
                        put(
                            JSONObject()
                                .put("giftId", gift.giftId.take(MAX_NAME))
                                .put("giftName", gift.giftName.take(MAX_NAME))
                                .put("enabled", gift.enabled)
                                .put("soundId", gift.soundId.name)
                        )
                    }
                })
                .put(
                    "live",
                    JSONObject()
                        .put("username", data.liveUsername.take(MAX_USERNAME))
                        .put("enabled", data.liveEnabled)
                )
                .put("events", JSONArray().apply {
                    data.events.take(MAX_EVENTS).forEach { event ->
                        put(
                            JSONObject()
                                .put("id", event.id)
                                .put("type", event.type.name)
                                .put("user", event.user.take(MAX_USERNAME))
                                .put("text", event.text.take(MAX_TEXT))
                                .put("amount", event.amount.coerceAtLeast(0))
                                .put("time", event.time)
                                .put("read", event.read)
                                .put("messageId", event.messageId.take(MAX_NAME))
                                .put("displayName", event.displayName.take(MAX_NAME))
                                .put("avatarUrl", event.avatarUrl.take(MAX_URL))
                                .put("source", event.source.take(40))
                                .put("uniqueId", event.uniqueId.take(MAX_USERNAME))
                                .put("giftId", event.giftId.take(MAX_NAME))
                                .put("giftName", event.giftName.take(MAX_NAME))
                                .put("comboCount", event.comboCount.coerceIn(1, 10_000))
                        )
                    }
                })
                .put("rules", JSONArray().apply {
                    data.rules.take(MAX_RULES).forEach { rule ->
                        put(
                            JSONObject()
                                .put("id", rule.id)
                                .put("name", rule.name.take(MAX_NAME))
                                .put("type", rule.type.name)
                                .put("condition", rule.condition.name)
                                .put("value", rule.value.take(MAX_TEXT))
                                .put("action", rule.action.name)
                                .put("enabled", rule.enabled)
                        )
                    }
                })
                .put("goals", JSONArray().apply {
                    data.goals.take(MAX_GOALS).forEach { goal ->
                        put(
                            JSONObject()
                                .put("id", goal.id)
                                .put("name", goal.name.take(MAX_NAME))
                                .put("type", goal.type.name)
                                .put("target", goal.target.coerceIn(1, 1_000_000))
                                .put("progress", goal.progress.coerceAtLeast(0))
                                .put("completed", goal.completed)
                        )
                    }
                })
                .put("scores", JSONObject().apply {
                    data.scores.entries.take(MAX_SCORES).forEach { (name, points) ->
                        if (name.isNotBlank()) put(name.take(MAX_USERNAME), points.coerceAtLeast(0))
                    }
                })
                .put("history", JSONArray().apply {
                    data.history.take(MAX_HISTORY).forEach { put(it.take(MAX_TEXT)) }
                })
            root.toString()
        } catch (_: Exception) {
            "{}"
        }
    }

    fun decode(raw: String?): StudioData = decodeResult(raw).data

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
        val schema = root.optInt("schema", 0)
        val legacySchema = schema < SCHEMA_VERSION

        val tts = root.optJSONObject("tts") ?: JSONObject()
        data.settings = TtsSettings(
            comments = tts.optBoolean("comments", true),
            follows = tts.optBoolean("follows", true),
            shares = tts.optBoolean("shares", true),
            bigGifts = tts.optBoolean("bigGifts", true),
            giftThreshold = tts.optInt("giftThreshold", 100).coerceIn(1, 100_000),
            speed = finiteFloat(tts.optDouble("speed", 1.0), 1f).coerceIn(0.5f, 2f),
            pitch = finiteFloat(tts.optDouble("pitch", 1.0), 1f).coerceIn(0.5f, 2f)
        )
        data.soundsEnabled = root.optBoolean("soundsEnabled", true)
        data.ttsEnabled = root.optBoolean("ttsEnabled", true)
        data.soundMask = root.optInt("soundMask", StudioData.ALL_SOUND_MASK) and StudioData.ALL_SOUND_MASK
        data.soundVolume = root.optInt("soundVolume", 70).coerceIn(0, 100)
        data.readMode = safeReadMode(root.optString("readMode", READ_MODE_NATURAL))
        data.giftSoundVolume = root.optInt("giftSoundVolume", 70).coerceIn(0, 100)
        data.giftFallbackEnabled = root.optBoolean("giftFallbackEnabled", false)
        data.giftMaxConcurrent = root.optInt("giftMaxConcurrent", 1).coerceIn(1, 3)
        data.giftCooldownSeconds = root.optInt("giftCooldownSeconds", 1).coerceIn(0, 10)

        val live = root.optJSONObject("live") ?: JSONObject()
        val storedUsername = live.optString("username", "").trim().take(MAX_USERNAME)
        data.liveUsername = TikTokUsernameParser.parse(storedUsername) ?: storedUsername
        data.liveEnabled = live.optBoolean("enabled", false) && data.liveUsername.isNotBlank()

        decodeGiftSounds(root.optJSONArray("giftSounds"), data.giftSounds)
        if (!legacySchema) {
            decodeEvents(root.optJSONArray("events"), data.events)
            decodeHistory(root.optJSONArray("history"), data.history)
        }
        decodeRules(root.optJSONArray("rules"), data.rules)
        decodeGoals(root.optJSONArray("goals"), data.goals)
        decodeScores(root.optJSONObject("scores"), data.scores)
        return data
    }

    private fun decodeGiftSounds(array: JSONArray?, into: MutableList<GiftSoundSetting>) {
        if (array == null) return
        val parsed = mutableListOf<GiftSoundSetting>()
        val count = minOf(array.length(), MAX_GIFT_SOUNDS * 2)
        for (i in 0 until count) {
            val item = array.optJSONObject(i) ?: continue
            val giftId = item.optString("giftId", "").trim().take(MAX_NAME)
            val giftName = item.optString("giftName", "").trim().take(MAX_NAME)
            if (giftId.isBlank() && giftName.isBlank()) continue
            val soundId = GiftSoundId.fromStored(item.optString("soundId", "")) ?: continue
            parsed.add(
                GiftSoundSetting(
                    giftId = giftId,
                    giftName = giftName,
                    enabled = item.optBoolean("enabled", true),
                    soundId = soundId
                )
            )
            if (parsed.size >= MAX_GIFT_SOUNDS) break
        }
        if (parsed.isNotEmpty()) {
            into.clear()
            into.addAll(parsed)
        }
    }

    private fun decodeEvents(array: JSONArray?, into: MutableList<PulseEvent>) {
        if (array == null) return
        val limit = minOf(array.length(), MAX_EVENTS * 2)
        for (i in 0 until limit) {
            if (into.size >= MAX_EVENTS) break
            try {
                val item = array.getJSONObject(i)
                val source = item.optString("source", "LIVE").trim().take(40)
                if (source.isNotBlank() && !source.equals("LIVE", ignoreCase = true)) continue
                val type = EventType.valueOf(item.getString("type"))
                val event = PulseEvent(
                    id = item.optLong("id", 0L),
                    type = type,
                    user = item.optString("user", "").take(MAX_USERNAME),
                    text = item.optString("text", "").take(MAX_TEXT),
                    amount = item.optInt("amount", 0).coerceAtLeast(0),
                    time = item.optLong("time", System.currentTimeMillis()),
                    read = item.optBoolean("read", false),
                    messageId = item.optString("messageId", "").take(MAX_NAME),
                    displayName = item.optString("displayName", "").take(MAX_NAME),
                    avatarUrl = item.optString("avatarUrl", "").take(MAX_URL),
                    source = "LIVE",
                    uniqueId = item.optString("uniqueId", "").take(MAX_USERNAME),
                    giftId = item.optString("giftId", "").take(MAX_NAME),
                    giftName = item.optString("giftName", "").take(MAX_NAME),
                    comboCount = item.optInt("comboCount", 1).coerceIn(1, 10_000)
                )
                if (event.user.isNotBlank()) into.add(event)
            } catch (_: Exception) {
                // Skip malformed event without discarding the rest of the saved data.
            }
        }
    }

    private fun decodeRules(array: JSONArray?, into: MutableList<StudioRule>) {
        if (array == null) return
        val limit = minOf(array.length(), MAX_RULES * 2)
        for (i in 0 until limit) {
            if (into.size >= MAX_RULES) break
            try {
                val item = array.getJSONObject(i)
                val name = item.optString("name", "").trim().take(MAX_NAME)
                if (name.isBlank()) continue
                into.add(
                    StudioRule(
                        id = item.optLong("id", 0L),
                        name = name,
                        type = EventType.valueOf(item.getString("type")),
                        condition = RuleCondition.valueOf(item.getString("condition")),
                        value = item.optString("value", "").take(MAX_TEXT),
                        action = RuleAction.valueOf(item.getString("action")),
                        enabled = item.optBoolean("enabled", true)
                    )
                )
            } catch (_: Exception) {
                // Skip malformed rule.
            }
        }
    }

    private fun decodeGoals(array: JSONArray?, into: MutableList<StudioGoal>) {
        if (array == null) return
        val limit = minOf(array.length(), MAX_GOALS * 2)
        for (i in 0 until limit) {
            if (into.size >= MAX_GOALS) break
            try {
                val item = array.getJSONObject(i)
                val name = item.optString("name", "").trim().take(MAX_NAME)
                val target = item.getInt("target").coerceIn(1, 1_000_000)
                if (name.isBlank()) continue
                val progress = item.optInt("progress", 0).coerceIn(0, target)
                into.add(
                    StudioGoal(
                        id = item.optLong("id", 0L),
                        name = name,
                        type = GoalType.valueOf(item.getString("type")),
                        target = target,
                        progress = progress,
                        completed = progress >= target || item.optBoolean("completed", false)
                    )
                )
            } catch (_: Exception) {
                // Skip malformed goal.
            }
        }
    }

    private fun decodeScores(source: JSONObject?, into: MutableMap<String, Int>) {
        if (source == null) return
        val keys = source.keys()
        var count = 0
        while (keys.hasNext() && count < MAX_SCORES) {
            val key = keys.next()
            val name = key.trim().take(MAX_USERNAME)
            if (name.isBlank()) continue
            into[name] = source.optInt(key, 0).coerceAtLeast(0)
            count++
        }
    }

    private fun decodeHistory(array: JSONArray?, into: MutableList<String>) {
        if (array == null) return
        val limit = minOf(array.length(), MAX_HISTORY * 2)
        for (i in 0 until limit) {
            if (into.size >= MAX_HISTORY) break
            val line = array.optString(i, "").trim().take(MAX_TEXT)
            if (line.isNotBlank()) into.add(line)
        }
    }

    private fun finiteFloat(value: Double, fallback: Float): Float {
        if (!value.isFinite() || value <= 0.0) return fallback
        return value.toFloat()
    }

    private fun safeReadMode(value: String): String =
        if (value in allowedReadModes) value else READ_MODE_NATURAL
}

class PreferenceStore(context: Context) {
    private val appContext = context.applicationContext ?: context
    private val preferences = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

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

    fun save(data: StudioData): Boolean {
        return try {
            val encoded = StudioDataCodec.encode(data)
            preferences.edit().putString(KEY_DATA, encoded).apply()
            true
        } catch (_: Exception) {
            false
        }
    }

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

    companion object {
        const val PREFS_NAME = "livepulse-studio"
        const val KEY_DATA = "data"
        const val LEGACY_SECURE_PREFS = "livepulse-secure"
    }
}
