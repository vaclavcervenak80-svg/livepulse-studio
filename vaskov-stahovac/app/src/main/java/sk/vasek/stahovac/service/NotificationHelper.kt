package sk.vasek.stahovac.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import sk.vasek.stahovac.R
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.ui.MainActivity

object NotificationHelper {

    private const val CHANNEL_ID = "vaskov_priebeh"
    private const val REQUEST_CODE = 4100

    fun ensureChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.notification_channel),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = context.getString(R.string.notification_channel_desc)
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    fun buildForeground(
        context: Context,
        item: DownloadItem?,
        serviceClass: Class<*>
    ): Notification {
        ensureChannel(context)
        val title = when (item?.state) {
            DownloadState.PAUSED -> context.getString(R.string.notification_paused_title, item.title)
            DownloadState.FAILED -> context.getString(R.string.notification_failed_title, item.title)
            DownloadState.COMPLETED -> context.getString(R.string.notification_completed_title, item.title)
            else -> context.getString(
                R.string.notification_downloading_title,
                item?.title ?: context.getString(R.string.downloads_heading)
            )
        }
        val percent = item?.let { DownloadStateMachine.progressPercent(it) }
        val text = when {
            item?.state == DownloadState.COMPLETED ->
                context.getString(R.string.notification_completed_text)
            item?.error != null -> item.error
            percent != null -> context.getString(
                R.string.notification_progress_text, percent, item.state.slovakLabel
            )
            else -> item?.state?.slovakLabel ?: ""
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_download)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setOnlyAlertOnce(true)
            .setOngoing(item?.state != DownloadState.COMPLETED)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openDownloadsIntent(context))

        if (item != null && percent != null && item.state == DownloadState.DOWNLOADING) {
            builder.setProgress(100, percent, false)
        } else {
            builder.setProgress(0, 0, false)
        }

        item?.let { current ->
            val action = when (current.state) {
                DownloadState.PAUSED, DownloadState.FAILED ->
                    actionIntent(
                        context, serviceClass,
                        if (current.state == DownloadState.PAUSED) DownloadService.ACTION_RESUME
                        else DownloadService.ACTION_RETRY,
                        current.id,
                        if (current.state == DownloadState.PAUSED)
                            R.string.notification_action_resume else R.string.notification_action_retry
                    )
                DownloadState.DOWNLOADING, DownloadState.QUEUED ->
                    actionIntent(
                        context, serviceClass, DownloadService.ACTION_PAUSE,
                        current.id, R.string.notification_action_pause
                    )
                else -> null
            }
            if (action != null) builder.addAction(action)
            builder.addAction(
                actionIntent(
                    context, serviceClass, DownloadService.ACTION_CANCEL,
                    current.id, R.string.notification_action_cancel
                )
            )
        }
        return builder.build()
    }

    fun showInfo(context: Context, title: String, text: String) {
        ensureChannel(context)
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_info)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(openDownloadsIntent(context))
            .build()
        manager.notify(INFO_NOTIFICATION_ID, notification)
    }

    private fun openDownloadsIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .putExtra(MainActivity.EXTRA_ROUTE, MainActivity.ROUTE_DOWNLOADS)
        return PendingIntent.getActivity(
            context, REQUEST_CODE, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
    }

    private fun actionIntent(
        context: Context,
        serviceClass: Class<*>,
        action: String,
        id: String,
        labelRes: Int
    ): NotificationCompat.Action {
        val intent = Intent(context, serviceClass).apply {
            this.action = action
            putExtra(DownloadService.EXTRA_ID, id)
        }
        val pending = PendingIntent.getService(
            context, REQUEST_CODE + action.hashCode() + id.hashCode(), intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Action.Builder(R.drawable.ic_download, context.getString(labelRes), pending)
            .build()
    }

    private const val INFO_NOTIFICATION_ID = 4101
}
