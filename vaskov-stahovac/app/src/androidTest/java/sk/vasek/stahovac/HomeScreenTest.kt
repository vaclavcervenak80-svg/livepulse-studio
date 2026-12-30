package sk.vasek.stahovac

import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import sk.vasek.stahovac.ui.MainActivity

/**
 * UI testy domovskej obrazovky – overujú prístupnostné zadanie:
 * najväčší ovládací prvok aplikácie musí byť „VLOŽIŤ ODKAZ“
 * a musí viesť na obrazovku vkladania odkazu.
 *
 * Poznámka: testy sa dajú spustiť len na zariadení alebo emulátore
 * (`connectedDebugAndroidTest`). V tomto prostredí sa iba skompilujú.
 */
class HomeScreenTest {

    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    @Test
    fun vlozitOdkazJeZobrazenyAJeNajvacsi() {
        val insert = rule.activity.getString(R.string.main_insert_link_cd)
        val download = rule.activity.getString(R.string.main_download_cd)

        rule.onNodeWithContentDescription(insert).assertIsDisplayed()
        rule.onNodeWithContentDescription(download).assertIsDisplayed()

        val insertNode = rule.onNodeWithContentDescription(insert)
        val downloadNode = rule.onNodeWithContentDescription(download)

        insertNode.assertHeightIsAtLeast(136.dp)
        downloadNode.assertHeightIsAtLeast(64.dp)

        // Najväčší prvok obrazovky musí byť skutočne najväčší.
        val insertBounds = insertNode.fetchSemanticsNode().boundsInRoot.height
        val downloadBounds = downloadNode.fetchSemanticsNode().boundsInRoot.height
        assertTrue(
            "Tlačidlo VLOŽIŤ ODKAZ musí byť väčšie ako Sťahovania " +
                "($insertBounds vs $downloadBounds)",
            insertBounds > downloadBounds
        )
    }

    @Test
    fun vsetkyHlavneOvladaciePrvkySuNaDomovskejObrazovke() {
        listOf(
            R.string.main_insert_link,
            R.string.main_download,
            R.string.main_library,
            R.string.main_settings
        ).forEach { resId ->
            rule.onNodeWithText(rule.activity.getString(resId))
                .assertIsDisplayed()
        }
    }

    @Test
    fun klikNaVlozitOdkazOtvoriObrazovkuVkladania() {
        rule.onNodeWithContentDescription(rule.activity.getString(R.string.main_insert_link_cd))
            .performClick()

        rule.onNodeWithText(rule.activity.getString(R.string.link_heading))
            .assertIsDisplayed()
    }
}
