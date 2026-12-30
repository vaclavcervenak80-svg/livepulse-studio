package sk.vasek.chatbot.ui.settings

import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import sk.vasek.chatbot.R
import sk.vasek.chatbot.domain.ChatUiState
import sk.vasek.chatbot.domain.ModelNameValidator
import sk.vasek.chatbot.ui.theme.MidnightSoft
import sk.vasek.chatbot.ui.theme.TealDark
import sk.vasek.chatbot.ui.theme.TealPrimary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SettingsScreen(
    uiState: ChatUiState,
    announcement: String,
    onBack: () -> Unit,
    onModelDraftChange: (String) -> Unit,
    onSaveModelName: () -> Unit,
    onPasteModelName: (String?) -> Unit,
    onClearModelDraft: () -> Unit
) {
    val context = LocalContext.current
    val backLabel = stringResource(R.string.back_to_chat)
    val modelLabel = stringResource(R.string.model_name_label)
    val pasteLabel = stringResource(R.string.paste_model_name)
    val clearLabel = stringResource(R.string.clear_model_name)
    val saveLabel = stringResource(R.string.save_model_name)

    val errorText = when (uiState.modelError) {
        "empty" -> stringResource(R.string.model_name_empty_error)
        "clipboard_empty" -> stringResource(R.string.clipboard_empty_error)
        "too_long" -> "Názov modelu môže mať najviac ${ModelNameValidator.MAX_LENGTH} znakov."
        else -> null
    }

    Scaffold(
        topBar = {
            CenterAlignedTopAppBar(
                colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                    containerColor = MidnightSoft,
                    titleContentColor = Color.White,
                    navigationIconContentColor = Color.White
                ),
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier
                            .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                            .semantics { contentDescription = backLabel }
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = null,
                            tint = Color.White
                        )
                    }
                },
                title = {
                    Text(
                        text = stringResource(R.string.settings_title),
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.semantics { heading() }
                    )
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 20.dp)
        ) {
            Text(
                text = announcement,
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.bodyMedium,
                color = TealDark
            )

            Text(
                text = stringResource(R.string.settings_intro),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(20.dp))

            SectionCard(title = stringResource(R.string.model_name_label)) {
                Text(
                    text = stringResource(R.string.model_name_supporting),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = uiState.modelDraft,
                    onValueChange = onModelDraftChange,
                    label = { Text(modelLabel) },
                    placeholder = { Text(stringResource(R.string.model_name_placeholder)) },
                    isError = errorText != null,
                    supportingText = {
                        if (errorText != null) {
                            Text(
                                text = errorText,
                                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
                            )
                        }
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .semantics { contentDescription = modelLabel }
                )
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = {
                            val clip = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                            val text = clip?.primaryClip
                                ?.takeIf { it.itemCount > 0 }
                                ?.getItemAt(0)
                                ?.coerceToText(context)
                                ?.toString()
                            onPasteModelName(text)
                            if (text.isNullOrBlank()) {
                                Toast.makeText(
                                    context,
                                    context.getString(R.string.clipboard_empty_error),
                                    Toast.LENGTH_SHORT
                                ).show()
                            }
                        },
                        modifier = Modifier
                            .sizeIn(minHeight = 48.dp)
                            .weight(1f)
                            .semantics { contentDescription = pasteLabel }
                    ) {
                        Icon(
                            imageVector = Icons.Filled.ContentPaste,
                            contentDescription = null
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.paste_model_name))
                    }
                    Spacer(Modifier.width(8.dp))
                    OutlinedButton(
                        onClick = onClearModelDraft,
                        modifier = Modifier
                            .sizeIn(minHeight = 48.dp)
                            .semantics { contentDescription = clearLabel }
                    ) {
                        Icon(
                            imageVector = Icons.Filled.DeleteOutline,
                            contentDescription = null
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.clear_model_name))
                    }
                }
                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = {
                        onSaveModelName()
                        if (ModelNameValidator.validate(uiState.modelDraft) is ModelNameValidator.ValidationResult.Valid) {
                            Toast.makeText(
                                context,
                                context.getString(R.string.model_name_saved),
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = 48.dp)
                        .semantics { contentDescription = saveLabel },
                    colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                        containerColor = TealPrimary
                    )
                ) {
                    Text(stringResource(R.string.save_model_name))
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    text = stringResource(
                        R.string.model_in_use,
                        uiState.modelName.ifBlank { ChatUiState.DEFAULT_MODEL_NAME }
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(Modifier.height(20.dp))

            SectionCard(title = stringResource(R.string.about_title)) {
                Text(
                    text = stringResource(R.string.about_text),
                    style = MaterialTheme.typography.bodyLarge
                )
            }

            Spacer(Modifier.height(20.dp))

            SectionCard(title = stringResource(R.string.accessibility_title)) {
                Text(
                    text = stringResource(R.string.accessibility_text),
                    style = MaterialTheme.typography.bodyLarge
                )
            }
        }
    }
}

@Composable
private fun SectionCard(
    title: String,
    content: @Composable () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(20.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.semantics { heading() }
            )
            Spacer(Modifier.height(12.dp))
            content()
        }
    }
}
