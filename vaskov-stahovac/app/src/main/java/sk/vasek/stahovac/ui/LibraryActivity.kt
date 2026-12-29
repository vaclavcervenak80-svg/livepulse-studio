package sk.vasek.stahovac.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AlertDialog
import androidx.recyclerview.widget.LinearLayoutManager
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.MediaStorage
import sk.vasek.stahovac.databinding.ActivityLibraryBinding
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind

class LibraryActivity : BaseActivity() {

    enum class Filter { ALL, VIDEO, AUDIO }

    private lateinit var binding: ActivityLibraryBinding
    private lateinit var adapter: LibraryAdapter
    private var filter = Filter.ALL

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLibraryBinding.inflate(layoutInflater)
        setContentView(binding.root)
        setupToolbar(getString(R.string.library_heading))

        adapter = LibraryAdapter(
            onOpen = { item ->
                startActivity(
                    Intent(this, PlayerActivity::class.java)
                        .putExtra(PlayerActivity.EXTRA_ID, item.id)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                )
            },
            onDelete = { confirmDelete(it) }
        )
        binding.libraryList.layoutManager = LinearLayoutManager(this)
        binding.libraryList.adapter = adapter

        binding.filterAll.setOnClickListener { setFilter(Filter.ALL) }
        binding.filterVideo.setOnClickListener { setFilter(Filter.VIDEO) }
        binding.filterAudio.setOnClickListener { setFilter(Filter.AUDIO) }
        updateFilterButtons()
        refresh()
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun setFilter(value: Filter) {
        filter = value
        updateFilterButtons()
        refresh()
    }

    private fun updateFilterButtons() {
        // Aktívny filter má tmavšiu, výraznejšiu farbu; ostatné ostávajú čitateľné.
        binding.filterAll.setBackgroundColor(
            getColor(if (filter == Filter.ALL) R.color.primary else R.color.secondary)
        )
        binding.filterVideo.setBackgroundColor(
            getColor(if (filter == Filter.VIDEO) R.color.primary else R.color.secondary)
        )
        binding.filterAudio.setBackgroundColor(
            getColor(if (filter == Filter.AUDIO) R.color.primary else R.color.secondary)
        )
    }

    private fun refresh() {
        val all = app.store.completed().filter { item ->
            when (filter) {
                Filter.ALL -> true
                Filter.VIDEO -> item.mediaKind != MediaKind.AUDIO
                Filter.AUDIO -> item.mediaKind == MediaKind.AUDIO
            }
        }
        adapter.submitList(all)
        binding.emptyText.visibility = if (all.isEmpty()) View.VISIBLE else View.GONE
    }

    private fun confirmDelete(item: DownloadItem) {
        AlertDialog.Builder(this)
            .setTitle(R.string.delete_confirm_title)
            .setMessage(getString(R.string.delete_confirm_message, item.title))
            .setPositiveButton(R.string.player_delete) { _, _ -> delete(item) }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun delete(item: DownloadItem) {
        app.engine.cancel(item.id)
        MediaStorage.deleteOutput(this, item)
        app.store.remove(item.id)
        refresh()
        showMessage(getString(R.string.delete_done))
    }
}
