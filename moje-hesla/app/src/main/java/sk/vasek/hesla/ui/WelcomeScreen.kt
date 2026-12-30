package sk.vasek.hesla.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import sk.vasek.hesla.BuildConfig
import sk.vasek.hesla.R
import sk.vasek.hesla.auth.GoogleAccount
import java.util.concurrent.Executors
import androidx.biometric.BiometricPrompt

@Composable
fun WelcomeScreen(
    viewModel: VaultViewModel,
    onUnlocked: () -> Unit
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scrollState = rememberScrollState()

    var pin by remember { mutableStateOf("") }
    var confirmPin by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }

    val isSetup = !state.hasVault
    val lockIconDescription = stringResource(R.string.content_icon_lock)
    val googleNotConfiguredText = stringResource(R.string.welcome_google_not_configured)
    val pinInvalidText = stringResource(R.string.welcome_pin_invalid)
    val pinMismatchText = stringResource(R.string.welcome_pin_mismatch)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scrollState),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(Modifier.height(36.dp))

        Icon(
            imageVector = Icons.Filled.Lock,
            contentDescription = lockIconDescription,
            tint = StitchColors.Yellow,
            modifier = Modifier
                .size(76.dp)
                .semantics { contentDescription = lockIconDescription }
        )

        Text(
            text = stringResource(R.string.welcome_title),
            style = MaterialTheme.typography.displayLarge,
            textAlign = TextAlign.Center,
            modifier = Modifier.accessibleHeading()
        )

        Text(
            text = stringResource(R.string.welcome_subtitle),
            style = MaterialTheme.typography.bodyLarge,
            textAlign = TextAlign.Center,
            color = StitchColors.Muted
        )

        Spacer(Modifier.height(12.dp))

        StitchCard {
            if (isSetup) {
                Text(
                    text = stringResource(R.string.welcome_set_pin),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.accessibleHeading()
                )
                Spacer(Modifier.height(12.dp))
                StitchTextField(
                    value = pin,
                    onValueChange = { pin = it.filter(Char::isDigit).take(8) },
                    label = stringResource(R.string.welcome_pin_hint),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                )
                Spacer(Modifier.height(12.dp))
                StitchTextField(
                    value = confirmPin,
                    onValueChange = { confirmPin = it.filter(Char::isDigit).take(8) },
                    label = stringResource(R.string.welcome_pin_confirm),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                )
                ErrorText(localError ?: state.error)

                Spacer(Modifier.height(16.dp))
                StitchPrimaryButton(
                    text = stringResource(R.string.welcome_set_pin),
                    contentDescription = stringResource(R.string.welcome_set_pin),
                    onClick = {
                        localError = when {
                            !validatePin(pin) -> pinInvalidText
                            pin != confirmPin -> pinMismatchText
                            else -> {
                                viewModel.setupPin(pin.toCharArray()) { onUnlocked() }
                                pin = ""
                                confirmPin = ""
                                null
                            }
                        }
                    }
                )
            } else {
                Text(
                    text = stringResource(R.string.welcome_unlock),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.accessibleHeading()
                )
                Spacer(Modifier.height(12.dp))
                StitchTextField(
                    value = pin,
                    onValueChange = { pin = it.filter(Char::isDigit).take(8) },
                    label = stringResource(R.string.welcome_pin_hint),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword)
                )
                ErrorText(localError ?: state.error)

                Spacer(Modifier.height(16.dp))
                StitchPrimaryButton(
                    text = stringResource(R.string.welcome_unlock),
                    onClick = {
                        if (!validatePin(pin)) {
                            localError = pinInvalidText
                        } else {
                            localError = null
                            viewModel.unlockWithPin(pin.toCharArray()) { onUnlocked() }
                            pin = ""
                        }
                    }
                )

                if (state.biometricEnabled && state.biometricAvailable) {
                    Spacer(Modifier.height(12.dp))
                    StitchSecondaryButton(
                        text = stringResource(R.string.welcome_biometric_unlock),
                        icon = rememberVectorPainter(Icons.Filled.Fingerprint),
                        onClick = {
                            launchBiometricUnlock(
                                context = context,
                                viewModel = viewModel,
                                onUnlocked = onUnlocked,
                                onError = { localError = it }
                            )
                        }
                    )
                    Text(
                        text = stringResource(R.string.welcome_biometric_subtitle),
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 8.dp)
                    )
                }
            }
        }

        if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) {
            Text(
                text = googleNotConfiguredText,
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Start,
                color = StitchColors.Muted,
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { contentDescription = googleNotConfiguredText }
            )
        }

        StitchSecondaryButton(
            text = stringResource(R.string.welcome_google_sign_in),
            icon = painterResource(R.drawable.ic_google),
            onClick = { viewModel.signInWithGoogle(context) }
        )

        state.googleAccount?.let { account -> GoogleAccountBadge(account) }

        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun ErrorText(message: String?) {
    if (message != null) {
        Text(
            text = message,
            color = StitchColors.Error,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 12.dp)
                .semantics { contentDescription = message }
        )
    }
}

@Composable
private fun GoogleAccountBadge(account: GoogleAccount) {
    val message = stringResource(R.string.welcome_google_signed_in, account.displayName ?: account.id)
    StitchCard {
        Text(
            text = message,
            style = MaterialTheme.typography.bodyLarge,
            color = StitchColors.Success,
            modifier = Modifier.semantics { contentDescription = message }
        )
    }
}

private fun validatePin(value: String): Boolean = value.length in 4..8 && value.all(Char::isDigit)

private fun launchBiometricUnlock(
    context: android.content.Context,
    viewModel: VaultViewModel,
    onUnlocked: () -> Unit,
    onError: (String) -> Unit
) {
    val activity = context as? FragmentActivity ?: run {
        onError(context.getString(R.string.error_generic))
        return
    }
    try {
        val cipher = viewModel.repositoryForBiometrics().prepareBiometricCipher()
        val prompt = BiometricPrompt(
            activity,
            Executors.newSingleThreadExecutor(),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val authCipher = result.cryptoObject?.cipher
                    if (authCipher == null) {
                        onError(activity.getString(R.string.error_generic))
                        return
                    }
                    activity.runOnUiThread {
                        runCatching {
                            viewModel.repositoryForBiometrics().unlockWithBiometric(authCipher)
                            viewModel.completeBiometricUnlock()
                        }.onSuccess { onUnlocked() }
                            .onFailure { onError(activity.getString(R.string.error_generic)) }
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (errorCode != BiometricPrompt.ERROR_USER_CANCELED &&
                        errorCode != BiometricPrompt.ERROR_NEGATIVE_BUTTON
                    ) {
                        activity.runOnUiThread { onError(errString.toString()) }
                    }
                }
            }
        )
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(activity.getString(R.string.welcome_biometric_unlock))
                .setSubtitle(activity.getString(R.string.welcome_biometric_subtitle))
                .setNegativeButtonText(activity.getString(R.string.detail_cancel))
                .build(),
            BiometricPrompt.CryptoObject(cipher)
        )
    } catch (_: Exception) {
        onError(activity.getString(R.string.error_generic))
    }
}
