package sk.vasek.stahovac.ui.home

import android.app.Application
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.ui.VaskovViewModel
import sk.vasek.stahovac.ui.vaskovApp

/** Stav domovskej obrazovky: počet aktívnych sťahovaní a stav notifikácií. */
class HomeViewModel(application: Application) : VaskovViewModel(application) {

    val activeCount: StateFlow<Int> = store.items
        .map { items ->
            items.count {
                it.state == DownloadState.QUEUED || it.state == DownloadState.DOWNLOADING
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    /** Či sme sa už o notifikácie používateľa pýtali (aby sme ho neobťažovali). */
    val notificationsAsked: Boolean
        get() = prefs.notificationsAsked

    fun markNotificationsAsked() {
        prefs.notificationsAsked = true
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { HomeViewModel(vaskovApp()) }
        }
    }
}
