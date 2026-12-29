package sk.vasek.stahovac.ui.player

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.PlaybackException
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.delay
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.MediaStorage
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.ui.common.AppIcon
import sk.vasek.stahovac.ui.common.AppScreen
import sk.vasek.stahovac.ui.common.ErrorBox
import sk.vasek.stahovac.ui.common.InfoBox
import sk.vasek.stahovac.ui.common.LoadingBox
import sk.vasek.stahovac.ui.common.SectionCard
import sk.vasek.stahovac.ui.common.SmallActionButton
import sk.vasek.stahovac.ui.common.rememberAnnouncer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton

/**
 * Spoľahlivý prehrávač: video aj zvuk, presná pozícia, posun ±10 s,
 * obnovenie uloženej pozície, zdieľanie a odstránenie.
 */
@Composable
fun PlayerScreen(
    itemId: String,
    onBack: () -> Unit,
    onDeleted: () -> Unit
) {
    val context = LocalContext.current
    val viewModel: PlayerViewModel = viewModel(factory = PlayerViewModel.Factory)
    val item by viewModel.item.collectAsStateWithLifecycle()
    val announcer = rememberAnnouncer()

    var isPlaying by remember { mutableStateOf(false) }
    var positionMs by remember { mutableLongStateOf(0L) }
    var durationMs by remember { mutableLongStateOf(0L) }
    var buffering by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var resumeNotice by remember { mutableStateOf<String?>(null) }
    var confirmDelete by rememberSaveable { mutableStateOf(false) }
    var dragging by remember { mutableStateOf(false) }
    var dragValue by remember { mutableFloatStateOf(0f) }

    val player = remember { ExoPlayer.Builder(context).build() }

    LaunchedEffect(itemId) { viewModel.load(itemId) }

    // Prepínač prehrávania + obnovenie uloženej pozície.
    DisposableEffect(player, item) {
        val target = item
        var restored = false
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                buffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    val currentDuration = player.duration
                    if (currentDuration > 0L) durationMs = currentDuration
                    if (!restored && target != null) {
                        restored = true
                        val saved = target.playbackPositionMs
                        if (saved > 1_000L &&
                            (currentDuration <= 0L || saved < currentDuration - 1_000L)
                        ) {
                            player.seekTo(saved)
                            val text = context.getString(
                                R.string.player_resume_info,
                                Formatters.formatClock(saved)
                            )
                            resumeNotice = text
                            announcer(text)
                        }
                    }
                }
            }

            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
            }

            override fun onPlayerError(error: PlaybackException) {
                failed = true
                buffering = false
            }
        }
        player.addListener(listener)

        onDispose {
            player.removeListener(listener)
            savePosition(viewModel, target, positionMs, durationMs)
        }
    }

    // Príprava zdroja.
    LaunchedEffect(player, item) {
        val target = item ?: return@LaunchedEffect
        val uri = MediaStorage.uriForFile(context, target)
        if (uri == null) {
            failed = true
            return@LaunchedEffect
        }
        player.setMediaItem(MediaItem.fromUri(uri))
        player.prepare()
    }

    // Priebeh prehrávania a pravidelné ukladanie pozície.
    LaunchedEffect(player) {
        var lastSavedAt = 0L
        while (true) {
            delay(500L)
            val position = player.currentPosition.coerceAtLeast(0L)
            positionMs = position
            val currentDuration = player.duration
            if (currentDuration > 0L) durationMs = currentDuration
            if (isPlaying && (position - lastSavedAt >= 5_000L || position < lastSavedAt)) {
                lastSavedAt = position
                item?.let { target ->
                    viewModel.savePosition(target.id, position, durationMs)
                }
            }
        }
    }

    // Uvoľnenie prehrávača pri zatvorení obrazovky.
    DisposableEffect(player) {
        onDispose { player.release() }
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(stringResource(R.string.delete_confirm_title)) },
            text = {
                Text(
                    stringResource(
                        R.string.delete_confirm_message,
                        item?.title.orEmpty()
                    )
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    if (viewModel.delete(itemId)) onDeleted()
                }) { Text(stringResource(R.string.player_delete)) }
            },
            dismissButton = {
                TextButton(onClick = { confirmDelete = false }) {
                    Text(stringResource(R.string.cancel))
                }
            }
        )
    }

    val target = item

    AppScreen(
        title = target?.title ?: stringResource(R.string.player_heading),
        onBack = onBack
    ) {
        if (target == null) {
            LoadingBox(text = stringResource(R.string.loading))
            return@AppScreen
        }

        MediaSurface(
            item = target,
            player = player,
            buffering = buffering && !failed
        )

        Spacer(Modifier.height(12.dp))

        SectionCard {
            Text(
                text = target.title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = listOfNotNull(
                    target.mediaKind.slovakLabel,
                    Formatters.formatBytes(
                        if (target.downloadedBytes > 0) target.downloadedBytes else target.totalBytes
                    ),
                    target.qualityLabel.ifBlank { null }
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            if (failed) {
                Spacer(Modifier.height(12.dp))
                ErrorBox(
                    message = stringResource(R.string.player_unsupported),
                    heading = stringResource(R.string.player_error_heading)
                )
            }

            resumeNotice?.let { notice ->
                Spacer(Modifier.height(12.dp))
                InfoBox(message = notice)
            }
        }

        Spacer(Modifier.height(16.dp))

        val position = if (dragging) dragValue else {
            if (durationMs > 0L) positionMs.toFloat() / durationMs.toFloat() else 0f
        }

        Slider(
            value = position.coerceIn(0f, 1f),
            onValueChange = { value ->
                dragging = true
                dragValue = value
            },
            onValueChangeFinished = {
                dragging = false
                val target1 = (dragValue * durationMs).toLong().coerceAtLeast(0L)
                player.seekTo(target1)
                positionMs = target1
                savePosition(viewModel, target, positionMs, durationMs)
                announcer(
                    context.getString(
                        R.string.player_position,
                        Formatters.formatClock(target1),
                        Formatters.formatClock(durationMs)
                    )
                )
            },
            modifier = Modifier
                .fillMaxWidth()
                .semantics {
                    stateDescription = context.getString(
                        R.string.player_seek_cd,
                        Formatters.formatClock(positionMs),
                        Formatters.formatClock(durationMs)
                    )
                }
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = Formatters.formatClock(positionMs),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = Formatters.formatClock(durationMs),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Spacer(Modifier.height(20.dp))

        // Ovládanie – veľké, dobre hmatateľné ciele.
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            RoundControlButton(
                iconRes = R.drawable.ic_rewind,
                contentDescription = context.getString(R.string.player_rewind_cd),
                size = 56.dp,
                onClick = {
                    seekBy(player, -10_000L) { positionMs = it }
                    announcer(
                        context.getString(R.string.player_rewind) +
                            ", pozícia " + Formatters.formatDuration(positionMs)
                    )
                }
            )
            Spacer(Modifier.width(24.dp))
            PlayPauseButton(
                playing = isPlaying,
                contentDescription = context.getString(R.string.player_play_cd, target.title),
                onClick = {
                    if (player.isPlaying) {
                        player.pause()
                        savePosition(viewModel, target, positionMs, durationMs)
                        announcer(context.getString(R.string.player_pause))
                    } else {
                        if (player.playbackState == Player.STATE_ENDED) player.seekTo(0)
                        player.play()
                        announcer(context.getString(R.string.player_play))
                    }
                }
            )
            Spacer(Modifier.width(24.dp))
            RoundControlButton(
                iconRes = R.drawable.ic_forward,
                contentDescription = context.getString(R.string.player_forward_cd),
                size = 56.dp,
                onClick = {
                    seekBy(player, 10_000L) { positionMs = it }
                    announcer(
                        context.getString(R.string.player_forward) +
                            ", pozícia " + Formatters.formatDuration(positionMs)
                    )
                }
            )
        }

        Spacer(Modifier.height(20.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            SmallActionButton(
                text = stringResource(R.string.player_share),
                contentDescription = context.getString(R.string.player_share_cd, target.title),
                icon = { AppIcon(R.drawable.ic_share, null, Modifier.size(20.dp)) },
                onClick = {
                    val intent = viewModel.shareIntent(target)
                    if (intent == null) {
                        announcer(context.getString(R.string.share_no_app))
                    } else {
                        val chooser = Intent.createChooser(
                            intent,
                            context.getString(R.string.share_chooser)
                        )
                        runCatching { context.startActivity(chooser) }
                            .onFailure { announcer(context.getString(R.string.share_no_app)) }
                    }
                },
                modifier = Modifier.weight(1f)
            )
            SmallActionButton(
                text = stringResource(R.string.player_delete),
                contentDescription = context.getString(R.string.player_delete_cd, target.title),
                icon = { AppIcon(R.drawable.ic_delete, null, Modifier.size(20.dp)) },
                onClick = { confirmDelete = true },
                modifier = Modifier.weight(1f)
            )
        }

        Spacer(Modifier.height(8.dp))
    }
}

/** Obrazovka prehrávania (video) alebo pevný vizuál pre zvuk. */
@Composable
private fun MediaSurface(
    item: DownloadItem,
    player: ExoPlayer,
    buffering: Boolean
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(220.dp)
            .background(Color.Black, RoundedCornerShape(16.dp))
    ) {
        if (item.mediaKind == MediaKind.AUDIO) {
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                AppIcon(
                    resId = R.drawable.ic_audio,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(64.dp)
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    text = stringResource(R.string.player_audio_placeholder),
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White
                )
            }
        } else {
            AndroidView(
                factory = { viewContext ->
                    PlayerView(viewContext).apply {
                        useController = false
                        this.player = player
                    }
                },
                update = { view -> view.player = player },
                modifier = Modifier.fillMaxSize()
            )
        }

        if (buffering) {
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .semantics { liveRegion = LiveRegionMode.Polite },
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                CircularProgressIndicator(color = Color.White, strokeWidth = 4.dp)
                Spacer(Modifier.height(10.dp))
                Text(
                    text = stringResource(R.string.player_buffering),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color.White
                )
            }
        }
    }
}

/** Veľké okrúhle tlačidlo prehrať/pozastaviť. */
@Composable
private fun PlayPauseButton(
    playing: Boolean,
    contentDescription: String,
    onClick: () -> Unit
) {
    Button(
        onClick = onClick,
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary
        ),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
        modifier = Modifier
            .size(76.dp)
            .semantics { this.contentDescription = contentDescription }
    ) {
        AppIcon(
            resId = if (playing) R.drawable.ic_pause else R.drawable.ic_play,
            contentDescription = null,
            tint = Color.White,
            modifier = Modifier.size(36.dp)
        )
    }
}

/** Malé okrúhle tlačidlo na posun o 10 sekúnd. */
@Composable
private fun RoundControlButton(
    iconRes: Int,
    contentDescription: String,
    size: androidx.compose.ui.unit.Dp,
    onClick: () -> Unit
) {
    Button(
        onClick = onClick,
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.secondaryContainer,
            contentColor = MaterialTheme.colorScheme.onSecondaryContainer
        ),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
        modifier = Modifier
            .size(size)
            .semantics { this.contentDescription = contentDescription }
    ) {
        AppIcon(
            resId = iconRes,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSecondaryContainer,
            modifier = Modifier.size(28.dp)
        )
    }
}

/** Posun prehrávania o zadaný čas s aktualizáciou zobrazenia. */
private fun seekBy(
    player: ExoPlayer,
    deltaMs: Long,
    onPosition: (Long) -> Unit
) {
    val current = player.currentPosition
    val duration = player.duration.takeIf { it > 0L } ?: 0L
    val target = (current + deltaMs).coerceIn(0L, duration)
    player.seekTo(target)
    onPosition(target)
}

/** Uloženie pozície pri zmene alebo zatvorení obrazovky. */
private fun savePosition(
    viewModel: PlayerViewModel,
    item: DownloadItem?,
    positionMs: Long,
    durationMs: Long
) {
    val target = item ?: return
    if (positionMs <= 0L && durationMs <= 0L) return
    viewModel.savePosition(target.id, positionMs, durationMs)
}
