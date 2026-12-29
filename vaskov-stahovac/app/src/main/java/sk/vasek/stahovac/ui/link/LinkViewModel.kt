package sk.vasek.stahovac.ui.link

import android.app.Application
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.data.LinkInspection
import sk.vasek.stahovac.data.LinkInspector
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.QualitySelector
import sk.vasek.stahovac.domain.UrlError
import sk.vasek.stahovac.service.DownloadController
import sk.vasek.stahovac.ui.VaskovViewModel
import sk.vasek.stahovac.ui.vaskovApp
import java.io.IOException

/** Stav obrazovky vkladania odkazu. */
sealed interface LinkUiState {
    /** Ešte nič nebolo overené. */
    data object Idle : LinkUiState

    /** Overenie prebieha. */
    data object Checking : LinkUiState

    /** Odkaz je overený a používateľ si vyberá kvalitu. */
    data class Ready(
        val inspection: LinkInspection,
        val selectedOptionId: String
    ) : LinkUiState

    /** Odkaz sa nepodarilo overiť alebo nebol podporovaný. */
    data class Failed(val message: String, val rejected: Boolean) : LinkUiState
}

/**
 * Logika obrazovky vkladania odkazu: schránka, overenie, výber kvality
 * a spustenie sťahovania. Sieťové volania bežia na Dispatchers.IO,
 * rozhranie dostáva iba čistý stav.
 */
class LinkViewModel(application: Application) : VaskovViewModel(application) {

    private val inspector = LinkInspector()

    private val _url = MutableStateFlow("")
    val url: StateFlow<String> = _url.asStateFlow()

    private val _state = MutableStateFlow<LinkUiState>(LinkUiState.Idle)
    val state: StateFlow<LinkUiState> = _state.asStateFlow()

    fun onUrlChange(value: String) {
        _url.value = value
        // Zmena adresy zruší predchádzajúci výsledok, aby sa nedalo
        // spustiť sťahovanie so starou kontrolou a novým textom.
        if (_state.value !is LinkUiState.Idle) _state.value = LinkUiState.Idle
    }

    /** Vloženie textu zo schránky (prázdna schránka = slovenská chyba). */
    fun pasteFromClipboard(text: String?) {
        val trimmed = text?.trim().orEmpty()
        if (trimmed.isEmpty()) {
            _state.value = LinkUiState.Failed(
                message = app.getString(R.string.link_clipboard_empty),
                rejected = false
            )
            return
        }
        _url.value = trimmed
        _state.value = LinkUiState.Idle
    }

    /** Odkaz prijatý z inej aplikácie cez Zdieľať – automaticky sa overí. */
    fun acceptSharedUrl(url: String) {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) return
        if (_url.value == trimmed && _state.value is LinkUiState.Ready) return
        _url.value = trimmed
        _state.value = LinkUiState.Idle
        check()
    }

    /** Overí odkaz a pripraví zoznam kvalít. */
    fun check() {
        val raw = _url.value.trim()
        if (raw.isEmpty()) {
            _state.value = LinkUiState.Failed(
                message = app.getString(R.string.link_empty_error),
                rejected = false
            )
            return
        }
        _state.value = LinkUiState.Checking
        viewModelScope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching { inspector.inspect(raw) }
            }
            result.fold(
                onSuccess = { found ->
                    val preselected = QualitySelector.select(found.options, prefs.defaultQuality)
                        ?: found.options.firstOrNull()
                    _state.value = LinkUiState.Ready(
                        inspection = found,
                        selectedOptionId = preselected?.id.orEmpty()
                    )
                },
                onFailure = { error ->
                    _state.value = LinkUiState.Failed(
                        message = friendlyMessage(error),
                        rejected = error is SecurityException
                    )
                }
            )
        }
    }

    fun selectOption(optionId: String) {
        val current = _state.value as? LinkUiState.Ready ?: return
        _state.value = current.copy(selectedOptionId = optionId)
    }

    /**
     * Vytvorí položku, uloží ju a spustí sťahovanie na pozadí.
     * Vracia položku kvôli oznámeniu a navigácii (alebo `null` pri chybe).
     */
    fun startDownload(): DownloadItem? {
        val ready = _state.value as? LinkUiState.Ready ?: return null
        val option = ready.inspection.options.firstOrNull { it.id == ready.selectedOptionId }
            ?: ready.inspection.options.firstOrNull()
            ?: return null
        val item = DownloadEngine.createItem(
            sourceUrl = _url.value.trim(),
            inspection = ready.inspection,
            option = option,
            preferences = prefs
        )
        store.upsert(item)
        DownloadController.enqueue(app, item.id)
        return item
    }

    /** Používateľské vysvetlenie chyby – po slovensky a bez technického žargónu. */
    private fun friendlyMessage(error: Throwable): String = when (error) {
        is SecurityException -> error.message ?: UrlError.BLOCKED_DOMAIN.message
        is IOException -> error.message?.takeIf { it.isNotBlank() }
            ?: DownloadStateMachine.errorMessage(error)
        else -> app.getString(R.string.link_check_failed)
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { LinkViewModel(vaskovApp()) }
        }
    }
}
