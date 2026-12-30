package sk.vasek.hesla.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import sk.vasek.hesla.R
import sk.vasek.hesla.data.PasswordEntry

@Composable
fun VaultListScreen(
    viewModel: VaultViewModel,
    onOpenDetail: (String) -> Unit,
    onAdd: () -> Unit,
    onSettings: () -> Unit,
    onLock: () -> Unit
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf("") }

    val entries = remember(state.entries, query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) state.entries
        else state.entries.filter {
            it.title.contains(q, ignoreCase = true) || it.username.contains(q, ignoreCase = true)
        }
    }
    val addDescription = stringResource(R.string.vault_add)
    val countDescription = stringResource(R.string.vault_item_count, entries.size)

    Scaffold(
        containerColor = StitchColors.Navy,
        topBar = {
            StitchTopBar(
                title = stringResource(R.string.vault_title),
                actions = {
                    StitchIconButton(
                        icon = Icons.Filled.Lock,
                        description = stringResource(R.string.vault_lock),
                        onClick = onLock
                    )
                    StitchIconButton(
                        icon = Icons.Filled.Settings,
                        description = stringResource(R.string.vault_settings),
                        onClick = onSettings
                    )
                }
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = onAdd,
                containerColor = StitchColors.Yellow,
                contentColor = StitchColors.OnYellow,
                shape = RoundedCornerShape(ButtonRadius),
                modifier = Modifier
                    .sizeIn(minWidth = 56.dp, minHeight = 56.dp)
                    .semantics { contentDescription = addDescription }
            ) {
                Icon(imageVector = Icons.Filled.Add, contentDescription = null)
                Text(
                    text = stringResource(R.string.vault_add),
                    style = MaterialTheme.typography.labelLarge,
                    modifier = Modifier.clearAndSetSemantics { }
                )
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 20.dp)
        ) {
            StitchTextField(
                value = query,
                onValueChange = { query = it },
                label = stringResource(R.string.vault_search),
                modifier = Modifier.padding(top = 8.dp)
            )

            Text(
                text = stringResource(R.string.vault_item_count, entries.size),
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp)
                    .semantics { contentDescription = countDescription }
            )

            Spacer(Modifier.height(8.dp))

            if (entries.isEmpty()) {
                StitchCard(modifier = Modifier.padding(top = 24.dp)) {
                    Text(
                        text = if (query.isBlank()) stringResource(R.string.vault_empty_title)
                        else stringResource(R.string.vault_no_results),
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.accessibleHeading()
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = stringResource(R.string.vault_empty_body),
                        style = MaterialTheme.typography.bodyLarge
                    )
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(bottom = 96.dp, top = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(items = entries, key = { it.id }) { entry ->
                        EntryCard(entry = entry, onClick = { onOpenDetail(entry.id) })
                    }
                }
            }
        }
    }
}

@Composable
private fun EntryCard(entry: PasswordEntry, onClick: () -> Unit) {
    val description = buildString {
        append(entry.title)
        if (entry.username.isNotBlank()) append(", ").append(entry.username)
        append(". ").append(stringResource(R.string.detail_title))
    }

    Surface(
        onClick = onClick,
        color = StitchColors.NavySurface,
        shape = RoundedCornerShape(CardRadius),
        border = androidx.compose.foundation.BorderStroke(1.dp, StitchColors.NavyBorder),
        modifier = Modifier
            .fillMaxWidth()
            .sizeIn(minHeight = 84.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = description
            }
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(
                text = entry.title,
                style = MaterialTheme.typography.titleMedium,
                color = StitchColors.White,
                maxLines = 1
            )
            if (entry.username.isNotBlank()) {
                Text(
                    text = entry.username,
                    style = MaterialTheme.typography.bodyLarge,
                    color = StitchColors.Yellow,
                    maxLines = 1
                )
            }
            // Heslo ani poznámka sa v zozname nikdy nezobrazujú.
            Text(
                text = stringResource(R.string.detail_password) + ": ••••••••",
                style = MaterialTheme.typography.bodyMedium,
                color = StitchColors.Muted
            )
        }
    }
}
