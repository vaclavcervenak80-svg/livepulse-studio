package sk.vasek.stahovac.ui.library

import android.app.Application
import android.content.Intent
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.MediaStorage
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.ui.VaskovViewModel
import sk.vasek.stahovac.ui.vaskovApp

/** Filter knižnice. */
enum class LibraryFilter(val labelRes: Int) {
    ALL(R.string.library_filter_all),
    VIDEO(R.string.library_filter_video),
    AUDIO(R.string.library_filter_audio);

    fun matches(item: DownloadItem): Boolean = when (this) {
        ALL -> true
        VIDEO -> item.mediaKind != MediaKind.AUDIO
        AUDIO -> item.mediaKind == MediaKind.AUDIO
    }
}

/** Zoradenie knižnice. */
enum class LibrarySort(val labelRes: Int) {
    NEWEST(R.string.sort_newest),
    OLDEST(R.string.sort_oldest),
    NAME(R.string.sort_name),
    SIZE(R.string.sort_size)
}

/**
 * Stav knižnice: vyhľadávanie, filter, zoradenie a úpravy položiek.
 * Všetko je čistý stav – rozhranie iba vykresľuje a posiela spätné väzby.
 */
class LibraryViewModel(application: Application) : VaskovViewModel(application) {

    private val _query = MutableStateFlow("")
    val query: StateFlow<String> = _query.asStateFlow()

    private val _filter = MutableStateFlow(LibraryFilter.ALL)
    val filter: StateFlow<LibraryFilter> = _filter.asStateFlow()

    private val _sort = MutableStateFlow(LibrarySort.NEWEST)
    val sort: StateFlow<LibrarySort> = _sort.asStateFlow()

    /** Dokončené stiahnutia po filtrovaní, triedení a vyhľadávaní. */
    val rows: StateFlow<List<DownloadItem>> =
        combine(store.items, _query, _filter, _sort) { items, query, filter, sort ->
            items.filter { it.state == DownloadState.COMPLETED }
                .filter { filter.matches(it) }
                .filter { query.isBlank() || it.title.contains(query.trim(), ignoreCase = true) }
                .let { list -> sort(list, sort) }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun onQueryChange(value: String) {
        _query.value = value
    }

    fun setFilter(value: LibraryFilter) {
        _filter.value = value
    }

    fun setSort(value: LibrarySort) {
        _sort.value = value
    }

    /** Premenovanie položky. Vracia `false`, ak je názov prázdny. */
    fun rename(item: DownloadItem, newName: String): Boolean {
        val trimmed = newName.trim()
        if (trimmed.isEmpty()) return false
        store.update(item.id) { it.copy(title = trimmed) }
        return true
    }

    /** Odstránenie súboru z úložiska aj zo zoznamu. */
    fun delete(item: DownloadItem) {
        engine.cancel(item.id)
        MediaStorage.deleteOutput(app, item)
        store.remove(item.id)
    }

    /** Intent na zdieľanie/otvorenie súboru v inej aplikácii. */
    fun shareIntent(item: DownloadItem): Intent? {
        val uri = MediaStorage.uriForFile(app, item) ?: return null
        return Intent(Intent.ACTION_SEND).apply {
            type = MediaStorage.mimeType(item.fileName)
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, item.title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    private fun sort(list: List<DownloadItem>, sort: LibrarySort): List<DownloadItem> =
        when (sort) {
            LibrarySort.NEWEST -> list.sortedByDescending { it.updatedAt }
            LibrarySort.OLDEST -> list.sortedBy { it.createdAt }
            LibrarySort.NAME -> list.sortedBy { it.title.lowercase() }
            LibrarySort.SIZE -> list.sortedByDescending {
                if (it.downloadedBytes > 0) it.downloadedBytes else it.totalBytes ?: 0L
            }
        }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { LibraryViewModel(vaskovApp()) }
        }
    }
}
