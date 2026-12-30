package sk.vasek.hesla.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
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
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import sk.vasek.hesla.BuildConfig
import sk.vasek.hesla.R
import sk.vasek.hesla.data.PasswordValidator

@Composable
fun SettingsScreen(
    viewModel: VaultViewModel,
    onBack: () -> Unit
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val announce = rememberAnnouncer()

    var showChangePin by remember { mutableStateOf(false) }
    val biometricToggleDescription = stringResource(R.string.settings_biometric_toggle)
    val biometricEnabledLabel = stringResource(R.string.settings_biometric_enabled)
    val biometricDisabledLabel = stringResource(R.string.settings_biometric_disabled)
    val pinUpdatedAnnouncement = stringResource(R.string.settings_pin_updated)

    Scaffold(
        containerColor = StitchColors.Navy,
        topBar = {
            StitchTopBar(
                title = stringResource(R.string.settings_title),
                onBack = onBack
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 20.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            SectionHeading(stringResource(R.string.settings_security_heading))

            InfoCard(
                title = stringResource(R.string.settings_encryption_title),
                body = stringResource(R.string.settings_encryption_body)
            )
            InfoCard(
                title = stringResource(R.string.settings_no_network_title),
                body = stringResource(R.string.settings_no_network_body)
            )

            StitchCard {
                Text(
                    text = stringResource(R.string.settings_google_title),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.accessibleHeading()
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = stringResource(
                        if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank())
                            R.string.settings_google_configured
                        else R.string.settings_google_not_configured
                    ),
                    style = MaterialTheme.typography.bodyLarge,
                    color = StitchColors.Yellow
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = stringResource(R.string.settings_google_body),
                    style = MaterialTheme.typography.bodyMedium
                )
                state.googleAccount?.let { account ->
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = stringResource(R.string.welcome_google_signed_in, account.displayName ?: account.id),
                        style = MaterialTheme.typography.bodyLarge,
                        color = StitchColors.Success
                    )
                    Spacer(Modifier.height(8.dp))
                    StitchSecondaryButton(
                        text = stringResource(R.string.detail_cancel),
                        onClick = { viewModel.signOutGoogle(context) }
                    )
                }
            }

            StitchCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.settings_biometric_title),
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.accessibleHeading()
                        )
                        Text(
                            text = stringResource(R.string.settings_biometric_body),
                            style = MaterialTheme.typography.bodyMedium
                        )
                    }
                    Switch(
                        checked = state.biometricEnabled,
                        enabled = state.biometricAvailable,
                        onCheckedChange = { enabled ->
                            viewModel.setBiometricEnabled(enabled)
                        },
                        modifier = Modifier
                            .sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
                            .semantics {
                                contentDescription = biometricToggleDescription
                                stateDescription = if (state.biometricEnabled) biometricEnabledLabel else biometricDisabledLabel
                            }
                    )
                }
            }

            StitchCard {
                Text(
                    text = stringResource(R.string.settings_change_pin),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.accessibleHeading()
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = stringResource(R.string.settings_change_pin_body),
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(Modifier.height(12.dp))
                StitchSecondaryButton(
                    text = stringResource(R.string.settings_change_pin),
                    onClick = { showChangePin = true }
                )
            }

            SectionHeading(stringResource(R.string.settings_app_info))
            InfoCard(
                title = stringResource(R.string.app_name),
                body = stringResource(R.string.settings_version)
            )

            state.error?.let {
                Text(text = it, color = StitchColors.Error, style = MaterialTheme.typography.bodyLarge)
            }

            Spacer(Modifier.height(24.dp))
        }
    }

    if (showChangePin) {
        ChangePinDialog(
            onDismiss = { showChangePin = false },
            onConfirm = { oldPin, newPin ->
                if (viewModel.changePin(oldPin, newPin)) {
                    showChangePin = false
                    announce(pinUpdatedAnnouncement)
                }
            }
        )
    }
}

@Composable
private fun InfoCard(title: String, body: String) {
    StitchCard {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.accessibleHeading()
        )
        Spacer(Modifier.height(6.dp))
        Text(text = body, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun ChangePinDialog(
    onDismiss: () -> Unit,
    onConfirm: (CharArray, CharArray) -> Unit
) {
    var oldPin by remember { mutableStateOf("") }
    var newPin by remember { mutableStateOf("") }
    var confirmPin by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val pinInvalidText = stringResource(R.string.welcome_pin_invalid)
    val pinMismatchText = stringResource(R.string.welcome_pin_mismatch)

    AlertDialog(
        containerColor = StitchColors.NavySurface,
        titleContentColor = StitchColors.White,
        textContentColor = StitchColors.OffWhite,
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.settings_change_pin)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                StitchTextField(
                    value = oldPin,
                    onValueChange = { oldPin = it.filter(Char::isDigit).take(8) },
                    label = stringResource(R.string.welcome_unlock),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                )
                StitchTextField(
                    value = newPin,
                    onValueChange = { newPin = it.filter(Char::isDigit).take(8) },
                    label = stringResource(R.string.welcome_pin_hint),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                )
                StitchTextField(
                    value = confirmPin,
                    onValueChange = { confirmPin = it.filter(Char::isDigit).take(8) },
                    label = stringResource(R.string.welcome_pin_confirm),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                )
                error?.let { Text(it, color = StitchColors.Error) }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    error = when {
                        !PasswordValidator.validatePin(newPin) -> pinInvalidText
                        newPin != confirmPin -> pinMismatchText
                        else -> {
                            onConfirm(oldPin.toCharArray(), newPin.toCharArray())
                            null
                        }
                    }
                },
                modifier = Modifier.sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
            ) {
                Text(stringResource(R.string.action_ok), color = StitchColors.Yellow)
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
            ) {
                Text(stringResource(R.string.detail_cancel), color = StitchColors.White)
            }
        }
    )
}
