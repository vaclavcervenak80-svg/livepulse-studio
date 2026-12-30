package sk.vasek.stahovac.ui.settings

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.StorageLocation
import sk.vasek.stahovac.domain.TextScale
import sk.vasek.stahovac.ui.VaskovViewModel
import sk.vasek.stahovac.ui.vaskovApp

/**
 * Nastavenia aplikácie. Hodnoty sú zároveň v Compose stave, takže
 * rozhranie sa po zmene okamžite prekreslí bez ručného obnovovania.
 *
 * Metódy na zmenu majú predponu `update…`, aby sa neprekývali s JVM
 * settermi generovanými pre vlastnosti `var … by mutableStateOf`.
 */
class SettingsViewModel(application: Application) : VaskovViewModel(application) {

    var defaultQuality by mutableStateOf(prefs.defaultQuality)
        private set

    var wifiOnly by mutableStateOf(prefs.wifiOnly)
        private set

    var spokenProgress by mutableStateOf(prefs.spokenProgress)
        private set

    var textScale by mutableStateOf(prefs.textScale)
        private set

    var storageLocation by mutableStateOf(prefs.storageLocation)
        private set

    fun updateDefaultQuality(value: QualityPreference) {
        prefs.defaultQuality = value
        defaultQuality = value
    }

    fun updateWifiOnly(value: Boolean) {
        prefs.wifiOnly = value
        wifiOnly = value
    }

    fun updateSpokenProgress(value: Boolean) {
        prefs.spokenProgress = value
        spokenProgress = value
    }

    fun updateTextScale(value: TextScale) {
        prefs.textScale = value
        textScale = value
    }

    fun updateStorageLocation(value: StorageLocation) {
        prefs.storageLocation = value
        storageLocation = value
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { SettingsViewModel(vaskovApp()) }
        }
    }
}
