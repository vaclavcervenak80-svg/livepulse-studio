package sk.vasek.hesla.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import sk.vasek.hesla.R
import sk.vasek.hesla.data.PasswordEntry
import sk.vasek.hesla.data.PasswordFormInput
import sk.vasek.hesla.data.PasswordGenerator
import sk.vasek.hesla.data.PasswordValidator

@Composable
fun PasswordFormScreen(
    entryId: String?,
    viewModel: VaultViewModel,
    onSaved: () -> Unit,
    onBack: () -> Unit
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val existing = remember(entryId, state.entries) {
        entryId?.let { id -> state.entries.firstOrNull { it.id == id } }
    }
    val announce = rememberAnnouncer()

    var title by remember(existing) { mutableStateOf(existing?.title ?: "") }
    var username by remember(existing) { mutableStateOf(existing?.username ?: "") }
    var password by remember(existing) { mutableStateOf(existing?.password ?: "") }
    var website by remember(existing) { mutableStateOf(existing?.website ?: "") }
    var note by remember(existing) { mutableStateOf(existing?.note ?: "") }
    var showPassword by remember { mutableStateOf(false) }
    var submitted by remember { mutableStateOf(false) }
    val shownAnnouncement = stringResource(R.string.detail_password_shown)
    val hiddenAnnouncement = stringResource(R.string.detail_password_hidden)
    val generatedAnnouncement = stringResource(R.string.form_generated_announcement)
    val genericError = stringResource(R.string.error_generic)

    val input = PasswordFormInput(title, username, password, website, note)
    val validation = remember(input, submitted) {
        if (submitted) PasswordValidator.validateForm(input) else null
    }

    Scaffold(
        containerColor = StitchColors.Navy,
        topBar = {
            StitchTopBar(
                title = stringResource(if (existing == null) R.string.form_title_add else R.string.form_title_edit),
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
            StitchTextField(
                value = title,
                onValueChange = { title = it.take(PasswordValidator.MAX_TITLE_LENGTH) },
                label = stringResource(R.string.form_name),
                placeholder = stringResource(R.string.form_name_placeholder),
                isError = validation?.titleError == true,
                errorMessage = stringResource(R.string.form_error_name)
            )

            StitchTextField(
                value = username,
                onValueChange = { username = it },
                label = stringResource(R.string.form_username)
            )

            StitchTextField(
                value = password,
                onValueChange = { password = it.take(PasswordValidator.MAX_PASSWORD_LENGTH) },
                label = stringResource(R.string.form_password),
                placeholder = stringResource(R.string.form_password_placeholder),
                isError = validation?.passwordError == true,
                errorMessage = stringResource(R.string.form_error_password),
                visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                trailingIcon = {
                    StitchIconButton(
                        icon = if (showPassword) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                        description = stringResource(if (showPassword) R.string.detail_hide else R.string.detail_show),
                        onClick = {
                            showPassword = !showPassword
                            announce(if (showPassword) shownAnnouncement else hiddenAnnouncement)
                        }
                    )
                }
            )

            StitchSecondaryButton(
                text = stringResource(R.string.form_generate),
                icon = rememberVectorPainter(Icons.Filled.Refresh),
                onClick = {
                    password = PasswordGenerator.generate()
                    showPassword = true
                    announce(generatedAnnouncement)
                }
            )

            StitchTextField(
                value = website,
                onValueChange = { website = it },
                label = stringResource(R.string.form_website),
                isError = validation?.websiteError == true,
                errorMessage = stringResource(R.string.form_error_website),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri)
            )

            StitchTextField(
                value = note,
                onValueChange = { note = it.take(PasswordValidator.MAX_NOTE_LENGTH) },
                label = stringResource(R.string.form_note),
                singleLine = false
            )

            Spacer(Modifier.height(8.dp))

            StitchPrimaryButton(
                text = stringResource(R.string.form_save),
                onClick = {
                    submitted = true
                    val result = PasswordValidator.validateForm(input)
                    if (result.isValid) {
                        val entry = PasswordEntry(
                            id = existing?.id ?: java.util.UUID.randomUUID().toString(),
                            title = title.trim(),
                            username = username.trim(),
                            password = password,
                            website = website.trim(),
                            note = note.trim(),
                            createdAt = existing?.createdAt ?: 0L,
                            updatedAt = existing?.updatedAt ?: 0L
                        )
                        if (viewModel.saveEntry(entry) != null) onSaved()
                    } else {
                        announce(genericError)
                    }
                }
            )

            state.error?.let {
                Text(
                    text = it,
                    color = StitchColors.Error,
                    style = MaterialTheme.typography.bodyLarge
                )
            }

            Spacer(Modifier.height(24.dp))
        }
    }
}
