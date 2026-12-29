package sk.vasek.stahovac.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import sk.vasek.stahovac.R
import sk.vasek.stahovac.databinding.ItemDownloadBinding
import sk.vasek.stahovac.domain.DownloadAction
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.Formatters

class DownloadAdapter(
    private val onAction: (DownloadItem, DownloadAction) -> Unit
) : ListAdapter<DownloadItem, DownloadAdapter.ViewHolder>(Diff) {

    private object Diff : DiffUtil.ItemCallback<DownloadItem>() {
        override fun areItemsTheSame(a: DownloadItem, b: DownloadItem) = a.id == b.id

        override fun areContentsTheSame(a: DownloadItem, b: DownloadItem) = a == b

        override fun getChangePayload(a: DownloadItem, b: DownloadItem): Any? {
            val onlyProgress = a.copy(
                downloadedBytes = b.downloadedBytes,
                totalBytes = b.totalBytes,
                segmentsDone = b.segmentsDone,
                updatedAt = b.updatedAt
            ) == b
            return if (onlyProgress) PROGRESS else null
        }
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val binding = ItemDownloadBinding.inflate(
            LayoutInflater.from(parent.context), parent, false
        )
        return ViewHolder(binding)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        holder.bind(getItem(position), full = true)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int, payloads: MutableList<Any>) {
        if (PROGRESS in payloads) holder.bind(getItem(position), full = false)
        else super.onBindViewHolder(holder, position, payloads)
    }

    inner class ViewHolder(private val binding: ItemDownloadBinding) :
        RecyclerView.ViewHolder(binding.root) {

        fun bind(item: DownloadItem, full: Boolean) {
            val context = binding.root.context
            val percent = DownloadStateMachine.progressPercent(item)
            binding.itemProgress.progress = percent ?: 0
            binding.itemStatus.text = buildString {
                append(item.state.slovakLabel)
                if (percent != null) append(" · ").append(context.getString(R.string.download_progress, percent))
            }
            if (!full) return

            binding.itemTitle.text = item.title
            val downloaded = Formatters.formatBytes(item.downloadedBytes)
            val total = item.totalBytes?.let { Formatters.formatBytes(it) } ?: "neznáma"
            binding.itemMeta.text = "${item.qualityLabel} · $downloaded / $total"

            if (item.error != null) {
                binding.itemError.text = item.error
                binding.itemError.visibility = View.VISIBLE
            } else {
                binding.itemError.visibility = View.GONE
            }

            val canPause = item.state == DownloadState.QUEUED || item.state == DownloadState.DOWNLOADING
            val canResume = item.state == DownloadState.PAUSED
            val canRetry = item.state == DownloadState.FAILED || item.state == DownloadState.CANCELLED
            val canCancel = canPause || canResume || canRetry

            binding.actionRow.visibility = if (item.state == DownloadState.COMPLETED) View.GONE else View.VISIBLE
            binding.btnPause.visibility = if (canPause) View.VISIBLE else View.GONE
            binding.btnResume.visibility = if (canResume) View.VISIBLE else View.GONE
            binding.btnRetry.visibility = if (canRetry) View.VISIBLE else View.GONE
            binding.btnCancel.visibility = if (canCancel) View.VISIBLE else View.GONE

            binding.btnPause.contentDescription = context.getString(R.string.action_pause_cd, item.title)
            binding.btnResume.contentDescription = context.getString(R.string.action_resume_cd, item.title)
            binding.btnRetry.contentDescription = context.getString(R.string.action_retry_cd, item.title)
            binding.btnCancel.contentDescription = context.getString(R.string.action_cancel_cd, item.title)

            binding.btnPause.setOnClickListener { onAction(item, DownloadAction.PAUSE) }
            binding.btnResume.setOnClickListener { onAction(item, DownloadAction.RESUME) }
            binding.btnRetry.setOnClickListener { onAction(item, DownloadAction.RETRY) }
            binding.btnCancel.setOnClickListener { onAction(item, DownloadAction.CANCEL) }
        }
    }

    companion object {
        private const val PROGRESS = "priebeh"
    }
}
