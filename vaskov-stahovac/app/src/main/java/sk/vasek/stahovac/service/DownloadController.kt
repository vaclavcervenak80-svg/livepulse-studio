package sk.vasek.stahovac.service

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import sk.vasek.stahovac.domain.DownloadAction

/**
 * Jediné miesto, ktoré spúšťa [DownloadService].
 * Obrazovky aj notifikácie tak majú rovnaké, overené správanie.
 */
object DownloadController {

    fun enqueue(context: Context, id: String) = send(context, DownloadService.ACTION_ENQUEUE, id)

    fun perform(context: Context, action: DownloadAction, id: String) {
        val serviceAction = when (action) {
            DownloadAction.START -> DownloadService.ACTION_ENQUEUE
            DownloadAction.PAUSE -> DownloadService.ACTION_PAUSE
            DownloadAction.RESUME -> DownloadService.ACTION_RESUME
            DownloadAction.CANCEL -> DownloadService.ACTION_CANCEL
            DownloadAction.RETRY -> DownloadService.ACTION_RETRY
        }
        send(context, serviceAction, id)
    }

    private fun send(context: Context, action: String, id: String) {
        val intent = Intent(context, DownloadService::class.java).apply {
            this.action = action
            putExtra(DownloadService.EXTRA_ID, id)
        }
        ContextCompat.startForegroundService(context, intent)
    }
}
