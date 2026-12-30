package sk.vasek.hesla.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import sk.vasek.hesla.R
import sk.vasek.hesla.data.PasswordEntry
import java.text.DateFormat
import java.util.Date

@Composable
fun DetailScreen(
    entryId: String,
    viewModel: VaultViewModel,
    onEdit: (String) -> Unit,
    onDeleted: () -> Unit,
    onBack: () -> Unit
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val entry = remember(state.entries, entryId) { state.entries.firstOrNull { it.id == entryId } }
    val announce = rememberAnnouncer()
    val context = LocalContext.current

    var revealed by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    val passwordLabel = stringResource(R.string.detail_password)
    val hiddenLabel = stringResource(R.string.detail_hide)
    val shownAnnouncement = stringResource(R.string.detail_password_shown)
    val hiddenAnnouncement = stringResource(R.string.detail_password_hidden)
    val copiedAnnouncement = stringResource(R.string.detail_copied)

    Scaffold(
        containerColor = StitchColors.Navy,
        topBar = {
            StitchTopBar(
                title = stringResource(R.string.detail_title),
                onBack = onBack
            )
        }
    ) { padding ->
        if (entry == null) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(text = stringResource(R.string.detail_delete_confirm_title), style = MaterialTheme.typography.titleLarge)
                StitchSecondaryButton(text = stringResource(R.string.action_back), onClick = onBack)
            }
            return@Scaffold
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 20.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = entry.title,
                style = MaterialTheme.typography.displayLarge,
                modifier = Modifier.accessibleHeading(entry.title)
            )

            StitchCard {
                FieldLabel(stringResource(R.string.detail_username))
                if (entry.username.isNotBlank()) {
                    SelectableValue(entry.username, stringResource(R.string.detail_username))
                } else {
                    Text(text = "—", style = MaterialTheme.typography.bodyLarge)
                }

                Spacer(Modifier.height(16.dp))
                FieldLabel(stringResource(R.string.detail_password))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = if (revealed) entry.password else "••••••••••••",
                        style = MaterialTheme.typography.titleMedium,
                        color = StitchColors.Yellow,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .weight(1f)
                            .semantics {
                                contentDescription = if (revealed) {
                                    "$passwordLabel: ${entry.password}"
                                } else {
                                    "$passwordLabel: $hiddenLabel"
                                }
                            }
                    )
                    StitchIconButton(
                        icon = if (revealed) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                        description = stringResource(if (revealed) R.string.detail_hide else R.string.detail_show),
                        onClick = {
                            revealed = !revealed
                            announce(if (revealed) shownAnnouncement else hiddenAnnouncement)
                        }
                    )
                    StitchIconButton(
                        icon = Icons.Filled.ContentCopy,
                        description = stringResource(R.string.detail_copy),
                        onClick = {
                            copyToClipboard(context, entry.password)
                            announce(copiedAnnouncement)
                        }
                    )
                }

                if (entry.website.isNotBlank()) {
                    Spacer(Modifier.height(16.dp))
                    FieldLabel(stringResource(R.string.detail_website))
                    SelectableValue(entry.website, stringResource(R.string.detail_website))
                }

                if (entry.note.isNotBlank()) {
                    Spacer(Modifier.height(16.dp))
                    FieldLabel(stringResource(R.string.detail_note))
                    SelectableValue(entry.note, stringResource(R.string.detail_note))
                }
            }

            StitchCard {
                Text(
                    text = stringResource(R.string.detail_created) + ": " + formatTime(entry.createdAt),
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    text = stringResource(R.string.detail_updated) + ": " + formatTime(entry.updatedAt),
                    style = MaterialTheme.typography.bodyMedium
                )
            }

            StitchPrimaryButton(
                text = stringResource(R.string.detail_edit),
                contentDescription = stringResource(R.string.detail_edit) + ": " + entry.title,
                onClick = { onEdit(entry.id) }
            )

            StitchSecondaryButton(
                text = stringResource(R.string.detail_delete),
                icon = rememberVectorPainter(Icons.Filled.Delete),
                onClick = { confirmDelete = true }
            )

            Spacer(Modifier.height(24.dp))
        }
    }

    if (confirmDelete && entry != null) {
        AlertDialog(
            containerColor = StitchColors.NavySurface,
            titleContentColor = StitchColors.White,
            textContentColor = StitchColors.OffWhite,
            onDismissRequest = { confirmDelete = false },
            title = { Text(stringResource(R.string.detail_delete_confirm_title)) },
            text = { Text(stringResource(R.string.detail_delete_confirm_body, entry.title)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmDelete = false
                        if (viewModel.deleteEntry(entry.id)) onDeleted()
                    },
                    modifier = Modifier.sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
                ) {
                    Text(stringResource(R.string.detail_delete_confirm), color = StitchColors.Error)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { confirmDelete = false },
                    modifier = Modifier.sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
                ) {
                    Text(stringResource(R.string.detail_cancel), color = StitchColors.Yellow)
                }
            }
        )
    }
}

@Composable
private fun FieldLabel(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyMedium,
        color = StitchColors.Yellow,
        modifier = Modifier.semantics { contentDescription = text }
    )
}

@Composable
private fun SelectableValue(value: String, label: String) {
    Text(
        text = value,
        style = MaterialTheme.typography.bodyLarge,
        color = StitchColors.White,
        modifier = Modifier.semantics { contentDescription = "$label: $value" }
    )
}

private fun copyToClipboard(context: Context, value: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText("Moje heslá 2026", value))
}

private fun formatTime(timestamp: Long): String =
    if (timestamp <= 0L) "—" else DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(timestamp))
