package sk.livepulse.studio

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

private const val CHANNEL_ID = "livepulse_reading"
private const val NOTIFICATION_ID = 1001
private const val REQUEST_STOP = 10
private const val REQUEST_OPEN = 11
private const val WAKE_LOCK_TAG = "LivePulse:citanie"
private const val WAKE_LOCK_TIMEOUT_MS = 6 * 60 * 60 * 1000L

/**
 * Foreground service that keeps TikTok LIVE reading alive in the background.
 */
class LiveReadingService : Service() {
    private lateinit var session: StudioSession
    private lateinit var notifier: LiveReadingNotifier
    private var wakeLock: LiveReadingWakeLock? = null
    private var timeoutHandled = false

    private val sessionListener = object : StudioListener {
        override fun onLiveStatusChanged(state: LiveConnectionState, status: String) {
            if (state == LiveConnectionState.OFFLINE || state == LiveConnectionState.ERROR) {
                stopForegroundAndSelf()
            }
        }
    }

    /**
     * Initializes the session binding, listener and notification channel.
     */
    override fun onCreate() {
        super.onCreate()
        session = StudioSession.get(applicationContext)
        session.registerListener(sessionListener)
        notifier = LiveReadingNotifier(this)
        notifier.createChannel()
        wakeLock = LiveReadingWakeLock(applicationContext)
    }

    /**
     * Handles start, stop and restart intents for background LIVE reading.
     */
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return try {
            when (intent?.action) {
                ACTION_START -> handleStart(intent.getStringExtra(EXTRA_USERNAME).orEmpty())
                ACTION_STOP -> handleStop()
                else -> handleRestart()
            }
            START_NOT_STICKY
        } catch (_: Exception) {
            stopForegroundAndSelf()
            START_NOT_STICKY
        }
    }

    /**
     * The service is started-only and does not support binding.
     */
    override fun onBind(intent: Intent?): IBinder? = null

    /**
     * Keeps reading alive when the user removes the task from recents.
     */
    override fun onTaskRemoved(rootIntent: Intent?) {
        // Reading intentionally continues after the task is removed from recents.
        super.onTaskRemoved(rootIntent)
    }

    /**
     * Handles the Android 15 short-service timeout callback.
     */
    override fun onTimeout(startId: Int) {
        handleSystemTimeout()
    }

    /**
     * Handles the Android 15 dataSync foreground-service time limit by disconnecting cleanly.
     */
    override fun onTimeout(startId: Int, fgsType: Int) {
        handleSystemTimeout()
    }

    /**
     * Releases resources, unregisters the listener and stops foreground mode.
     */
    override fun onDestroy() {
        wakeLock?.release()
        if (::session.isInitialized) {
            session.unregisterListener(sessionListener)
        }
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        if (::session.isInitialized) {
            session.releaseIfIdle()
        }
        super.onDestroy()
    }

    private fun handleRestart() {
        if (session.data.liveEnabled && session.data.liveUsername.isNotBlank()) {
            handleStart(session.data.liveUsername)
        } else {
            stopForegroundAndSelf()
        }
    }

    private fun handleSystemTimeout() {
        if (timeoutHandled) return
        timeoutHandled = true
        if (::session.isInitialized) {
            session.disconnectAfterSystemTimeout()
        }
        stopForegroundAndSelf()
    }

    private fun handleStart(username: String) {
        timeoutHandled = false
        startAsForeground()
        wakeLock?.acquire()
        val target = username.trim().ifBlank { session.data.liveUsername.trim() }
        if (target.isBlank()) {
            stopForegroundAndSelf()
            return
        }
        session.connectInternal(target)
    }

    private fun handleStop() {
        session.disconnectLive(markDisabled = true)
        stopForegroundAndSelf()
    }

    private fun startAsForeground() {
        val notification = notifier.buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun stopForegroundAndSelf() {
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        wakeLock?.release()
        stopSelf()
    }

    /**
     * Companion entry points for controlling the background reading service.
     */
    companion object {
        const val ACTION_START = "sk.livepulse.studio.action.START_READING"
        const val ACTION_STOP = "sk.livepulse.studio.action.STOP_READING"
        const val EXTRA_USERNAME = "username"

        /**
         * Starts background reading for the given TikTok username.
         */
        fun startReading(context: Context, username: String): Boolean {
            return try {
                val intent = Intent(context, LiveReadingService::class.java)
                    .setAction(ACTION_START)
                    .putExtra(EXTRA_USERNAME, username)
                context.startForegroundService(intent)
                true
            } catch (_: Exception) {
                false
            }
        }

        /**
         * Requests the background reading service to stop and disconnect LIVE.
         */
        fun stopReading(context: Context) {
            try {
                val intent = Intent(context, LiveReadingService::class.java).setAction(ACTION_STOP)
                context.startService(intent)
            } catch (_: Exception) {
                runCatching { context.stopService(Intent(context, LiveReadingService::class.java)) }
            }
        }
    }
}

private class LiveReadingNotifier(private val service: Service) {
    fun createChannel() {
        try {
            val manager = service.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                service.getString(R.string.live_notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = service.getString(R.string.live_notification_channel_description)
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        } catch (_: Exception) {
            // Notification channel creation failure is non-fatal.
        }
    }

    fun buildNotification(): Notification {
        val stopIntent = Intent(service, LiveReadingService::class.java).setAction(LiveReadingService.ACTION_STOP)
        val stopPendingIntent = PendingIntent.getService(
            service,
            REQUEST_STOP,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val contentIntent = Intent(service, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPendingIntent = PendingIntent.getActivity(
            service,
            REQUEST_OPEN,
            contentIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopAction = Notification.Action.Builder(
            Icon.createWithResource(service, R.drawable.ic_stop),
            service.getString(R.string.live_notification_stop),
            stopPendingIntent
        ).build()
        val builder = Notification.Builder(service, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_livepulse)
            .setContentTitle(service.getString(R.string.live_notification_title))
            .setContentText(service.getString(R.string.live_notification_text))
            .setContentIntent(contentPendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(stopAction)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        }
        return builder.build()
    }
}

private class LiveReadingWakeLock(context: Context) {
    private val appContext = context.applicationContext ?: context
    private var wakeLock: PowerManager.WakeLock? = null

    fun acquire() {
        if (wakeLock?.isHeld == true) return
        try {
            val powerManager = appContext.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
            val lock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
                setReferenceCounted(false)
            }
            lock.acquire(WAKE_LOCK_TIMEOUT_MS)
            wakeLock = lock
        } catch (_: Exception) {
            wakeLock = null
        }
    }

    fun release() {
        val lock = wakeLock
        wakeLock = null
        if (lock != null) {
            runCatching { if (lock.isHeld) lock.release() }
        }
    }
}
