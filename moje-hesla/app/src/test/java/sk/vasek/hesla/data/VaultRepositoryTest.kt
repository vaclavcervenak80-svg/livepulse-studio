package sk.vasek.hesla.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.hesla.crypto.Aead
import sk.vasek.hesla.crypto.JceAead
import sk.vasek.hesla.crypto.KeystoreKeyProvider
import sk.vasek.hesla.crypto.newVaultKey
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.SecretKey

private class InMemoryVaultStore : VaultStore {
    private var content: String? = null
    override fun read(): String? = content
    override fun write(value: String) { content = value }
    override fun exists(): Boolean = content != null
    fun raw(): String? = content
}

private class FakeKeystoreKeyProvider : KeystoreKeyProvider {
    val device = newVaultKey()
    val biometric = newVaultKey()
    override fun deviceKey(): SecretKey = device
    override fun biometricKey(): SecretKey? = biometric
    override fun biometricKeyAvailable(): Boolean = true
}

class VaultRepositoryTest {
    private val store = InMemoryVaultStore()
    private val keys = FakeKeystoreKeyProvider()
    private val aead: Aead = JceAead()
    private val repo = VaultRepository(store, keys, aead)

    @Test
    fun setupPinAndUnlockRoundTrip() {
        assertFalse(repo.hasVault())
        repo.setupPin("4321".toCharArray())
        assertTrue(repo.hasVault())
        assertTrue(repo.isUnlocked())
        assertTrue(repo.entries().isEmpty())

        repo.lock()
        assertFalse(repo.isUnlocked())
        repo.unlockWithPin("4321".toCharArray())
        assertTrue(repo.isUnlocked())
    }

    @Test(expected = WrongPinException::class)
    fun wrongPinIsRejected() {
        repo.setupPin("1234".toCharArray())
        repo.lock()
        repo.unlockWithPin("9999".toCharArray())
    }

    @Test(expected = IllegalArgumentException::class)
    fun shortPinIsRejected() {
        repo.setupPin("12".toCharArray())
    }

    @Test
    fun storedFileContainsNoPlaintextSecrets() {
        repo.setupPin("1234".toCharArray())
        val entry = repo.upsert(
            PasswordEntry(
                title = "TajnáBanka",
                username = "jan@priklad.sk",
                password = "SuperTajnéHeslo2026!",
                website = "https://banka.sk",
                note = "Poznámka len pre mňa"
            )
        )
        repo.lock()

        val raw = store.raw() ?: error("Súbor neexistuje")
        assertFalse(raw.contains("TajnáBanka"))
        assertFalse(raw.contains("SuperTajnéHeslo2026!"))
        assertFalse(raw.contains("jan@priklad.sk"))
        assertFalse(raw.contains("Poznámka len pre mňa"))
        assertFalse(raw.contains("1234"))

        repo.unlockWithPin("1234".toCharArray())
        assertEquals(1, repo.entries().size)
        assertEquals(entry.id, repo.entries().first().id)
        assertEquals("SuperTajnéHeslo2026!", repo.find(entry.id)?.password)
        assertTrue(entry.createdAt > 0)
    }

    @Test
    fun upsertAndDeleteWorkAfterRelock() {
        repo.setupPin("5678".toCharArray())
        val first = repo.upsert(PasswordEntry(title = "Beta", password = "hesloBeta123"))
        val second = repo.upsert(PasswordEntry(title = "Alfa", password = "hesloAlfa123"))
        assertEquals(listOf("Alfa", "Beta"), repo.entries().map { it.title })

        val updated = repo.upsert(first.copy(title = "Beta Updated", password = "noveHeslo123"))
        assertEquals("Beta Updated", repo.find(updated.id)?.title)
        assertEquals("noveHeslo123", repo.find(updated.id)?.password)
        assertEquals(2, repo.entries().size)

        repo.lock()
        repo.unlockWithPin("5678".toCharArray())
        assertEquals(2, repo.entries().size)

        repo.delete(second.id)
        assertEquals(listOf("Beta Updated"), repo.entries().map { it.title })
        repo.lock()
        repo.unlockWithPin("5678".toCharArray())
        assertEquals(1, repo.entries().size)
        assertNull(repo.find(second.id))
    }

    @Test
    fun changePinInvalidatesOldPin() {
        repo.setupPin("1111".toCharArray())
        repo.upsert(PasswordEntry(title = "Služba", password = "dlheHeslo123"))
        repo.changePin("1111".toCharArray(), "2222".toCharArray())
        repo.lock()

        repo.unlockWithPin("2222".toCharArray())
        assertEquals(1, repo.entries().size)
        repo.lock()
        try {
            repo.unlockWithPin("1111".toCharArray())
            error("Starý PIN už nesmie fungovať")
        } catch (_: WrongPinException) {
            // očakávané
        }
    }

    @Test
    fun biometricUnlockWithRealCipher() {
        repo.setupPin("3333".toCharArray())
        val entry = repo.upsert(PasswordEntry(title = "Mail", password = "MailHeslo123!"))
        assertTrue(repo.biometricEnabled())
        assertTrue(repo.biometricAvailable())
        repo.lock()

        val gson = com.google.gson.Gson()
        val record = gson.fromJson(store.raw(), VaultRecord::class.java)
        val blob = java.util.Base64.getDecoder().decode(record.biometricWrappedVdk)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.DECRYPT_MODE,
            keys.biometricKey()!!,
            GCMParameterSpec(Aead.TAG_LENGTH_BITS, blob.copyOfRange(0, Aead.IV_LENGTH_BYTES))
        )
        cipher.updateAAD("moje-hesla-2026:key:biometric".toByteArray())

        repo.unlockWithBiometric(cipher)
        assertNotNull(repo.find(entry.id))
        assertEquals("MailHeslo123!", repo.find(entry.id)?.password)

        repo.setBiometricEnabled(false)
        assertFalse(repo.biometricEnabled())
        repo.lock()
        repo.unlockWithPin("3333".toCharArray())
        assertTrue(repo.entries().size == 1)
    }

    @Test(expected = VaultLockedException::class)
    fun lockedRepositoryCannotReadEntries() {
        repo.setupPin("1234".toCharArray())
        repo.lock()
        repo.entries()
    }

    @Test(expected = VaultCorruptedException::class)
    fun corruptedFileIsRejected() {
        repo.setupPin("1234".toCharArray())
        store.write("{not-a-valid-vault}")
        repo.lock()
        repo.unlockWithPin("1234".toCharArray())
    }
}
