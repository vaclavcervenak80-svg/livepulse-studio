package sk.vasek.hesla

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import sk.vasek.hesla.ui.DetailScreen
import sk.vasek.hesla.ui.MojeHeslaTheme
import sk.vasek.hesla.ui.PasswordFormScreen
import sk.vasek.hesla.ui.SettingsScreen
import sk.vasek.hesla.ui.VaultListScreen
import sk.vasek.hesla.ui.VaultViewModel
import sk.vasek.hesla.ui.WelcomeScreen
import sk.vasek.hesla.ui.rememberAnnouncer

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MojeHeslaTheme {
                MojeHeslaNavHost()
            }
        }
    }
}

private object Routes {
    const val WELCOME = "welcome"
    const val VAULT = "vault"
    const val DETAIL = "detail/{id}"
    const val FORM = "form/{id}"
    const val SETTINGS = "settings"

    fun detail(id: String) = "detail/$id"
    fun form(id: String?) = if (id == null) "form/new" else "form/$id"
}

@Composable
private fun MojeHeslaNavHost() {
    val navController = rememberNavController()
    val viewModel: VaultViewModel = viewModel()
    val state by viewModel.state.collectAsStateWithLifecycle()
    val announce = rememberAnnouncer()

    LaunchedEffect(state.announcement) {
        state.announcement?.let { message ->
            announce(message)
            viewModel.clearAnnouncement()
        }
    }

    val startDestination = if (state.isUnlocked) Routes.VAULT else Routes.WELCOME

    NavHost(navController = navController, startDestination = startDestination) {
        composable(Routes.WELCOME) {
            WelcomeScreen(
                viewModel = viewModel,
                onUnlocked = {
                    navController.navigate(Routes.VAULT) {
                        popUpTo(Routes.WELCOME) { inclusive = true }
                    }
                }
            )
        }

        composable(Routes.VAULT) {
            VaultListScreen(
                viewModel = viewModel,
                onOpenDetail = { id -> navController.navigate(Routes.detail(id)) },
                onAdd = { navController.navigate(Routes.form(null)) },
                onSettings = { navController.navigate(Routes.SETTINGS) },
                onLock = {
                    viewModel.lock()
                    navController.navigate(Routes.WELCOME) {
                        popUpTo(Routes.VAULT) { inclusive = true }
                    }
                }
            )
        }

        composable(
            route = Routes.DETAIL,
            arguments = listOf(navArgument("id") { type = NavType.StringType })
        ) { backStackEntry ->
            val id = backStackEntry.arguments?.getString("id").orEmpty()
            DetailScreen(
                entryId = id,
                viewModel = viewModel,
                onEdit = { navController.navigate(Routes.form(id)) },
                onDeleted = { navController.popBackStack() },
                onBack = { navController.popBackStack() }
            )
        }

        composable(
            route = Routes.FORM,
            arguments = listOf(navArgument("id") { type = NavType.StringType })
        ) { backStackEntry ->
            val rawId = backStackEntry.arguments?.getString("id").orEmpty()
            val id = rawId.takeIf { it != "new" }
            PasswordFormScreen(
                entryId = id,
                viewModel = viewModel,
                onSaved = { navController.popBackStack() },
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.SETTINGS) {
            SettingsScreen(
                viewModel = viewModel,
                onBack = { navController.popBackStack() }
            )
        }
    }
}
