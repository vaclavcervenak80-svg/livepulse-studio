package sk.vasek.stahovac.ui.link

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import sk.vasek.stahovac.R
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.QualityOption
import sk.vasek.stahovac.ui.common.AppIcon
import sk.vasek.stahovac.ui.common.AppScreen
import sk.vasek.stahovac.ui.common.ErrorBox
import sk.vasek.stahovac.ui.common.GradientCtaButton
import sk.vasek.stahovac.ui.common.InfoBox
import sk.vasek.stahovac.ui.common.LoadingBox
import sk.vasek.stahovac.ui.common.SectionCard
import sk.vasek.stahovac.ui.common.SectionDescription
import sk.vasek.stahovac.ui.common.SectionTitle
import sk.vasek.stahovac.ui.common.SmallActionButton
import sk.vasek.stahovac.ui.common.rememberAnnouncer
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.background
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults

/**
 * Obrazovka vkladania odkazu.
 *
 * Poradie krokov je zámerne lineárne a zrozumiteľné aj bez obrazu:
 * 1) schránka, 2) overenie odkazu, 3) výsledok a výber kvality, 4) spustenie.
 * Každý krok má slovenský popis pre TalkBack a živé oznámenia o stave.
 */
@Composable
fun LinkScreen(
    initialUrl: String,
    onBack: () -> Unit,
    onDownloadStarted: () -> Unit
) {
    val viewModel: LinkViewModel = viewModel(factory = LinkViewModel.Factory)
    val url by viewModel.url.collectAsStateWithLifecycle()
    val state by viewModel.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val announcer = rememberAnnouncer()

    LaunchedEffect(initialUrl) {
        if (initialUrl.isNotBlank()) {
            announcer(context.getString(R.string.link_shared_received))
            viewModel.acceptSharedUrl(initialUrl)
        }
    }

    val checking = state is LinkUiState.Checking

    // Oznámenie výsledku overenia pre čítačku obrazovky.
    LaunchedEffect(state) {
        val ready = state as? LinkUiState.Ready ?: return@LaunchedEffect
        val typeText = ready.inspection.contentType ?: ready.inspection.kind.slovakLabel
        val sizeText = ready.inspection.sizeBytes?.let { Formatters.formatBytes(it) }
            ?: context.getString(R.string.link_size_unknown)
        announcer(
            context.getString(
                R.string.link_announce_ready,
                ready.inspection.title,
                typeText,
                sizeText
            )
        )
    }

    AppScreen(title = stringResource(R.string.link_heading), onBack = onBack) {
        InfoBox(message = stringResource(R.string.link_legal_banner))

        Spacer(Modifier.height(16.dp))

        SectionCard {
            OutlinedTextField(
                value = url,
                onValueChange = viewModel::onUrlChange,
                label = { Text(stringResource(R.string.link_field_label)) },
                placeholder = { Text(stringResource(R.string.link_field_hint)) },
                singleLine = true,
                isError = state is LinkUiState.Failed,
                enabled = !checking,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Done
                ),
                keyboardActions = KeyboardActions(onDone = { viewModel.check() }),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(Modifier.height(8.dp))
            SectionDescription(text = stringResource(R.string.link_field_cd))

            Spacer(Modifier.height(16.dp))

            OutlinedButton(
                onClick = {
                    viewModel.pasteFromClipboard(clipboard.getText()?.text?.toString())
                },
                enabled = !checking,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                shape = RoundedCornerShape(20.dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    horizontal = 20.dp,
                    vertical = 14.dp
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(60.dp)
                    .semantics { contentDescription = context.getString(R.string.link_paste_cd) }
            ) {
                AppIcon(
                    resId = R.drawable.ic_clipboard,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(26.dp)
                )
                Spacer(Modifier.width(12.dp))
                Text(
                    text = stringResource(R.string.link_paste),
                    style = MaterialTheme.typography.titleMedium
                )
            }

            Spacer(Modifier.height(12.dp))

            CheckButton(
                checking = checking,
                onClick = { viewModel.check() },
                contentDescription = stringResource(R.string.link_check_cd)
            )
        }

        when (val current = state) {
            is LinkUiState.Idle -> Unit

            is LinkUiState.Checking -> {
                Spacer(Modifier.height(8.dp))
                LoadingBox(text = stringResource(R.string.link_checking))
            }

            is LinkUiState.Failed -> {
                Spacer(Modifier.height(16.dp))
                ErrorBox(
                    message = current.message,
                    heading = if (current.rejected) {
                        stringResource(R.string.link_rejected_heading)
                    } else {
                        stringResource(R.string.error_heading)
                    }
                )
            }

            is LinkUiState.Ready -> {
                Spacer(Modifier.height(16.dp))
                ReadyContent(
                    state = current,
                    onSelected = viewModel::selectOption,
                    onStartDownload = {
                        val item = viewModel.startDownload()
                        if (item != null) {
                            announcer(context.getString(R.string.download_started, item.title))
                            onDownloadStarted()
                        }
                    }
                )
            }
        }

        Spacer(Modifier.height(16.dp))
    }
}

/** Tlačidlo „Skontrolovať odkaz“ s priebežným stavom. */
@Composable
private fun CheckButton(
    checking: Boolean,
    onClick: () -> Unit,
    contentDescription: String
) {
    val shape = RoundedCornerShape(20.dp)
    Button(
        onClick = onClick,
        enabled = !checking,
        shape = shape,
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary
        ),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(
            horizontal = 20.dp,
            vertical = 14.dp
        ),
        modifier = Modifier
            .fillMaxWidth()
            .height(60.dp)
            .semantics { this.contentDescription = contentDescription }
    ) {
        if (checking) {
            CircularProgressIndicator(
                modifier = Modifier.size(22.dp),
                color = MaterialTheme.colorScheme.onPrimary,
                strokeWidth = 2.5.dp
            )
        } else {
            Icon(
                imageVector = Icons.Filled.Check,
                contentDescription = null,
                modifier = Modifier.size(26.dp)
            )
        }
        Spacer(Modifier.width(12.dp))
        Text(
            text = if (checking) {
                stringResource(R.string.link_checking)
            } else {
                stringResource(R.string.link_check)
            },
            style = MaterialTheme.typography.titleMedium,
            maxLines = 1
        )
    }
}

/** Výsledok overenia: informácie, výber kvality a tlačidlo ďalšieho kroku. */
@Composable
private fun ReadyContent(
    state: LinkUiState.Ready,
    onSelected: (String) -> Unit,
    onStartDownload: () -> Unit
) {
    SectionCard {
        SectionTitle(text = stringResource(R.string.link_preview_heading))
        Spacer(Modifier.height(10.dp))
        SectionDescription(
            text = stringResource(
                R.string.link_name,
                state.inspection.title
            )
        )
        SectionDescription(
            text = stringResource(
                R.string.link_type,
                state.inspection.contentType ?: state.inspection.kind.slovakLabel
            )
        )
        val sizeText = state.inspection.sizeBytes?.let { Formatters.formatBytes(it) }
        SectionDescription(
            text = if (sizeText != null) {
                stringResource(R.string.link_size, sizeText)
            } else {
                stringResource(R.string.link_size_unknown)
            }
        )

        if (state.inspection.options.size > 1) {
            Spacer(Modifier.height(16.dp))
            SectionTitle(text = stringResource(R.string.link_quality_heading))
            Spacer(Modifier.height(4.dp))
            state.inspection.options.forEach { option ->
                QualityRow(
                    option = option,
                    selected = option.id == state.selectedOptionId,
                    onSelect = { onSelected(option.id) }
                )
            }
        }
    }

    Spacer(Modifier.height(16.dp))
    InfoBox(message = stringResource(R.string.link_next_step))

    Spacer(Modifier.height(16.dp))
    GradientCtaButton(
        text = stringResource(R.string.link_start_download),
        onClick = onStartDownload,
        height = 72.dp,
        contentDescription = stringResource(R.string.link_start_download_cd)
    )
}

/** Jedna voľba kvality – samostatný, jasne označený dotykový cieľ. */
@Composable
private fun QualityRow(
    option: QualityOption,
    selected: Boolean,
    onSelect: () -> Unit
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .selectable(selected = selected, role = Role.RadioButton, onClick = onSelect)
            .padding(vertical = 10.dp)
    ) {
        RadioButton(selected = selected, onClick = null)
        Spacer(Modifier.width(12.dp))
        androidx.compose.foundation.layout.Column {
            Text(text = option.label, style = MaterialTheme.typography.titleSmall)
            if (option.detail.isNotBlank()) {
                Text(
                    text = option.detail,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}
