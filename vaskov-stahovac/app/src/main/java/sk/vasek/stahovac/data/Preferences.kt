package sk.vasek.stahovac.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.StorageLocation
import sk.vasek.stahovac.domain.TextScale

/** Jednoduché nastavenia bez analytiky a bez externých závislostí. */
class Preferences(context: Context) {

    private val prefs = context.getSharedPreferences("vaskov_nastavenia", Context.MODE_PRIVATE)

    /** Veľkosť textu ako reaktívna hodnota – Compose ju používa na okamžitú zmenu. */
    private val _textScale = MutableStateFlow(
        TextScale.fromKey(prefs.getString(KEY_TEXT_SCALE, TextScale.NORMAL.key) ?: "")
    )
    val textScaleFlow: StateFlow<TextScale> = _textScale.asStateFlow()

    var defaultQuality: QualityPreference
        get() = QualityPreference.fromKey(prefs.getString(KEY_QUALITY, QualityPreference.ASK.key) ?: "")
        set(value) { prefs.edit().putString(KEY_QUALITY, value.key).apply() }

    var wifiOnly: Boolean
        get() = prefs.getBoolean(KEY_WIFI_ONLY, false)
        set(value) { prefs.edit().putBoolean(KEY_WIFI_ONLY, value).apply() }

    var spokenProgress: Boolean
        get() = prefs.getBoolean(KEY_SPOKEN_PROGRESS, true)
        set(value) { prefs.edit().putBoolean(KEY_SPOKEN_PROGRESS, value).apply() }

    var textScale: TextScale
        get() = _textScale.value
        set(value) {
            prefs.edit().putString(KEY_TEXT_SCALE, value.key).apply()
            _textScale.value = value
        }

    var storageLocation: StorageLocation
        get() = StorageLocation.fromKey(prefs.getString(KEY_STORAGE, StorageLocation.APP_FILES.key) ?: "")
        set(value) { prefs.edit().putString(KEY_STORAGE, value.key).apply() }

    var notificationsAsked: Boolean
        get() = prefs.getBoolean(KEY_NOTIFICATIONS_ASKED, false)
        set(value) { prefs.edit().putBoolean(KEY_NOTIFICATIONS_ASKED, value).apply() }

    companion object {
        private const val KEY_NOTIFICATIONS_ASKED = "notifikacie_opytane"
        private const val KEY_QUALITY = "predvolena_kvalita"
        private const val KEY_WIFI_ONLY = "iba_wifi"
        private const val KEY_SPOKEN_PROGRESS = "hovoreny_priebeh"
        private const val KEY_TEXT_SCALE = "velkost_textu"
        private const val KEY_STORAGE = "miesto_ukladania"
    }
}
