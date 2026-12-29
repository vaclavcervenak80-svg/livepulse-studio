package sk.vasek.stahovac.ui

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import sk.vasek.stahovac.R
import sk.vasek.stahovac.databinding.ItemLibraryBinding
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind

class LibraryAdapter(
    private val onOpen: (DownloadItem) -> Unit,
    private val onDelete: (DownloadItem) -> Unit
) : ListAdapter<DownloadItem, LibraryAdapter.ViewHolder>(Diff) {

    private object Diff : DiffUtil.ItemCallback<DownloadItem>() {
        override fun areItemsTheSame(a: DownloadItem, b: DownloadItem) = a.id == b.id
        override fun areContentsTheSame(a: DownloadItem, b: DownloadItem) = a == b
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val binding = ItemLibraryBinding.inflate(
            LayoutInflater.from(parent.context), parent, false
        )
        return ViewHolder(binding)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) = holder.bind(getItem(position))

    inner class ViewHolder(private val binding: ItemLibraryBinding) :
        RecyclerView.ViewHolder(binding.root) {

        fun bind(item: DownloadItem) {
            val context = binding.root.context
            binding.itemTitle.text = item.title
            val size = Formatters.formatBytes(if (item.downloadedBytes > 0) item.downloadedBytes else item.totalBytes)
            binding.itemMeta.text = "${item.mediaKind.slovakLabel} · $size · ${item.qualityLabel}"

            val positionInfo = if (item.playbackPositionMs > 0L) {
                val text = context.getString(
                    R.string.library_resume_badge,
                    Formatters.formatClock(item.playbackPositionMs)
                )
                binding.itemPosition.text = text
                binding.itemPosition.visibility = android.view.View.VISIBLE
                text
            } else {
                binding.itemPosition.visibility = android.view.View.GONE
                ""
            }

            binding.itemIcon.setImageResource(
                if (item.mediaKind == MediaKind.AUDIO) R.drawable.ic_audio else R.drawable.ic_video
            )
            binding.itemInfo.contentDescription = context.getString(
                R.string.library_item_cd,
                item.title, item.mediaKind.slovakLabel, size, positionInfo
            )
            binding.itemInfo.setOnClickListener { onOpen(item) }
            binding.btnDelete.contentDescription =
                context.getString(R.string.library_delete_cd, item.title)
            binding.btnDelete.setOnClickListener { onDelete(item) }
        }
    }
}
