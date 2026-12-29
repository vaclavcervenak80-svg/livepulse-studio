package sk.vasek.stahovac.domain

import java.io.IOException
import java.net.SocketTimeoutException

enum class DownloadAction {
    START, PAUSE, RESUME, CANCEL, RETRY
}

object DownloadStateMachine {

    const val INTERRUPTED_MESSAGE =
        "Sťahovanie bolo prerušené. Stlačte Pokračovať alebo Opakovať."
    const val WIFI_ONLY_MESSAGE =
        "Je zapnuté sťahovanie iba cez Wi-Fi. Pripojte sa na Wi-Fi a stlačte Pokračovať."
    const val NO_NETWORK_MESSAGE =
        "Nie je dostupné pripojenie na internet. Skontrolujte pripojenie a skúste to znova."
    const val STORAGE_MESSAGE =
        "Súbor sa nepodarilo uložiť. Skontrolujte voľné miesto v úložisku."
    const val IO_MESSAGE =
        "Sťahovanie sa nepodarilo dokončiť. Skontrolujte pripojenie a skúste to znova."

    fun canPerform(state: DownloadState, action: DownloadAction): Boolean =
        transition(state, action) != null

    fun transition(state: DownloadState, action: DownloadAction): DownloadState? = when (action) {
        DownloadAction.START -> when (state) {
            DownloadState.QUEUED -> DownloadState.DOWNLOADING
            else -> null
        }
        DownloadAction.PAUSE -> when (state) {
            DownloadState.QUEUED, DownloadState.DOWNLOADING -> DownloadState.PAUSED
            else -> null
        }
        DownloadAction.RESUME -> when (state) {
            DownloadState.PAUSED -> DownloadState.QUEUED
            else -> null
        }
        DownloadAction.CANCEL -> when (state) {
            DownloadState.QUEUED, DownloadState.DOWNLOADING, DownloadState.PAUSED, DownloadState.FAILED ->
                DownloadState.CANCELLED
            else -> null
        }
        DownloadAction.RETRY -> when (state) {
            DownloadState.FAILED, DownloadState.CANCELLED -> DownloadState.QUEUED
            else -> null
        }
    }

    /** Percentá pre priame súbory aj pre HLS (podľa častí, ak veľkosť nie je známa). */
    fun progressPercent(item: DownloadItem): Int? {
        if (item.state == DownloadState.COMPLETED) return 100
        val total = item.totalBytes
        if (total != null && total > 0L) {
            return ((item.downloadedBytes.coerceAtLeast(0L) * 100L) / total).toInt().coerceIn(0, 99)
        }
        if (item.isHls && item.segmentsTotal > 0) {
            return ((item.segmentsDone * 100L) / item.segmentsTotal).toInt().coerceIn(0, 99)
        }
        return null
    }

    fun errorMessage(throwable: Throwable): String = when (throwable) {
        is SocketTimeoutException ->
            "Vypršal čas pripojenia alebo odozvy servera. Skúste to znova."
        is IOException -> IO_MESSAGE
        else -> IO_MESSAGE
    }

    fun httpErrorMessage(code: Int): String =
        "Server odmietol požiadavku (kód $code). Skontrolujte odkaz a oprávnenie na súbor."

    /** Po reštarte sa žiadne sťahovanie nespustí bez vedomia používateľa. */
    fun restoreAfterRestart(items: List<DownloadItem>): List<DownloadItem> =
        items.map { item ->
            when (item.state) {
                DownloadState.QUEUED, DownloadState.DOWNLOADING ->
                    item.copy(state = DownloadState.PAUSED, error = INTERRUPTED_MESSAGE)
                else -> item
            }
        }
}
