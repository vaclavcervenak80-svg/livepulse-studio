package sk.vasek.stahovac.ui.home

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import sk.vasek.stahovac.R
import sk.vasek.stahovac.ui.common.AppIcon
import sk.vasek.stahovac.ui.common.AppScreen
import sk.vasek.stahovac.ui.common.GradientCtaButton
import sk.vasek.stahovac.ui.common.InfoBox
import sk.vasek.stahovac.ui.common.NeutralCtaButton
import sk.vasek.stahovac.ui.common.SectionCard
import sk.vasek.stahovac.ui.common.TonalCtaButton
import sk.vasek.stahovac.ui.common.rememberAnnouncer

/**
 * Domovská obrazovka.
 *
 * Poradie pre TalkBack: najprv hlavička ako jeden zmysluplný uzol, potom
 * najväčší dotykový cieľ aplikácie – tlačidlo VLOŽIŤ ODKAZ (136 dp) –
 * a až potom ostatné sekcie. Dekoratívny gradient nemá žiadnu semantiku.
 *
 * `InlinedApi` je potlačené zámerne: konštanta POST_NOTIFICATIONS sa používa
 * len za podmienky `Build.VERSION.SDK_INT >= 33` (vyššie), takže na starších
 * zariadeniach sa kód vôbec nevykoná.
 */
@SuppressLint("InlinedApi")
@Composable
fun HomeScreen(
    onInsertLink: () -> Unit,
    onOpenDownloads: () -> Unit,
    onOpenLibrary: () -> Unit,
    onOpenSettings: () -> Unit
) {
    val viewModel: HomeViewModel = viewModel(factory = HomeViewModel.Factory)
    val activeCount by viewModel.activeCount.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val announcer = rememberAnnouncer()

    val activeStatus = when {
        activeCount > 0 -> context.getString(R.string.main_active_status, activeCount)
        else -> context.getString(R.string.main_active_status_zero)
    }

    // Žiadosť o povolenie notifikácií – raz, s jasným slovenským vysvetlením.
    var showPermissionDialog by rememberSaveable { mutableStateOf(false) }
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) {
            announcer(context.getString(R.string.notification_permission_denied))
        }
    }

    LaunchedEffect(Unit) {
        val alreadyAsked = viewModel.notificationsAsked
        val granted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (!alreadyAsked && !granted && Build.VERSION.SDK_INT >= 33) {
            viewModel.markNotificationsAsked()
            showPermissionDialog = true
        }
    }

    if (showPermissionDialog) {
        AlertDialog(
            onDismissRequest = { showPermissionDialog = false },
            title = { Text(stringResource(R.string.notification_permission_title)) },
            text = { Text(stringResource(R.string.notification_permission_message)) },
            confirmButton = {
                TextButton(onClick = {
                    showPermissionDialog = false
                    permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }) { Text(stringResource(R.string.ok)) }
            },
            dismissButton = {
                TextButton(onClick = { showPermissionDialog = false }) {
                    Text(stringResource(R.string.cancel))
                }
            }
        )
    }

    AppScreen {
        SectionCard {
            Text(
                text = stringResource(R.string.main_heading),
                style = MaterialTheme.typography.headlineMedium
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = stringResource(R.string.main_subtitle),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(14.dp))
            InfoBox(message = stringResource(R.string.main_legal_note))
        }

        Spacer(Modifier.height(24.dp))

        // 1. Najväčší a najdôležitejší ovládací prvok celej aplikácie.
        GradientCtaButton(
            text = stringResource(R.string.main_insert_link),
            onClick = onInsertLink,
            height = 136.dp,
            contentDescription = stringResource(R.string.main_insert_link_cd),
            icon = {
                AppIcon(
                    resId = R.drawable.ic_link,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(40.dp)
                )
            },
            modifier = Modifier.semantics { traversalIndex = -1f }
        )

        Spacer(Modifier.height(16.dp))

        // 2. Sťahovania – s aktuálnym počtom ako stavom pre čítačku obrazovky.
        TonalCtaButton(
            text = stringResource(R.string.main_download),
            onClick = onOpenDownloads,
            height = 80.dp,
            contentDescription = stringResource(R.string.main_download_cd),
            stateDescription = activeStatus,
            icon = {
                AppIcon(
                    resId = R.drawable.ic_download,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(30.dp)
                )
            }
        )

        Spacer(Modifier.height(10.dp))

        Text(
            text = activeStatus,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier
                .semantics { liveRegion = LiveRegionMode.Polite }
        )

        Spacer(Modifier.height(16.dp))

        // 3. Knižnica
        NeutralCtaButton(
            text = stringResource(R.string.main_library),
            onClick = onOpenLibrary,
            height = 72.dp,
            contentDescription = stringResource(R.string.main_library_cd),
            icon = {
                AppIcon(
                    resId = R.drawable.ic_folder,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.size(28.dp)
                )
            }
        )

        Spacer(Modifier.height(16.dp))

        // 4. Nastavenia
        NeutralCtaButton(
            text = stringResource(R.string.main_settings),
            onClick = onOpenSettings,
            height = 72.dp,
            contentDescription = stringResource(R.string.main_settings_cd),
            icon = {
                AppIcon(
                    resId = R.drawable.ic_settings,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.size(28.dp)
                )
            }
        )

        Spacer(Modifier.height(8.dp))
    }
}
