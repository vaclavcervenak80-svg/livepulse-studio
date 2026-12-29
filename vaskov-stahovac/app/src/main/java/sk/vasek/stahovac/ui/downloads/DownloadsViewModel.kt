package sk.vasek.stahovac.ui.downloads

import android.app.Application
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.stateIn
import sk.vasek.stahovac.domain.DownloadAction
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.ProgressMetrics
import sk.vasek.stahovac.domain.SpeedMeter
import sk.vasek.stahovac.service.DownloadController
import sk.vasek.stahovac.ui.VaskovViewModel
import sk.vasek.stahovac.ui.vaskovApp

/** Jeden riadok v zozname sťahovaní vrátane odvodzovaných hodnôt. */
data class DownloadRowUiState(
    val item: DownloadItem,
    val percent: Int?,
    val speedBytesPerSecond: Long?,
    val etaMs: Long?
)

/**
 * Stav obrazovky aktívnych sťahovaní.
 *
 * Okrem čistých údajov zo [sk.vasek.stahovac.data.DownloadStore] počíta
 * rýchlosť a odhad zostávajúceho času; každá položka má vlastný
 * [SpeedMeter], aby sa hodnoty nemiesili medzi sťahovaniami.
 */
class DownloadsViewModel(application: Application) : VaskovViewModel(application) {

    private val meters = mutableMapOf<String, SpeedMeter>()

    val rows: StateFlow<List<DownloadRowUiState>> =
        combine(store.items, ticker()) { items, now ->
            meters.keys.retainAll(items.map { it.id }.toSet())
            items
                .sortedByDescending { it.updatedAt }
                .map { item -> buildRow(item, now) }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun perform(action: DownloadAction, item: DownloadItem) {
        DownloadController.perform(app, action, item.id)
    }

    private fun buildRow(item: DownloadItem, now: Long): DownloadRowUiState {
        val meter = meters.getOrPut(item.id) { SpeedMeter() }
        val running = item.state == DownloadState.DOWNLOADING || item.state == DownloadState.QUEUED
        if (running) {
            meter.record(item.downloadedBytes, now)
        } else if (item.state == DownloadState.COMPLETED || item.state == DownloadState.CANCELLED) {
            meter.reset()
        }
        val speed = if (item.state == DownloadState.DOWNLOADING) meter.speedBytesPerSecond() else null
        return DownloadRowUiState(
            item = item,
            percent = DownloadStateMachine.progressPercent(item),
            speedBytesPerSecond = speed,
            etaMs = ProgressMetrics.etaMs(item, speed)
        )
    }

    /** Raz za sekundu – aby rýchlosť a odhad času nezostávali zaseknuté. */
    private fun ticker() = flow {
        while (true) {
            emit(System.currentTimeMillis())
            delay(1_000L)
        }
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { DownloadsViewModel(vaskovApp()) }
        }
    }
}
