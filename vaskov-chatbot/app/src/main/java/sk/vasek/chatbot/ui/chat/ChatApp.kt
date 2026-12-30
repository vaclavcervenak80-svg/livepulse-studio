package sk.vasek.chatbot.ui.chat

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.sizeIn
import sk.vasek.chatbot.R
import sk.vasek.chatbot.domain.ChatUiState
import sk.vasek.chatbot.ui.settings.SettingsScreen

@Composable
fun ChatApp(
    uiState: ChatUiState,
    onDraftChange: (String) -> Unit,
    onSend: () -> Unit,
    onClearHistory: () -> Unit,
    onModelDraftChange: (String) -> Unit,
    onSaveModelName: () -> Unit,
    onPasteModelName: (String?) -> Unit,
    onClearModelDraft: () -> Unit,
    onConsumeAnnouncement: () -> Unit
) {
    var showSettings by rememberSaveable { mutableStateOf(false) }
    var showClearDialog by rememberSaveable { mutableStateOf(false) }
    val context = LocalContext.current

    var visibleAnnouncement by rememberSaveable { mutableStateOf("") }
    val incoming = when (uiState.lastAnnouncement) {
        "generating" -> stringResource(R.string.generating_reply)
        "reply_ready" -> stringResource(R.string.reply_ready)
        "history_cleared" -> stringResource(R.string.history_cleared)
        "model_saved" -> stringResource(R.string.model_name_saved)
        "model_pasted" -> stringResource(R.string.model_name_pasted)
        "empty_message" -> stringResource(R.string.error_empty_message)
        else -> ""
    }

    LaunchedEffect(incoming) {
        if (incoming.isNotBlank()) {
            visibleAnnouncement = incoming
            onConsumeAnnouncement()
        }
    }

    if (showClearDialog) {
        AlertDialog(
            onDismissRequest = { showClearDialog = false },
            title = { Text(stringResource(R.string.clear_history_title)) },
            text = { Text(stringResource(R.string.clear_history_message)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showClearDialog = false
                        onClearHistory()
                    },
                    modifier = Modifier.sizeIn(minHeight = 48.dp)
                ) {
                    Text(stringResource(R.string.confirm_clear))
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { showClearDialog = false },
                    modifier = Modifier.sizeIn(minHeight = 48.dp)
                ) {
                    Text(stringResource(R.string.cancel))
                }
            }
        )
    }

    if (showSettings) {
        SettingsScreen(
            uiState = uiState,
            announcement = visibleAnnouncement,
            onBack = { showSettings = false },
            onModelDraftChange = onModelDraftChange,
            onSaveModelName = onSaveModelName,
            onPasteModelName = onPasteModelName,
            onClearModelDraft = onClearModelDraft
        )
    } else {
        ChatScreen(
            uiState = uiState,
            announcement = visibleAnnouncement,
            onDraftChange = onDraftChange,
            onSend = onSend,
            onOpenSettings = { showSettings = true },
            onAskClearHistory = { showClearDialog = true },
            onCopyMessage = { text ->
                copyToClipboard(context, text)
                Toast.makeText(context, context.getString(R.string.message_copied), Toast.LENGTH_SHORT).show()
            }
        )
    }
}

fun copyToClipboard(context: Context, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    val clip = ClipData.newPlainText("vaskov_chatbot_reply", text)
    clipboard.setPrimaryClip(clip)
}
