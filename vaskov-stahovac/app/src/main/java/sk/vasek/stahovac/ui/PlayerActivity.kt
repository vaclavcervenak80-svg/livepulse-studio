package sk.vasek.stahovac.ui

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.SeekBar
import androidx.appcompat.app.AlertDialog
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.MediaStorage
import sk.vasek.stahovac.databinding.ActivityPlayerBinding
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind

class PlayerActivity : BaseActivity() {

    companion object {
        const val EXTRA_ID = "polozka_id"
        private const val SAVE_INTERVAL_MS = 5_000L
        private const val UI_INTERVAL_MS = 500L
        private const val SEEK_STEP_MS = 10_000L
    }

    private lateinit var binding: ActivityPlayerBinding
    private var player: ExoPlayer? = null
    private var item: DownloadItem? = null
    private var positionRestored = false
    private var dragging = false
    private val handler = Handler(Looper.getMainLooper())

    private val updateTask = object : Runnable {
        override fun run() {
            syncUi()
            savePosition()
            handler.postDelayed(this, UI_INTERVAL_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPlayerBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val found = intent.getStringExtra(EXTRA_ID)?.let { app.store.find(it) }
        if (found == null) {
            finish()
            return
        }
        item = found
        setupToolbar(found.title)

        binding.playerTitle.text = found.title
        val size = Formatters.formatBytes(if (found.downloadedBytes > 0) found.downloadedBytes else found.totalBytes)
        binding.playerMeta.text = "${found.mediaKind.slovakLabel} · $size · ${found.qualityLabel}"
        binding.playerView.visibility = if (found.mediaKind == MediaKind.AUDIO) View.GONE else View.VISIBLE

        binding.btnPlayPause.contentDescription = getString(R.string.player_play_cd, found.title)
        binding.btnShare.contentDescription = getString(R.string.player_share_cd, found.title)
        binding.btnDelete.contentDescription = getString(R.string.player_delete_cd, found.title)

        binding.btnPlayPause.setOnClickListener { togglePlayback() }
        binding.btnRewind.setOnClickListener { seekBy(-SEEK_STEP_MS) }
        binding.btnForward.setOnClickListener { seekBy(SEEK_STEP_MS) }
        binding.btnShare.setOnClickListener { shareFile(found) }
        binding.btnDelete.setOnClickListener { confirmDelete(found) }

        binding.seekBar.max = 1000
        binding.seekBar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                if (fromUser) showPosition(progressToMs(progress), durationMs())
            }

            override fun onStartTrackingTouch(seekBar: SeekBar?) {
                dragging = true
            }

            override fun onStopTrackingTouch(seekBar: SeekBar?) {
                dragging = false
                val target = progressToMs(seekBar?.progress ?: 0)
                player?.seekTo(target)
                showPosition(target, durationMs())
                announce("Pozícia ${Formatters.formatDuration(target)}")
                savePosition()
            }
        })

        preparePlayer(found)
        handler.post(updateTask)
    }

    private fun preparePlayer(found: DownloadItem) {
        val uri = MediaStorage.uriForFile(this, found)
        if (uri == null) {
            binding.playerError.text = getString(R.string.player_unsupported)
            binding.playerError.visibility = View.VISIBLE
            announce(getString(R.string.player_unsupported))
            return
        }

        val exo = ExoPlayer.Builder(this).build().apply {
            setMediaItem(MediaItem.fromUri(uri))
            addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (playbackState == Player.STATE_READY && !positionRestored) {
                        positionRestored = true
                        val saved = found.playbackPositionMs
                        val duration = duration.coerceAtLeast(0L)
                        if (saved > 1_000L && (duration == 0L || saved < duration - 1_000L)) {
                            seekTo(saved)
                            val text = getString(R.string.player_resume_info, Formatters.formatClock(saved))
                            binding.playerResumeInfo.text = text
                            binding.playerResumeInfo.visibility = View.VISIBLE
                            announce(text)
                        }
                    }
                    if (playbackState == Player.STATE_ENDED) {
                        savePosition()
                    }
                    syncPlayButton()
                }

                override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                    binding.playerError.text = getString(R.string.player_unsupported)
                    binding.playerError.visibility = View.VISIBLE
                    announce(getString(R.string.player_unsupported))
                }
            })
            prepare()
        }
        player = exo
        binding.playerView.player = exo
        syncPlayButton()
    }

    private fun togglePlayback() {
        val exo = player ?: return
        if (exo.isPlaying) {
            exo.pause()
            savePosition()
            announce(getString(R.string.player_pause))
        } else {
            if (exo.playbackState == Player.STATE_ENDED) exo.seekTo(0)
            exo.play()
            announce(getString(R.string.player_play))
        }
        syncPlayButton()
    }

    private fun seekBy(deltaMs: Long) {
        val exo = player ?: return
        val target = (exo.currentPosition + deltaMs).coerceIn(0L, durationMs().coerceAtLeast(0L))
        exo.seekTo(target)
        showPosition(target, durationMs())
        savePosition()
        announce(
            getString(
                if (deltaMs < 0) R.string.player_rewind else R.string.player_forward
            ) + ", pozícia ${Formatters.formatDuration(target)}"
        )
    }

    private fun syncPlayButton() {
        val playing = player?.isPlaying == true
        binding.btnPlayPause.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        binding.btnPlayPause.contentDescription = item?.title?.let {
            getString(R.string.player_play_cd, it)
        }
    }

    private fun syncUi() {
        if (dragging) return
        val position = player?.currentPosition ?: 0L
        val duration = durationMs()
        binding.seekBar.progress = if (duration > 0L) {
            ((position * 1000L) / duration).toInt().coerceIn(0, 1000)
        } else 0
        showPosition(position, duration)
        syncPlayButton()
    }

    private fun showPosition(position: Long, duration: Long) {
        binding.playerPosition.text = getString(
            R.string.player_position, Formatters.formatClock(position), Formatters.formatClock(duration)
        )
        binding.seekBar.contentDescription = getString(
            R.string.player_seek_cd, Formatters.formatDuration(position), Formatters.formatDuration(duration)
        )
    }

    private fun durationMs(): Long = player?.duration?.takeIf { it > 0 } ?: item?.durationMs ?: 0L

    private fun progressToMs(progress: Int): Long = (durationMs() * progress) / 1000L

    private fun savePosition() {
        val found = item ?: return
        val exo = player ?: return
        val position = exo.currentPosition.coerceAtLeast(0L)
        val duration = exo.duration.coerceAtLeast(0L)
        if (position <= 0L && duration <= 0L) return
        app.store.update(found.id) {
            it.copy(playbackPositionMs = position, durationMs = duration)
        }
        item = app.store.find(found.id)
    }

    private fun shareFile(found: DownloadItem) {
        val uri = MediaStorage.uriForFile(this, found)
        if (uri == null) {
            showMessage(getString(R.string.share_no_app))
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = MediaStorage.mimeType(found.fileName)
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, found.title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, getString(R.string.share_chooser))
        runCatching { startActivity(chooser) }
            .onFailure { showMessage(getString(R.string.share_no_app)) }
    }

    private fun confirmDelete(found: DownloadItem) {
        AlertDialog.Builder(this)
            .setTitle(R.string.delete_confirm_title)
            .setMessage(getString(R.string.delete_confirm_message, found.title))
            .setPositiveButton(R.string.player_delete) { _, _ ->
                player?.release()
                player = null
                app.engine.cancel(found.id)
                MediaStorage.deleteOutput(this, found)
                app.store.remove(found.id)
                showMessage(getString(R.string.delete_done))
                finish()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    override fun onStop() {
        savePosition()
        player?.pause()
        super.onStop()
    }

    override fun onDestroy() {
        handler.removeCallbacks(updateTask)
        savePosition()
        player?.release()
        player = null
        super.onDestroy()
    }
}
