package sk.vasek.stahovac.ui

import android.net.Uri
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import sk.vasek.stahovac.ui.downloads.DownloadsScreen
import sk.vasek.stahovac.ui.home.HomeScreen
import sk.vasek.stahovac.ui.library.LibraryScreen
import sk.vasek.stahovac.ui.link.LinkScreen
import sk.vasek.stahovac.ui.player.PlayerScreen
import sk.vasek.stahovac.ui.settings.SettingsScreen

/** Trasy navigácie (v jednej aktivite, aby sa stav zachoval pri otáčaní). */
object Routes {
    const val HOME = "domov"
    const val LINK = "odkaz?url={url}"
    const val LINK_URL_ARG = "url"
    const val DOWNLOADS = "stahovania"
    const val LIBRARY = "kniznica"
    const val SETTINGS = "nastavenia"
    const val PLAYER = "prehravac/{id}"
    const val PLAYER_ID_ARG = "id"

    fun link(url: String = ""): String = "odkaz?url=${Uri.encode(url)}"

    fun player(id: String): String = "prehravac/${Uri.encode(id)}"
}

/**
 * Navigácia aplikácie: domov → vkladanie odkazu → sťahovania → knižnica →
 * prehrávač, plus nastavenia. Prechody sú jemné (160–240 ms), aby
 * pohyb nepôsobil rušivo.
 */
@Composable
fun AppNavHost(
    pendingNavigation: String?,
    onNavigationHandled: () -> Unit,
    modifier: Modifier = Modifier
) {
    val navController = rememberNavController()

    // Odkaz z inej aplikácie alebo notifikácia – jeden vstupný bod pre navigáciu.
    LaunchedEffect(pendingNavigation) {
        val route = pendingNavigation ?: return@LaunchedEffect
        onNavigationHandled()
        navController.navigate(route) { launchSingleTop = true }
    }

    NavHost(
        navController = navController,
        startDestination = Routes.HOME,
        modifier = modifier,
        enterTransition = {
            fadeIn(tween(200)) + slideInHorizontally(tween(240)) { it / 6 }
        },
        exitTransition = { fadeOut(tween(160)) },
        popEnterTransition = {
            fadeIn(tween(200)) + slideInHorizontally(tween(240)) { -it / 6 }
        },
        popExitTransition = { fadeOut(tween(160)) }
    ) {
        composable(Routes.HOME) {
            HomeScreen(
                onInsertLink = { navController.navigate(Routes.link()) },
                onOpenDownloads = { navController.navigate(Routes.DOWNLOADS) },
                onOpenLibrary = { navController.navigate(Routes.LIBRARY) },
                onOpenSettings = { navController.navigate(Routes.SETTINGS) }
            )
        }

        composable(
            route = Routes.LINK,
            arguments = listOf(
                navArgument(Routes.LINK_URL_ARG) {
                    type = NavType.StringType
                    defaultValue = ""
                }
            )
        ) { entry ->
            LinkScreen(
                initialUrl = entry.arguments?.getString(Routes.LINK_URL_ARG).orEmpty(),
                onBack = { navController.navigateUp() },
                onDownloadStarted = {
                    navController.navigate(Routes.DOWNLOADS) {
                        launchSingleTop = true
                        popUpTo(Routes.HOME)
                    }
                }
            )
        }

        composable(Routes.DOWNLOADS) {
            DownloadsScreen(
                onBack = { navController.navigateUp() },
                onOpenLibrary = { navController.navigate(Routes.LIBRARY) },
                onInsertLink = { navController.navigate(Routes.link()) }
            )
        }

        composable(Routes.LIBRARY) {
            LibraryScreen(
                onBack = { navController.navigateUp() },
                onOpenPlayer = { id -> navController.navigate(Routes.player(id)) }
            )
        }

        composable(
            route = Routes.PLAYER,
            arguments = listOf(navArgument(Routes.PLAYER_ID_ARG) { type = NavType.StringType })
        ) { entry ->
            val id = entry.arguments?.getString(Routes.PLAYER_ID_ARG).orEmpty()
            PlayerScreen(
                itemId = id,
                onBack = { navController.navigateUp() },
                onDeleted = { navController.popBackStack() }
            )
        }

        composable(Routes.SETTINGS) {
            SettingsScreen(onBack = { navController.navigateUp() })
        }
    }
}
