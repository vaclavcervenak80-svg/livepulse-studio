package sk.vasek.stahovac.ui.library

import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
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
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.ui.common.AppIcon
import sk.vasek.stahovac.ui.common.AppScreen
import sk.vasek.stahovac.ui.common.EmptyState
import sk.vasek.stahovac.ui.common.SectionCard
import sk.vasek.stahovac.ui.common.SectionDescription
import sk.vasek.stahovac.ui.common.rememberAnnouncer

/**
 * Knižnica stiahnutých médií: vyhľadávanie, filter, zoradenie,
 * premenovanie, zdieľanie a odstránenie.
 */
@Composable
fun LibraryScreen(
    onBack: () -> Unit,
    onOpenPlayer: (String) -> Unit
) {
    val viewModel: LibraryViewModel = viewModel(factory = LibraryViewModel.Factory)
    val query by viewModel.query.collectAsStateWithLifecycle()
    val filter by viewModel.filter.collectAsStateWithLifecycle()
    val sort by viewModel.sort.collectAsStateWithLifecycle()
    val rows by viewModel.rows.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val announcer = rememberAnnouncer()

    var renameTarget by remember { mutableStateOf<DownloadItem?>(null) }
    var deleteTarget by remember { mutableStateOf<DownloadItem?>(null) }
    var renameText by rememberSaveable { mutableStateOf("") }
    var renameError by remember { mutableStateOf(false) }
    var menuFor by remember { mutableStateOf<String?>(null) }

    fun share(item: DownloadItem) {
        val intent = viewModel.shareIntent(item)
        if (intent == null) {
            announcer(context.getString(R.string.share_no_app))
            return
        }
        val chooser = Intent.createChooser(intent, context.getString(R.string.share_chooser))
        runCatching { context.startActivity(chooser) }
            .onFailure { announcer(context.getString(R.string.share_no_app)) }
    }

    // Dialóg na premenovanie
    renameTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { renameTarget = null },
            title = { Text(stringResource(R.string.library_rename_title)) },
            text = {
                Column {
                    OutlinedTextField(
                        value = renameText,
                        onValueChange = {
                            renameText = it
                            renameError = false
                        },
                        label = { Text(stringResource(R.string.library_rename_label)) },
                        isError = renameError,
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (renameError) {
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = stringResource(R.string.library_rename_empty),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    if (viewModel.rename(target, renameText)) {
                        announcer(context.getString(R.string.library_rename_done))
                        renameTarget = null
                    } else {
                        renameError = true
                    }
                }) { Text(stringResource(R.string.save)) }
            },
            dismissButton = {
                TextButton(onClick = { renameTarget = null }) {
                    Text(stringResource(R.string.cancel))
                }
            }
        )
    }

    // Dialóg na potvrdenie odstránenia
    deleteTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text(stringResource(R.string.delete_confirm_title)) },
            text = {
                Text(stringResource(R.string.delete_confirm_message, target.title))
            },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.delete(target)
                    deleteTarget = null
                    announcer(context.getString(R.string.delete_done))
                }) { Text(stringResource(R.string.player_delete)) }
            },
            dismissButton = {
                TextButton(onClick = { deleteTarget = null }) {
                    Text(stringResource(R.string.cancel))
                }
            }
        )
    }

    AppScreen(title = stringResource(R.string.library_heading), onBack = onBack) {
        // Vyhľadávanie
        OutlinedTextField(
            value = query,
            onValueChange = viewModel::onQueryChange,
            label = { Text(stringResource(R.string.library_search_label)) },
            placeholder = { Text(stringResource(R.string.library_search_placeholder)) },
            singleLine = true,
            leadingIcon = {
                Icon(
                    imageVector = Icons.Filled.Search,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary
                )
            },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { viewModel.onQueryChange("") }) {
                        Icon(
                            imageVector = Icons.Filled.Close,
                            contentDescription = stringResource(R.string.library_search_clear_cd)
                        )
                    }
                }
            },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        )
        SectionDescription(
            text = stringResource(R.string.library_search_cd),
            modifier = Modifier.padding(top = 6.dp, start = 4.dp)
        )

        Spacer(Modifier.height(12.dp))

        // Filtre
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            LibraryFilter.entries.forEach { entry ->
                FilterChip(
                    selected = filter == entry,
                    onClick = { viewModel.setFilter(entry) },
                    label = {
                        Text(
                            text = stringResource(entry.labelRes),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    leadingIcon = if (filter == entry) {
                        {
                            Icon(
                                imageVector = Icons.Filled.Check,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    } else {
                        null
                    }
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        // Zoradenie a počet položiek
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            SortMenu(
                current = sort,
                onSelect = viewModel::setSort
            )
            Spacer(Modifier.weight(1f))
            Text(
                text = stringResource(R.string.library_count, rows.size),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Spacer(Modifier.height(14.dp))

        if (rows.isEmpty()) {
            if (query.isBlank() && filter == LibraryFilter.ALL) {
                EmptyState(
                    iconResId = R.drawable.ic_folder,
                    title = stringResource(R.string.library_empty),
                    description = stringResource(R.string.main_legal_note)
                )
            } else {
                EmptyState(
                    iconResId = R.drawable.ic_info,
                    title = stringResource(R.string.library_empty_filtered, query),
                    description = stringResource(R.string.library_search_cd)
                )
            }
        } else {
            rows.forEach { item ->
                LibraryRow(
                    item = item,
                    menuExpanded = menuFor == item.id,
                    onToggleMenu = { menuFor = if (menuFor == item.id) null else item.id },
                    onOpen = { onOpenPlayer(item.id) },
                    onRename = {
                        menuFor = null
                        renameText = item.title
                        renameError = false
                        renameTarget = item
                    },
                    onShare = {
                        menuFor = null
                        share(item)
                    },
                    onDelete = {
                        menuFor = null
                        deleteTarget = item
                    }
                )
                Spacer(Modifier.height(14.dp))
            }
        }

        Spacer(Modifier.height(8.dp))
    }
}

/** Jedna položka knižnice. */
@Composable
private fun LibraryRow(
    item: DownloadItem,
    menuExpanded: Boolean,
    onToggleMenu: () -> Unit,
    onOpen: () -> Unit,
    onRename: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit
) {
    val context = LocalContext.current
    val sizeText = Formatters.formatBytes(
        if (item.downloadedBytes > 0) item.downloadedBytes else item.totalBytes
    )
    val resumeText = if (item.playbackPositionMs > 0L) {
        context.getString(
            R.string.library_resume_badge,
            Formatters.formatClock(item.playbackPositionMs)
        )
    } else {
        ""
    }
    val description = context.getString(
        R.string.library_item_cd,
        item.title,
        item.mediaKind.slovakLabel,
        sizeText,
        resumeText
    )

    SectionCard(contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .weight(1f)
                    .clickable(onClick = onOpen)
                    .semantics(mergeDescendants = true) { contentDescription = description }
                    .padding(4.dp)
            ) {
                AppIcon(
                    resId = if (item.mediaKind == MediaKind.AUDIO) {
                        R.drawable.ic_audio
                    } else {
                        R.drawable.ic_video
                    },
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(30.dp)
                )
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(
                        text = item.title,
                        style = MaterialTheme.typography.titleSmall,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = listOfNotNull(
                            item.mediaKind.slovakLabel,
                            sizeText,
                            item.qualityLabel.ifBlank { null }
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (resumeText.isNotBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = resumeText,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            IconButton(onClick = onToggleMenu) {
                Icon(
                    imageVector = Icons.Filled.MoreVert,
                    contentDescription = context.getString(R.string.library_actions_cd, item.title),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            DropdownMenu(expanded = menuExpanded, onDismissRequest = { onToggleMenu() }) {
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.library_rename)) },
                    leadingIcon = {
                        Icon(Icons.Filled.Edit, contentDescription = null)
                    },
                    modifier = Modifier.semantics {
                        contentDescription = context.getString(R.string.library_rename_cd, item.title)
                    },
                    onClick = onRename
                )
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.player_share)) },
                    leadingIcon = {
                        Icon(Icons.Filled.Share, contentDescription = null)
                    },
                    modifier = Modifier.semantics {
                        contentDescription = context.getString(R.string.library_share_cd, item.title)
                    },
                    onClick = onShare
                )
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.player_delete)) },
                    leadingIcon = {
                        Icon(Icons.Filled.Delete, contentDescription = null)
                    },
                    modifier = Modifier.semantics {
                        contentDescription = context.getString(R.string.library_delete_cd, item.title)
                    },
                    onClick = onDelete
                )
            }
        }
    }
}

/** Voľba zoradenia s aktuálnou hodnotou v popise pre TalkBack. */
@Composable
private fun SortMenu(
    current: LibrarySort,
    onSelect: (LibrarySort) -> Unit
) {
    val context = LocalContext.current
    var expanded by remember { mutableStateOf(false) }
    val currentLabel = stringResource(current.labelRes)

    androidx.compose.foundation.layout.Box {
        OutlinedButton(
            onClick = { expanded = true },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.semantics {
                contentDescription = context.getString(R.string.library_sort_cd, currentLabel)
            }
        ) {
            Text(text = currentLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.width(6.dp))
            Icon(
                imageVector = Icons.Filled.ArrowDropDown,
                contentDescription = null,
                modifier = Modifier.size(24.dp)
            )
        }

        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            LibrarySort.entries.forEach { entry ->
                DropdownMenuItem(
                    text = { Text(stringResource(entry.labelRes)) },
                    trailingIcon = {
                        if (entry == current) {
                            Icon(
                                imageVector = Icons.Filled.Check,
                                contentDescription = null
                            )
                        }
                    },
                    onClick = {
                        expanded = false
                        onSelect(entry)
                    }
                )
            }
        }
    }
}
