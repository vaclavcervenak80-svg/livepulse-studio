package sk.vasek.stahovac.ui.settings

import android.os.Build
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import sk.vasek.stahovac.R
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.StorageLocation
import sk.vasek.stahovac.domain.TextScale
import sk.vasek.stahovac.ui.common.AppScreen
import sk.vasek.stahovac.ui.common.SectionCard
import sk.vasek.stahovac.ui.common.SectionDescription
import sk.vasek.stahovac.ui.common.SectionTitle
import sk.vasek.stahovac.ui.common.rememberAnnouncer

/** Ktorý výber sa práve zobrazuje. */
private enum class Choice { QUALITY, TEXT_SCALE, STORAGE }

/**
 * Nastavenia: kvalita, sieť, hovorený priebeh, veľkosť textu, úložisko.
 * Každý prvok má slovenský popis a stav, ktorý nezávisí od farby.
 */
@Composable
fun SettingsScreen(onBack: () -> Unit) {
    val viewModel: SettingsViewModel = viewModel(factory = SettingsViewModel.Factory)
    val context = LocalContext.current
    val announcer = rememberAnnouncer()

    var choice by remember { mutableStateOf<Choice?>(null) }

    // Voľby pre jednotlivé dialógy.
    val storageOptions = if (Build.VERSION.SDK_INT >= 29) {
        StorageLocation.entries
    } else {
        listOf(StorageLocation.APP_FILES)
    }

    choice?.let { current ->
        val titleRes = when (current) {
            Choice.QUALITY -> R.string.settings_quality
            Choice.TEXT_SCALE -> R.string.settings_text_scale
            Choice.STORAGE -> R.string.settings_storage
        }
        val options: List<Pair<String, String>> = when (current) {
            Choice.QUALITY -> QualityPreference.entries.map { it.key to it.slovakLabel }
            Choice.TEXT_SCALE -> TextScale.entries.map { it.key to it.slovakLabel }
            Choice.STORAGE -> storageOptions.map { it.key to it.slovakLabel }
        }
        val selectedKey = when (current) {
            Choice.QUALITY -> viewModel.defaultQuality.key
            Choice.TEXT_SCALE -> viewModel.textScale.key
            Choice.STORAGE -> viewModel.storageLocation.key
        }

        SingleChoiceDialog(
            title = context.getString(titleRes),
            options = options,
            selectedKey = selectedKey,
            onSelect = { key ->
                when (current) {
                    Choice.QUALITY -> {
                        val value = QualityPreference.fromKey(key)
                        viewModel.updateDefaultQuality(value)
                        announcer(context.getString(R.string.announce_quality, value.slovakLabel))
                    }
                    Choice.TEXT_SCALE -> {
                        val value = TextScale.fromKey(key)
                        viewModel.updateTextScale(value)
                        announcer(context.getString(R.string.announce_text_scale, value.slovakLabel))
                    }
                    Choice.STORAGE -> {
                        val value = StorageLocation.fromKey(key)
                        viewModel.updateStorageLocation(value)
                        announcer(context.getString(R.string.announce_storage, value.slovakLabel))
                    }
                }
                choice = null
            },
            onDismiss = { choice = null }
        )
    }

    AppScreen(title = stringResource(R.string.settings_heading), onBack = onBack) {
        SectionCard {
            SectionTitle(text = stringResource(R.string.settings_download_group))
            Spacer(Modifier.height(12.dp))

            ValueRow(
                title = stringResource(R.string.settings_quality),
                value = viewModel.defaultQuality.slovakLabel,
                contentDescription = stringResource(R.string.settings_quality_cd),
                onClick = { choice = Choice.QUALITY }
            )

            Spacer(Modifier.height(8.dp))
            HorizontalRule()
            Spacer(Modifier.height(8.dp))

            SwitchRow(
                title = stringResource(R.string.settings_wifi),
                description = stringResource(R.string.settings_wifi_desc),
                checked = viewModel.wifiOnly,
                onCheckedChange = viewModel::updateWifiOnly
            )

            Spacer(Modifier.height(8.dp))
            HorizontalRule()
            Spacer(Modifier.height(8.dp))

            SwitchRow(
                title = stringResource(R.string.settings_spoken_progress),
                description = stringResource(R.string.settings_spoken_progress_desc),
                checked = viewModel.spokenProgress,
                onCheckedChange = viewModel::updateSpokenProgress
            )
        }

        Spacer(Modifier.height(16.dp))

        SectionCard {
            SectionTitle(text = stringResource(R.string.settings_accessibility_group))
            Spacer(Modifier.height(12.dp))

            ValueRow(
                title = stringResource(R.string.settings_text_scale),
                value = viewModel.textScale.slovakLabel,
                contentDescription = stringResource(R.string.settings_text_scale_cd),
                onClick = { choice = Choice.TEXT_SCALE }
            )

            Spacer(Modifier.height(8.dp))
            SectionDescription(text = stringResource(R.string.settings_text_scale_note))
        }

        Spacer(Modifier.height(16.dp))

        SectionCard {
            SectionTitle(text = stringResource(R.string.settings_storage_group))
            Spacer(Modifier.height(12.dp))

            ValueRow(
                title = stringResource(R.string.settings_storage),
                value = viewModel.storageLocation.slovakLabel,
                contentDescription = stringResource(R.string.settings_storage_cd),
                onClick = { choice = Choice.STORAGE }
            )

            if (Build.VERSION.SDK_INT < 29) {
                Spacer(Modifier.height(8.dp))
                SectionDescription(text = stringResource(R.string.settings_storage_note))
            }
        }

        Spacer(Modifier.height(16.dp))

        SectionCard {
            SectionTitle(text = stringResource(R.string.settings_about_group))
            Spacer(Modifier.height(10.dp))
            SectionDescription(text = stringResource(R.string.settings_about))
        }

        Spacer(Modifier.height(8.dp))
    }
}

/** Riadok s hodnotou – otvorí dialóg s voľbami. */
@Composable
private fun ValueRow(
    title: String,
    value: String,
    contentDescription: String,
    onClick: () -> Unit
) {
    val context = LocalContext.current
    val spoken = "$title. $contentDescription. " +
        context.getString(R.string.settings_current_value, value)

    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp)
            .semantics(mergeDescendants = true) { this.contentDescription = spoken }
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.titleSmall)
            Text(
                text = contentDescription,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Spacer(Modifier.width(12.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.primary,
            fontWeight = FontWeight.Medium,
            maxLines = 2
        )
    }
}

/** Prepínač s textovým popisom stavu (nie iba farbou). */
@Composable
private fun SwitchRow(
    title: String,
    description: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .selectable(
                selected = checked,
                role = Role.Switch,
                onClick = { onCheckedChange(!checked) }
            )
            .padding(vertical = 6.dp)
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.height(2.dp))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Spacer(Modifier.width(12.dp))
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedTrackColor = MaterialTheme.colorScheme.primary
            )
        )
    }
}

/** Jemný oddeľovač vnútri karty. */
@Composable
private fun HorizontalRule() {
    androidx.compose.material3.HorizontalDivider(
        color = MaterialTheme.colorScheme.outlineVariant
    )
}

/** Dialóg s jednou voľbou – používa sa pre kvalitu, veľkosť textu a úložisko. */
@Composable
private fun SingleChoiceDialog(
    title: String,
    options: List<Pair<String, String>>,
    selectedKey: String,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                options.forEach { (key, label) ->
                    val isSelected = key == selectedKey
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .selectable(
                                selected = isSelected,
                                role = Role.RadioButton,
                                onClick = { onSelect(key) }
                            )
                            .padding(vertical = 12.dp)
                    ) {
                        RadioButton(selected = isSelected, onClick = null)
                        Spacer(Modifier.width(12.dp))
                        Text(
                            text = label,
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) }
        },
        shape = RoundedCornerShape(24.dp)
    )
}
