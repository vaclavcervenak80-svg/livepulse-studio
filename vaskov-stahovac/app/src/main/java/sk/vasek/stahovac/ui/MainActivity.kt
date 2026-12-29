package sk.vasek.stahovac.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.databinding.ActivityMainBinding
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState

class MainActivity : BaseActivity(), DownloadEngine.Listener {

    private lateinit var binding: ActivityMainBinding

    private val notificationPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) announce(getString(R.string.notification_permission_denied))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        title = getString(R.string.app_name)

        // Poradie čítania je dané xml atribútmi accessibilityTraversalBefore aj nextFocus*.
        binding.btnInsertLink.setOnClickListener {
            startActivity(Intent(this, LinkActivity::class.java))
        }
        binding.btnDownload.setOnClickListener {
            startActivity(Intent(this, DownloadsActivity::class.java))
        }
        binding.btnLibrary.setOnClickListener {
            startActivity(Intent(this, LibraryActivity::class.java))
        }
        binding.btnSettings.setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        handleSharedLink(intent)
        requestNotificationPermissionIfNeeded()
        updateStatus()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleSharedLink(intent)
    }

    override fun onStart() {
        super.onStart()
        app.engine.addListener(this)
        updateStatus()
    }

    override fun onStop() {
        app.engine.removeListener(this)
        super.onStop()
    }

    private fun handleSharedLink(intent: Intent) {
        if (intent.action != Intent.ACTION_SEND) return
        val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        if (shared.isEmpty()) return
        startActivity(
            Intent(this, LinkActivity::class.java)
                .putExtra(LinkActivity.EXTRA_SHARED_URL, shared)
                .putExtra(LinkActivity.EXTRA_SHARED_FLAG, true)
        )
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < 33 || prefs.notificationsAsked) return
        prefs.notificationsAsked = true
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return
        AlertDialog.Builder(this)
            .setTitle(R.string.notification_permission_title)
            .setMessage(R.string.notification_permission_message)
            .setPositiveButton(R.string.ok) { _, _ ->
                notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun updateStatus() {
        val active = app.store.active().count {
            it.state == DownloadState.QUEUED || it.state == DownloadState.DOWNLOADING
        }
        binding.statusText.text = getString(R.string.main_active_status, active)
    }

    override fun onProgress(item: DownloadItem) = updateStatus()

    override fun onAnnouncement(text: String) = announceProgress(text)

    override fun onQueueChanged() = updateStatus()
}
