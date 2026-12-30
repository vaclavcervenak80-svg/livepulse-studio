package sk.vasek.hesla.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import sk.vasek.hesla.R
import sk.vasek.hesla.crypto.KeystoreKeyProvider
import sk.vasek.hesla.crypto.JceAead
import sk.vasek.hesla.crypto.newVaultKey
import sk.vasek.hesla.data.PasswordEntry
import sk.vasek.hesla.data.VaultRepository
import sk.vasek.hesla.data.VaultStore
import javax.crypto.Cipher
import javax.crypto.SecretKey

private class TestVaultStore : VaultStore {
    private var data: String? = null
    override fun read(): String? = data
    override fun write(content: String) { data = content }
    override fun exists(): Boolean = data != null
}

private class TestKeyProvider : KeystoreKeyProvider {
    private val device = newVaultKey()
    private val bio = newVaultKey()
    override fun deviceKey(): SecretKey = device
    override fun biometricKey(): SecretKey? = bio
    override fun biometricKeyAvailable(): Boolean = true
}

@RunWith(AndroidJUnit4::class)
class ScreensAndroidTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun createViewModel(): VaultViewModel {
        val app = ApplicationProvider.getApplicationContext<android.app.Application>()
        val repo = VaultRepository(TestVaultStore(), TestKeyProvider(), JceAead())
        return VaultViewModel(app, repo)
    }

    @Test
    fun welcomeScreenShowsAccessibilityDescriptions() {
        val vm = createViewModel()
        composeRule.setContent {
            MojeHeslaTheme { WelcomeScreen(viewModel = vm, onUnlocked = {}) }
        }
        composeRule.onNodeWithText("Moje heslá 2026").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Ikonka zamknutého trezora").assertIsDisplayed()
        composeRule.onNodeWithText("Nastaviť kód pre trezor").assertIsDisplayed()
    }

    @Test
    fun vaultListShowsAccessibleEntryCard() {
        val vm = createViewModel()
        vm.setupPin("1234".toCharArray()) {}
        vm.saveEntry(PasswordEntry(title = "Banka", username = "moje@banka.sk", password = "TajneHeslo123"))

        composeRule.setContent {
            MojeHeslaTheme {
                VaultListScreen(
                    viewModel = vm,
                    onOpenDetail = {},
                    onAdd = {},
                    onSettings = {},
                    onLock = {}
                )
            }
        }
        composeRule.onNodeWithText("Moje heslá").assertIsDisplayed()
        composeRule.onNodeWithText("Banka").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Pridať heslo").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Zamknúť trezor").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Banka, moje@banka.sk. Detail hesla").assertIsDisplayed()
    }

    @Test
    fun detailHidesPasswordUntilRevealed() {
        val vm = createViewModel()
        vm.setupPin("1234".toCharArray()) {}
        val entry = vm.saveEntry(PasswordEntry(title = "Banka", password = "TajneHeslo123"))!!

        composeRule.setContent {
            MojeHeslaTheme {
                DetailScreen(entryId = entry.id, viewModel = vm, onEdit = {}, onDeleted = {}, onBack = {})
            }
        }
        composeRule.onNodeWithContentDescription("Zobraziť heslo").assertIsDisplayed().performClick()
        composeRule.onNodeWithText("TajneHeslo123").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Skryť heslo").assertIsDisplayed()
    }
}
