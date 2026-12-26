package sk.livepulse.studio

import android.content.Context
import android.util.Log
import org.json.JSONException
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
    var soundMask: Int = 31,
    var soundVolume: Int = 70,
    var simulatorRunning: Boolean = false,
    var simulatorIntervalSeconds: Int = 3,
    var readMode: String = "Prirodzený",
    var liveConfig: LiveConfig = LiveConfig(),
    var liveUsername: String = "",
    var liveEnabled: Boolean = false,
    val giftSounds: MutableList<GiftSoundSetting> =
        GiftSoundCatalog.defaults.map { it }.toMutableList(),
    var giftSoundVolume: Int = 70,
    var giftFallbackEnabled: Boolean = false,
    var giftMaxConcurrent: Int = 1,
    var giftCooldownSeconds: Int = 1,
    var liveState: LiveConnectionState = LiveConnectionState.OFFLINE,
    var liveStatusMessage: String = "",
    val history: MutableList<String> = mutableListOf()
)

class PreferenceStore(context: Context) {
    private val preferences = context.getSharedPreferences("livepulse-studio", Context.MODE_PRIVATE)

    fun load(): StudioData {
        val root = try {
            JSONObject(preferences.getString("data", "{}") ?: "{}")
        } catch (exception: JSONException) {
            Log.e("LivePulseStudio", "Uložené dáta sa nedajú načítať; použijú sa predvolené hodnoty.", exception)
            JSONObject()
        }
        val data = StudioData()
        val tts = root.optJSONObject("tts") ?: JSONObject()
        data.settings = TtsSettings(
            comments = tts.optBoolean("comments", true),
            follows = tts.optBoolean("follows", true),
            shares = tts.optBoolean("shares", true),
            bigGifts = tts.optBoolean("bigGifts", true),
            giftThreshold = tts.optInt("giftThreshold", 100).coerceAtLeast(1),
            speed = tts.optDouble("speed", 1.0).toFloat().coerceIn(0.5f, 2f),
            pitch = tts.optDouble("pitch", 1.0).toFloat().coerceIn(0.5f, 2f)
        )
        data.soundsEnabled = root.optBoolean("soundsEnabled", true)
        data.ttsEnabled = root.optBoolean("ttsEnabled", true)
        data.soundMask = root.optInt("soundMask", 31)
        data.soundVolume = root.optInt("soundVolume", 70).coerceIn(0, 100)
        data.simulatorRunning = root.optBoolean("simulatorRunning", false)
        data.simulatorIntervalSeconds = root.optInt("simulatorIntervalSeconds", 3).coerceIn(1, 30)
        data.readMode = root.optString("readMode", "Prirodzený")
        val live = root.optJSONObject("live") ?: JSONObject()
        data.liveConfig = LiveConfig(
            connectorUrl = live.optString("connectorUrl", ""),
            username = live.optString("username", "")
        )
        data.liveUsername = data.liveConfig.username
        data.liveEnabled = live.optBoolean("enabled", false)
        data.giftSoundVolume = root.optInt("giftSoundVolume", 70).coerceIn(0, 100)
        data.giftFallbackEnabled = root.optBoolean("giftFallbackEnabled", false)
        data.giftMaxConcurrent = root.optInt("giftMaxConcurrent", 1).coerceIn(1, 3)
        data.giftCooldownSeconds = root.optInt("giftCooldownSeconds", 1).coerceIn(0, 10)
        val giftArray = root.optJSONArray("giftSounds")
        if (giftArray != null) {
            data.giftSounds.clear()
            for (i in 0 until giftArray.length()) {
                try {
                    val item = giftArray.getJSONObject(i)
                    val soundId = GiftSoundId.valueOf(item.getString("soundId"))
                    data.giftSounds.add(GiftSoundSetting(
                        item.getString("giftId"), item.getString("giftName"),
                        item.optBoolean("enabled", true), soundId))
                } catch (_: JSONException) {
                } catch (_: IllegalArgumentException) {
                }
            }
            if (data.giftSounds.isEmpty()) data.giftSounds.addAll(GiftSoundCatalog.defaults)
        }
        readEvents(root.optJSONArray("events"), data.events)
        readRules(root.optJSONArray("rules"), data.rules)
        readGoals(root.optJSONArray("goals"), data.goals)
        val scoreObject = root.optJSONObject("scores") ?: JSONObject()
        scoreObject.keys().forEach { data.scores[it] = scoreObject.optInt(it) }
        val history = root.optJSONArray("history") ?: JSONArray()
        for (i in 0 until history.length()) data.history.add(history.optString(i))
        return data
    }

    fun save(data: StudioData) {
        val root = JSONObject()
        val tts = JSONObject()
            .put("comments", data.settings.comments)
            .put("follows", data.settings.follows)
            .put("shares", data.settings.shares)
            .put("bigGifts", data.settings.bigGifts)
            .put("giftThreshold", data.settings.giftThreshold)
            .put("speed", data.settings.speed.toDouble())
            .put("pitch", data.settings.pitch.toDouble())
        root.put("tts", tts)
            .put("soundsEnabled", data.soundsEnabled)
            .put("ttsEnabled", data.ttsEnabled)
            .put("soundMask", data.soundMask)
            .put("soundVolume", data.soundVolume)
            .put("simulatorRunning", data.simulatorRunning)
            .put("simulatorIntervalSeconds", data.simulatorIntervalSeconds)
            .put("readMode", data.readMode)
            .put("giftSoundVolume", data.giftSoundVolume)
            .put("giftFallbackEnabled", data.giftFallbackEnabled)
            .put("giftMaxConcurrent", data.giftMaxConcurrent)
            .put("giftCooldownSeconds", data.giftCooldownSeconds)
            .put("giftSounds", JSONArray().apply {
                data.giftSounds.forEach { gift ->
                    put(JSONObject().put("giftId", gift.giftId)
                        .put("giftName", gift.giftName)
                        .put("enabled", gift.enabled)
                        .put("soundId", gift.soundId.name))
                }
            })
            .put("live", JSONObject()
                .put("connectorUrl", data.liveConfig.connectorUrl)
                .put("username", data.liveUsername)
                .put("enabled", data.liveEnabled))
            .put("events", JSONArray().apply {
                data.events.take(300).forEach { event ->
                    put(JSONObject().put("id", event.id).put("type", event.type.name)
                        .put("user", event.user).put("text", event.text).put("amount", event.amount)
                        .put("time", event.time).put("read", event.read))
                }
            })
            .put("rules", JSONArray().apply {
                data.rules.forEach { rule ->
                    put(JSONObject().put("id", rule.id).put("name", rule.name).put("type", rule.type.name)
                        .put("condition", rule.condition.name).put("value", rule.value)
                        .put("action", rule.action.name).put("enabled", rule.enabled))
                }
            })
            .put("goals", JSONArray().apply {
                data.goals.forEach { goal ->
                    put(JSONObject().put("id", goal.id).put("name", goal.name).put("type", goal.type.name)
                        .put("target", goal.target).put("progress", goal.progress).put("completed", goal.completed))
                }
            })
            .put("scores", JSONObject().apply { data.scores.forEach { (name, points) -> put(name, points) } })
            .put("history", JSONArray().apply { data.history.takeLast(100).forEach { put(it) } })
        preferences.edit().putString("data", root.toString()).apply()
    }

    fun reset() {
        preferences.edit().clear().apply()
    }

    private fun readEvents(array: JSONArray?, into: MutableList<PulseEvent>) {
        if (array == null) return
        for (i in 0 until array.length()) {
            try {
                val item = array.getJSONObject(i)
                into.add(PulseEvent(item.getLong("id"), EventType.valueOf(item.getString("type")),
                    item.optString("user"), item.optString("text"), item.optInt("amount"),
                    item.optLong("time"), item.optBoolean("read")))
            } catch (exception: JSONException) {
                Log.e("LivePulseStudio", "Udalosť $i sa nedá načítať a bude vynechaná.", exception)
            } catch (exception: IllegalArgumentException) {
                Log.e("LivePulseStudio", "Udalosť $i má neznámy typ a bude vynechaná.", exception)
            }
        }
    }

    private fun readRules(array: JSONArray?, into: MutableList<StudioRule>) {
        if (array == null) return
        for (i in 0 until array.length()) {
            try {
                val item = array.getJSONObject(i)
                into.add(StudioRule(item.getLong("id"), item.getString("name"),
                    EventType.valueOf(item.getString("type")), RuleCondition.valueOf(item.getString("condition")),
                    item.optString("value"), RuleAction.valueOf(item.getString("action")),
                    item.optBoolean("enabled", true)))
            } catch (exception: JSONException) {
                Log.e("LivePulseStudio", "Pravidlo $i sa nedá načítať a bude vynechané.", exception)
            } catch (exception: IllegalArgumentException) {
                Log.e("LivePulseStudio", "Pravidlo $i obsahuje neznámu hodnotu a bude vynechané.", exception)
            }
        }
    }

    private fun readGoals(array: JSONArray?, into: MutableList<StudioGoal>) {
        if (array == null) return
        for (i in 0 until array.length()) {
            try {
                val item = array.getJSONObject(i)
                into.add(StudioGoal(item.getLong("id"), item.getString("name"),
                    GoalType.valueOf(item.getString("type")), item.getInt("target"),
                    item.optInt("progress"), item.optBoolean("completed")))
            } catch (exception: JSONException) {
                Log.e("LivePulseStudio", "Cieľ $i sa nedá načítať a bude vynechaný.", exception)
            } catch (exception: IllegalArgumentException) {
                Log.e("LivePulseStudio", "Cieľ $i obsahuje neznámy typ a bude vynechaný.", exception)
            }
        }
    }
}
