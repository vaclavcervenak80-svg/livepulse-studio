package sk.vasek.stahovac.ui.downloads

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import sk.vasek.stahovac.R
import sk.vasek.stahovac.domain.DownloadAction
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.ui.common.AppIcon
import sk.vasek.stahovac.ui.common.AppScreen
import sk.vasek.stahovac.ui.common.EmptyState
import sk.vasek.stahovac.ui.common.ErrorBox
import sk.vasek.stahovac.ui.common.GradientCtaButton
import sk.vasek.stahovac.ui.common.InfoBox
import sk.vasek.stahovac.ui.common.SectionCard
import sk.vasek.stahovac.ui.common.SmallActionButton
import sk.vasek.stahovac.ui.common.StateDot
import sk.vasek.stahovac.ui.common.rememberAnnouncer
import sk.vasek.stahovac.ui.theme.ErrorRed
import sk.vasek.stahovac.ui.theme.Primary
import sk.vasek.stahovac.ui.theme.Success
import sk.vasek.stahovac.ui.theme.Tertiary
import sk.vasek.stahovac.ui.theme.TrackColor

/**
 * Obrazovka aktívnych sťahovaní: presný priebeh, rýchlosť, odhad času
 * a ovládanie (pozastaviť / pokračovať / opakovať / zrušiť).
 */
@Composable
fun DownloadsScreen(
    onBack: () -> Unit,
    onOpenLibrary: () -> Unit,
    onInsertLink: () -> Unit
) {
    val viewModel: DownloadsViewModel = viewModel(factory = DownloadsViewModel.Factory)
    val rows by viewModel.rows.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val announcer = rememberAnnouncer()

    AppScreen(title = stringResource(R.string.downloads_heading), onBack = onBack) {
        if (rows.isEmpty()) {
            EmptyState(
                iconResId = R.drawable.ic_download,
                title = stringResource(R.string.downloads_empty_title),
                description = stringResource(R.string.downloads_empty),
                actionText = stringResource(R.string.main_insert_link),
                onAction = onInsertLink
            )
        } else {
            rows.forEach { row ->
                DownloadRowCard(
                    row = row,
                    onAction = { action, item ->
                        viewModel.perform(action, item)
                        announcer(actionAnnouncement(context, action, item))
                    },
                    onOpenLibrary = onOpenLibrary
                )
                Spacer(Modifier.height(14.dp))
            }

            if (rows.any { it.item.state == DownloadState.COMPLETED }) {
                InfoBox(message = stringResource(R.string.downloads_completed_hint))
                Spacer(Modifier.height(14.dp))
            }

            GradientCtaButton(
                text = stringResource(R.string.main_insert_link),
                onClick = onInsertLink,
                height = 64.dp,
                contentDescription = stringResource(R.string.main_insert_link_cd)
            )
        }

        Spacer(Modifier.height(8.dp))
    }
}

/** Jedna karta sťahovania. */
@Composable
private fun DownloadRowCard(
    row: DownloadRowUiState,
    onAction: (DownloadAction, DownloadItem) -> Unit,
    onOpenLibrary: () -> Unit
) {
    val item = row.item
    val context = LocalContext.current

    val percent = row.percent
    val percentText = percent?.let { context.getString(R.string.download_progress, it) }
        ?: context.getString(R.string.download_progress_unknown)
    val amountText = if (item.totalBytes != null && item.totalBytes > 0L) {
        context.getString(
            R.string.download_amount,
            Formatters.formatBytes(item.downloadedBytes),
            Formatters.formatBytes(item.totalBytes)
        )
    } else {
        context.getString(
            R.string.download_amount_partial,
            Formatters.formatBytes(item.downloadedBytes)
        )
    }
    val speedText = row.speedBytesPerSecond?.let {
        context.getString(R.string.download_speed, Formatters.formatBytes(it))
    } ?: context.getString(R.string.download_speed_unknown)
    val remainingText = row.etaMs?.let {
        context.getString(R.string.download_remaining, Formatters.formatDuration(it))
    } ?: context.getString(R.string.download_remaining_unknown)

    // Jeden zmyslový uzol pre čítačku obrazovky: názov, stav, priebeh,
    // veľkosť, rýchlosť a odhad zostávajúceho času naraz.
    val rowDescription = context.getString(
        R.string.download_row_cd,
        item.title,
        "${item.state.slovakLabel}. $percentText",
        amountText,
        speedText,
        remainingText
    )

    SectionCard {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .semantics(mergeDescendants = true) { contentDescription = rowDescription }
        ) {
            Row(verticalAlignment = Alignment.Top) {
                AppIcon(
                    resId = if (item.mediaKind == MediaKind.AUDIO) {
                        R.drawable.ic_audio
                    } else {
                        R.drawable.ic_video
                    },
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(28.dp)
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = item.title,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        StateDot(color = stateColor(item.state))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = "${item.state.slovakLabel} · $percentText",
                            style = MaterialTheme.typography.labelLarge,
                            color = stateColor(item.state)
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            if (percent != null) {
                LinearProgressIndicator(
                    progress = { percent / 100f },
                    color = if (item.state == DownloadState.FAILED) {
                        MaterialTheme.colorScheme.error
                    } else {
                        Primary
                    },
                    trackColor = TrackColor,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(10.dp)
                )
            } else if (item.state == DownloadState.DOWNLOADING) {
                LinearProgressIndicator(
                    color = Primary,
                    trackColor = TrackColor,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(10.dp)
                )
            }

            Spacer(Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = amountText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f, fill = false)
                )
                Spacer(Modifier.width(12.dp))
                Text(
                    text = percentText,
                    style = MaterialTheme.typography.labelLarge
                )
            }

            Spacer(Modifier.height(4.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = speedText,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = remainingText,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        item.error?.let { message ->
            Spacer(Modifier.height(12.dp))
            ErrorBox(message = message)
        }

        Spacer(Modifier.height(14.dp))
        DownloadActions(
            item = item,
            onAction = onAction,
            onOpenLibrary = onOpenLibrary
        )
    }
}

/** Ovládanie jedného sťahovania – každé tlačidlo má aspoň 48 dp. */
@Composable
private fun DownloadActions(
    item: DownloadItem,
    onAction: (DownloadAction, DownloadItem) -> Unit,
    onOpenLibrary: () -> Unit
) {
    val context = LocalContext.current
    val state = item.state

    if (state == DownloadState.COMPLETED) {
        SmallActionButton(
            text = stringResource(R.string.action_open_library),
            onClick = onOpenLibrary,
            contentDescription = context.getString(R.string.download_done_cd, item.title),
            primary = true,
            modifier = Modifier.fillMaxWidth()
        )
        return
    }

    val canPause = state == DownloadState.QUEUED || state == DownloadState.DOWNLOADING
    val canResume = state == DownloadState.PAUSED
    val canRetry = state == DownloadState.FAILED || state == DownloadState.CANCELLED
    val canCancel = state != DownloadState.CANCELLED

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        if (canPause) {
            SmallActionButton(
                text = stringResource(R.string.action_pause),
                onClick = { onAction(DownloadAction.PAUSE, item) },
                contentDescription = context.getString(R.string.action_pause_cd, item.title),
                icon = { AppIcon(R.drawable.ic_pause, null, Modifier.size(20.dp)) },
                modifier = Modifier.weight(1f)
            )
        }
        if (canResume) {
            SmallActionButton(
                text = stringResource(R.string.action_resume),
                onClick = { onAction(DownloadAction.RESUME, item) },
                contentDescription = context.getString(R.string.action_resume_cd, item.title),
                icon = { AppIcon(R.drawable.ic_play, null, Modifier.size(20.dp)) },
                primary = true,
                modifier = Modifier.weight(1f)
            )
        }
        if (canRetry) {
            SmallActionButton(
                text = stringResource(R.string.action_retry),
                onClick = { onAction(DownloadAction.RETRY, item) },
                contentDescription = context.getString(R.string.action_retry_cd, item.title),
                icon = { AppIcon(R.drawable.ic_retry, null, Modifier.size(20.dp)) },
                primary = true,
                modifier = Modifier.weight(1f)
            )
        }
        if (canCancel) {
            SmallActionButton(
                text = stringResource(R.string.action_cancel),
                onClick = { onAction(DownloadAction.CANCEL, item) },
                contentDescription = context.getString(R.string.action_cancel_cd, item.title),
                icon = { AppIcon(R.drawable.ic_close, null, Modifier.size(20.dp)) },
                modifier = Modifier.weight(1f)
            )
        }
    }
}

/** Farba stavu – vždy spolu s textovým popisom, nikdy sama osebe. */
@Composable
private fun stateColor(state: DownloadState) = when (state) {
    DownloadState.DOWNLOADING -> Primary
    DownloadState.QUEUED -> MaterialTheme.colorScheme.onSurfaceVariant
    DownloadState.PAUSED -> Tertiary
    DownloadState.COMPLETED -> Success
    DownloadState.FAILED -> ErrorRed
    DownloadState.CANCELLED -> MaterialTheme.colorScheme.onSurfaceVariant
}

/** Krátke potvrdenie akcie pre TalkBack (okamžité, nezávisí od priebehu). */
private fun actionAnnouncement(
    context: android.content.Context,
    action: DownloadAction,
    item: DownloadItem
): String = when (action) {
    DownloadAction.PAUSE -> context.getString(R.string.announce_pause, item.title)
    DownloadAction.RESUME -> context.getString(R.string.announce_resume, item.title)
    DownloadAction.CANCEL -> context.getString(R.string.announce_cancel, item.title)
    DownloadAction.RETRY -> context.getString(R.string.announce_retry, item.title)
    DownloadAction.START -> ""
}
