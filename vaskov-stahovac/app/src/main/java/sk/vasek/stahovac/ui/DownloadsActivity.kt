package sk.vasek.stahovac.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.recyclerview.widget.LinearLayoutManager
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.databinding.ActivityDownloadsBinding
import sk.vasek.stahovac.domain.DownloadAction
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.service.DownloadService

class DownloadsActivity : BaseActivity(), DownloadEngine.Listener {

    private lateinit var binding: ActivityDownloadsBinding
    private lateinit var adapter: DownloadAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityDownloadsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        setupToolbar(getString(R.string.downloads_heading))

        adapter = DownloadAdapter { item, action -> perform(item, action) }
        binding.downloadList.layoutManager = LinearLayoutManager(this)
        binding.downloadList.adapter = adapter
        binding.btnOpenLibrary.setOnClickListener {
            startActivity(Intent(this, LibraryActivity::class.java))
        }
        refresh()
    }

    override fun onStart() {
        super.onStart()
        app.engine.addListener(this)
        refresh()
    }

    override fun onStop() {
        app.engine.removeListener(this)
        super.onStop()
    }

    private fun perform(item: DownloadItem, action: DownloadAction) {
        val serviceAction = when (action) {
            DownloadAction.PAUSE -> DownloadService.ACTION_PAUSE
            DownloadAction.RESUME -> DownloadService.ACTION_RESUME
            DownloadAction.CANCEL -> DownloadService.ACTION_CANCEL
            DownloadAction.RETRY -> DownloadService.ACTION_RETRY
            DownloadAction.START -> return
        }
        startDownloadAction(serviceAction, item.id)
        announce(
            when (action) {
                DownloadAction.PAUSE -> "Pozastavujem ${item.title}"
                DownloadAction.RESUME -> "Pokračujem v sťahovaní ${item.title}"
                DownloadAction.CANCEL -> "Ruším sťahovanie ${item.title}"
                DownloadAction.RETRY -> "Opakujem sťahovanie ${item.title}"
                DownloadAction.START -> ""
            }
        )
    }

    private fun refresh() {
        val items = app.store.all().sortedByDescending { it.updatedAt }
        adapter.submitList(items)
        binding.emptyText.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
    }

    override fun onProgress(item: DownloadItem) = refresh()

    override fun onAnnouncement(text: String) = announceProgress(text)

    override fun onQueueChanged() = refresh()
}
