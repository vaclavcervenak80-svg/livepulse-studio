package sk.vasek.stahovac.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import sk.vasek.stahovac.R
import sk.vasek.stahovac.VaskovApp
import sk.vasek.stahovac.domain.DownloadStateMachine

/** Po reštarte zariadenia nespustí sťahovanie automaticky; iba oznámi pozastavenie. */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val app = context.applicationContext as? VaskovApp ?: return
        val interrupted = app.store.all().any { it.error == DownloadStateMachine.INTERRUPTED_MESSAGE }
        if (interrupted) {
            NotificationHelper.showInfo(
                context,
                context.getString(R.string.app_name),
                DownloadStateMachine.INTERRUPTED_MESSAGE
            )
        }
    }
}
