package sk.vasek.stahovac.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.CreationExtras
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import sk.vasek.stahovac.VaskovApp
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.data.DownloadStore
import sk.vasek.stahovac.data.Preferences

/**
 * Spoločný základ všetkých modelov obrazoviek.
 * Poskytuje prístup k singletonom aplikácie bez duplicated kódu a bez
 * statických globálnych premenných.
 */
abstract class VaskovViewModel(application: Application) : AndroidViewModel(application) {

    val app: VaskovApp
        get() = getApplication()

    val store: DownloadStore
        get() = app.store

    val engine: DownloadEngine
        get() = app.engine

    val prefs: Preferences
        get() = app.preferences
}

/** Získanie inštancie aplikácie priamo z parametrov vytvorenia modelu. */
fun CreationExtras.vaskovApp(): VaskovApp =
    this[ViewModelProvider.AndroidViewModelFactory.APPLICATION_KEY] as VaskovApp
