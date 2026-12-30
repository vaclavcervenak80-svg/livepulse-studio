package sk.vasek.stahovac.ui

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.launch
import sk.vasek.stahovac.VaskovApp
import sk.vasek.stahovac.ui.theme.VaskovTheme

/**
 * Jediná aktivita aplikácie. Všetky obrazovky bežia v Compose,
 * takže sa zachováva stav pri otáčaní zariadenia aj spätná navigácia.
 *
 * Zdieľané odkazy (ACTION_SEND) a notifikácie sem prichádzajú ako
 * požiadavka na navigáciu ([EXTRA_ROUTE]).
 */
class MainActivity : ComponentActivity() {

    companion object {
        const val EXTRA_ROUTE = "trasa"
        const val ROUTE_DOWNLOADS = Routes.DOWNLOADS
    }

    private val app: VaskovApp
        get() = application as VaskovApp

    /** Trasa, ktorú má navigácia vykonať (prázdna = nič). */
    private var pendingNavigation by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        if (savedInstanceState == null) {
            pendingNavigation = routeFrom(intent)
        }

        setContent {
            // Veľkosť textu z nastavení aplikácie sa aplikuje okamžite,
            // bez reštartu aktivity, a rešpektuje aj systémové škálovanie.
            val textScale by app.preferences.textScaleFlow.collectAsStateWithLifecycle()
            val density = LocalDensity.current
            CompositionLocalProvider(
                LocalDensity provides Density(
                    density = density.density,
                    fontScale = density.fontScale * textScale.factor
                )
            ) {
                VaskovTheme {
                    AppNavHost(
                        pendingNavigation = pendingNavigation,
                        onNavigationHandled = { pendingNavigation = null }
                    )
                }
            }
        }

        observeAnnouncements()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingNavigation = routeFrom(intent)
    }

    /** Z inetných zdrojov (zdieľanie, notifikácia) vypočíta cieľovú trasu. */
    private fun routeFrom(source: Intent?): String? {
        val intent = source ?: return null
        if (intent.action == Intent.ACTION_SEND) {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
            if (shared.isNotEmpty()) return Routes.link(shared)
        }
        return intent.getStringExtra(EXTRA_ROUTE)
    }

    /**
     * Hovorené správy zo sťahovacieho stroja pre TalkBack.
     * Frekvenciu obmedzuje samotný engine (min. 12 s / 20 %),
     * nastavenie „Hovorený priebeh“ ich môže úplne vypnúť.
     */
    private fun observeAnnouncements() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                app.engine.announcements.collect { text ->
                    if (app.preferences.spokenProgress && text.isNotBlank()) {
                        window.decorView.announceForAccessibility(text)
                    }
                }
            }
        }
    }
}
