package sk.vasek.stahovac.ui.player

import android.app.Application
import android.content.Intent
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import sk.vasek.stahovac.data.MediaStorage
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.ui.VaskovViewModel
import sk.vasek.stahovac.ui.vaskovApp

/**
 * Stav prehrávača: načítanie položky, ukladanie pozície, zdieľanie
 * a odstránenie súboru. Samotné prehrávanie má na starosti ExoPlayer
 * priamo v rozhraní (potrebuje Android pohľad pre video).
 */
class PlayerViewModel(application: Application) : VaskovViewModel(application) {

    private val _item = MutableStateFlow<DownloadItem?>(null)
    val item: StateFlow<DownloadItem?> = _item.asStateFlow()

    fun load(id: String) {
        _item.value = store.find(id)
    }

    /** Uloží pozíciu prehrávania, aby sa po otvorení pokračovalo. */
    fun savePosition(id: String, positionMs: Long, durationMs: Long) {
        if (positionMs <= 0L && durationMs <= 0L) return
        store.update(id) { it.copy(playbackPositionMs = positionMs, durationMs = durationMs) }
    }

    /** Odstráni súbor aj záznam. Vracia `false`, ak položka už neexistuje. */
    fun delete(id: String): Boolean {
        val target = store.find(id) ?: return false
        engine.cancel(target.id)
        MediaStorage.deleteOutput(app, target)
        store.remove(target.id)
        _item.value = null
        return true
    }

    fun shareIntent(item: DownloadItem): Intent? {
        val uri = MediaStorage.uriForFile(app, item) ?: return null
        return Intent(Intent.ACTION_SEND).apply {
            type = MediaStorage.mimeType(item.fileName)
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, item.title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { PlayerViewModel(vaskovApp()) }
        }
    }
}
