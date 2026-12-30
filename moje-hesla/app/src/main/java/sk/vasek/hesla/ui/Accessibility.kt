package sk.vasek.hesla.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription

/** Oznámi výsledok akcie cez TalkBack v slovenčine. */
@Composable
fun rememberAnnouncer(): (String) -> Unit {
    val view = LocalView.current
    return { message ->
        @Suppress("DEPRECATION")
        view.announceForAccessibility(message)
    }
}

fun Modifier.accessibleHeading(description: String? = null): Modifier = this.then(
    Modifier.semantics {
        heading()
        if (description != null) contentDescription = description
    }
)

fun Modifier.accessibleAction(label: String, onClick: () -> Unit): Modifier = this.then(
    Modifier.semantics {
        contentDescription = label
        customActions = listOf(CustomAccessibilityAction(label) { onClick(); true })
    }
)

fun Modifier.accessibleState(state: String): Modifier = this.then(
    Modifier.semantics { stateDescription = state }
)
