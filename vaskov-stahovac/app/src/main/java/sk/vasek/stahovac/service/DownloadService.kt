package sk.vasek.stahovac.service

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import sk.vasek.stahovac.VaskovApp
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine

/** Sťahuje na pozadí s trvalou notifikáciou a ovládaním priamo z panela notifikácií. */
class DownloadService : Service(), DownloadEngine.Listener {

    private lateinit var engine: DownloadEngine
    private var activeId: String? = null

    override fun onCreate() {
        super.onCreate()
        engine = (application as VaskovApp).engine
        NotificationHelper.ensureChannel(this)
        ServiceCompat.startForeground(
            this, FOREGROUND_ID,
            NotificationHelper.buildForeground(this, null, DownloadService::class.java),
            if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
        )
        engine.addListener(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val id = intent?.getStringExtra(EXTRA_ID)
        when (intent?.action) {
            ACTION_ENQUEUE -> {
                val item = id?.let { engine.store.find(it) }
                if (item != null) {
                    activeId = item.id
                    engine.enqueue(item)
                }
            }
            ACTION_PAUSE -> if (id != null) engine.pause(id)
            ACTION_RESUME -> if (id != null) {
                engine.resume(id)
                activeId = id
            }
            ACTION_RETRY -> if (id != null) {
                engine.retry(id)
                activeId = id
            }
            ACTION_CANCEL -> if (id != null) engine.cancel(id)
        }
        updateNotification()
        return START_NOT_STICKY
    }

    override fun onProgress(item: DownloadItem) {
        if (activeId == null || item.id == activeId) {
            activeId = item.id
            updateNotification()
        }
    }

    override fun onAnnouncement(text: String) {
        // Hovorené oznámenia zabezpečuje aktívna obrazovka cez TalkBack;
        // notifikácia už zobrazuje priebeh bez zvukového zahlcovania.
    }

    override fun onQueueChanged() {
        updateNotification()
        val running = engine.store.active().any {
            it.state == DownloadState.QUEUED || it.state == DownloadState.DOWNLOADING
        }
        if (!running) {
            stopSelfSafely()
        }
    }

    private fun updateNotification() {
        val current = activeId?.let { engine.store.find(it) }
            ?: engine.store.active().firstOrNull()
        activeId = current?.id
        val notification = NotificationHelper.buildForeground(this, current, DownloadService::class.java)
        val manager = getSystemService(android.app.NotificationManager::class.java)
        manager?.notify(FOREGROUND_ID, notification)
    }

    private fun stopSelfSafely() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        engine.removeListener(this)
        // Ak systém službu ukončil, rozpracované sťahovanie označíme ako pozastavené.
        engine.store.all()
            .filter { it.state == DownloadState.DOWNLOADING || it.state == DownloadState.QUEUED }
            .forEach { item ->
                engine.store.update(item.id) {
                    it.copy(state = DownloadState.PAUSED, error = DownloadStateMachine.INTERRUPTED_MESSAGE)
                }
            }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_ENQUEUE = "sk.vasek.stahovac.ENQUEUE"
        const val ACTION_PAUSE = "sk.vasek.stahovac.PAUSE"
        const val ACTION_RESUME = "sk.vasek.stahovac.RESUME"
        const val ACTION_CANCEL = "sk.vasek.stahovac.CANCEL"
        const val ACTION_RETRY = "sk.vasek.stahovac.RETRY"
        const val EXTRA_ID = "id"
        private const val FOREGROUND_ID = 4100
    }
}
