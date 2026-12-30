package sk.vasek.hesla.data

import android.content.Context
import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import sk.vasek.hesla.crypto.Aead
import sk.vasek.hesla.crypto.AndroidKeystoreKeyProvider
import sk.vasek.hesla.crypto.JceAead
import sk.vasek.hesla.crypto.KeystoreKeyProvider
import sk.vasek.hesla.crypto.PinKeyDeriver
import sk.vasek.hesla.crypto.newVaultKey
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

class VaultLockedException : IllegalStateException("Trezor je zamknutý.")
class WrongPinException : SecurityException("Nesprávny PIN kód trezora.")
class VaultCorruptedException : IllegalStateException("Súbor trezora je poškodený.")

internal data class VaultRecord(
    @SerializedName("v") val version: Int = 1,
    @SerializedName("salt") val pinSalt: String,
    @SerializedName("iter") val pinIterations: Int,
    @SerializedName("dev") val deviceWrappedVdk: String,
    @SerializedName("pin") val pinWrappedVdk: String,
    @SerializedName("bio") val biometricWrappedVdk: String? = null,
    @SerializedName("bioOn") val biometricEnabled: Boolean = false,
    @SerializedName("data") val payload: String
)

internal data class VaultPayload(
    @SerializedName("entries") val entries: List<PasswordEntry> = emptyList()
)

/**
 * Lokálny šifrovaný trezor.
 *
 * Schéma:
 *  1. Android Keystore drží neexportovateľný AES-256-GCM kľúč zariadenia.
 *  2. Náhodný 256-bitový kľúč trezora (VDK) je zabalený (AES-GCM) kľúčom zariadenia
 *     a zároveň kľúčom odvodeným z PIN kódu (PBKDF2WithHmacSHA256).
 *  3. Všetky záznamy sú ako celok zašifrované kľúčom VDK (AES-GCM) a uložené iba
 *     v súkromnom súbore aplikácie. Na disku nie je žiadny plaintext ani názvy záznamov.
 *  4. Odomknutie vyžaduje PIN aj kľúč z Keystore; biometria je voliteľná skratka.
 */
class VaultRepository(
    private val store: VaultStore,
    private val keyProvider: KeystoreKeyProvider,
    private val aead: Aead = JceAead(),
    private val gson: Gson = Gson()
) {
    private var vaultKey: SecretKey? = null
    private var cachedEntries: List<PasswordEntry>? = null
    private var record: VaultRecord? = null

    fun hasVault(): Boolean = store.exists()

    fun isUnlocked(): Boolean = vaultKey != null

    fun biometricEnabled(): Boolean = record?.biometricEnabled == true

    fun biometricAvailable(): Boolean = keyProvider.biometricKeyAvailable()

    fun setupPin(pin: CharArray) {
        require(PasswordValidator.validatePin(pin)) { "PIN kód musí mať 4 až 8 číslic." }
        val salt = PinKeyDeriver.newSalt()
        val pinKey = PinKeyDeriver.derive(pin, salt)
        val vdk = newVaultKey()
        val deviceKey = keyProvider.deviceKey()

        val bioKey = keyProvider.biometricKey()
        val bioWrapped = bioKey?.let { aead.encrypt(it, vdk.encoded, AAD_BIO) }

        val newRecord = VaultRecord(
            pinSalt = b64(salt),
            pinIterations = PinKeyDeriver.ITERATIONS,
            deviceWrappedVdk = b64(aead.encrypt(deviceKey, vdk.encoded, AAD_DEVICE)),
            pinWrappedVdk = b64(aead.encrypt(pinKey, vdk.encoded, AAD_PIN)),
            biometricWrappedVdk = bioWrapped?.let(::b64),
            biometricEnabled = bioWrapped != null,
            payload = b64(encryptPayload(emptyList(), vdk))
        )
        store.write(gson.toJson(newRecord))
        installUnlocked(newRecord, vdk, emptyList())
    }

    fun unlockWithPin(pin: CharArray) {
        val rec = loadRecord()
        val pinKey = PinKeyDeriver.derive(pin, b64Decode(rec.pinSalt), rec.pinIterations)
        val fromPin = try {
            aead.decrypt(pinKey, b64Decode(rec.pinWrappedVdk), AAD_PIN)
        } catch (_: javax.crypto.AEADBadTagException) {
            throw WrongPinException()
        }
        val fromDevice = aead.decrypt(keyProvider.deviceKey(), b64Decode(rec.deviceWrappedVdk), AAD_DEVICE)
        if (!constantTimeEquals(fromPin, fromDevice)) {
            throw WrongPinException()
        }
        val vdk = SecretKeySpec(fromDevice, "AES")
        val entries = decryptPayload(rec.payload, vdk)
        installUnlocked(rec, vdk, entries)
    }

    /** Odomknutie cez Cipher pripravený BiometricPromptom (autentifikácia používateľa). */
    fun unlockWithBiometric(cipher: Cipher) {
        val rec = loadRecord()
        val bioBlob = rec.biometricWrappedVdk?.let(::b64Decode)
            ?: throw IllegalStateException("Biometrické odomknutie nie je nastavené.")
        // Cipher už inicializovaný s IV v prepareBiometricCipher(), preto odstránime prvých 12 bajtov.
        val fromBio = try {
            cipher.doFinal(bioBlob.copyOfRange(Aead.IV_LENGTH_BYTES, bioBlob.size))
        } catch (_: javax.crypto.AEADBadTagException) {
            throw VaultCorruptedException()
        }
        val fromDevice = aead.decrypt(keyProvider.deviceKey(), b64Decode(rec.deviceWrappedVdk), AAD_DEVICE)
        if (!constantTimeEquals(fromBio, fromDevice)) {
            throw VaultCorruptedException()
        }
        val vdk = SecretKeySpec(fromDevice, "AES")
        val entries = decryptPayload(rec.payload, vdk)
        installUnlocked(rec, vdk, entries)
    }

    /** Pripraví Cipher na dešifrovanie biometricky zabaleného kľúča trezora. */
    fun prepareBiometricCipher(): Cipher {
        val rec = loadRecord()
        val blob = rec.biometricWrappedVdk?.let(::b64Decode)
            ?: throw IllegalStateException("Biometrické odomknutie nie je nastavené.")
        val iv = blob.copyOfRange(0, Aead.IV_LENGTH_BYTES)
        return Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, keyProvider.biometricKey(), javax.crypto.spec.GCMParameterSpec(Aead.TAG_LENGTH_BITS, iv))
            updateAAD(AAD_BIO)
        }
    }

    fun changePin(oldPin: CharArray, newPin: CharArray) {
        require(PasswordValidator.validatePin(newPin)) { "PIN kód musí mať 4 až 8 číslic." }
        unlockWithPin(oldPin)
        val rec = loadRecord()
        val vdk = requireKey()
        val salt = PinKeyDeriver.newSalt()
        val newPinKey = PinKeyDeriver.derive(newPin, salt)
        val updated = rec.copy(
            pinSalt = b64(salt),
            pinIterations = PinKeyDeriver.ITERATIONS,
            pinWrappedVdk = b64(aead.encrypt(newPinKey, vdk.encoded, AAD_PIN))
        )
        persist(updated)
    }

    fun setBiometricEnabled(enabled: Boolean) {
        val rec = loadRecord()
        val vdk = requireKey()
        val bioKey = keyProvider.biometricKey()
        val updated = if (enabled && bioKey != null) {
            rec.copy(
                biometricWrappedVdk = b64(aead.encrypt(bioKey, vdk.encoded, AAD_BIO)),
                biometricEnabled = true
            )
        } else {
            rec.copy(biometricWrappedVdk = null, biometricEnabled = false)
        }
        persist(updated)
    }

    fun entries(): List<PasswordEntry> = cachedEntries ?: throw VaultLockedException()

    fun find(id: String): PasswordEntry? = entries().firstOrNull { it.id == id }

    fun upsert(entry: PasswordEntry): PasswordEntry {
        val vdk = requireKey()
        val current = entries().toMutableList()
        val now = System.currentTimeMillis()
        val saved = if (current.any { it.id == entry.id }) {
            entry.copy(updatedAt = now)
        } else {
            entry.copy(createdAt = now, updatedAt = now)
        }
        val index = current.indexOfFirst { it.id == saved.id }
        if (index >= 0) current[index] = saved else current.add(saved)
        val sorted = current.sortedBy { it.title.trim().lowercase() }
        persist(record!!.copy(payload = b64(encryptPayload(sorted, vdk))))
        cachedEntries = sorted
        return saved
    }

    fun delete(id: String) {
        val vdk = requireKey()
        val remaining = entries().filterNot { it.id == id }
        persist(record!!.copy(payload = b64(encryptPayload(remaining, vdk))))
        cachedEntries = remaining
    }

    fun lock() {
        vaultKey = null
        cachedEntries = null
        record = null
    }

    private fun loadRecord(): VaultRecord {
        val content = store.read() ?: throw IllegalStateException("Trezor nebol vytvorený.")
        return try {
            gson.fromJson(content, VaultRecord::class.java)
                ?.takeIf { it.version == 1 }
                ?: throw VaultCorruptedException()
        } catch (e: Exception) {
            if (e is VaultCorruptedException) throw e
            throw VaultCorruptedException()
        }
    }

    private fun persist(updated: VaultRecord) {
        store.write(gson.toJson(updated))
        record = updated
    }

    private fun installUnlocked(rec: VaultRecord, vdk: SecretKey, entries: List<PasswordEntry>) {
        record = rec
        vaultKey = vdk
        cachedEntries = entries.sortedBy { it.title.trim().lowercase() }
    }

    private fun requireKey(): SecretKey = vaultKey ?: throw VaultLockedException()

    private fun encryptPayload(entries: List<PasswordEntry>, vdk: SecretKey): ByteArray {
        val json = gson.toJson(VaultPayload(entries)).toByteArray(Charsets.UTF_8)
        return aead.encrypt(vdk, json, AAD_PAYLOAD)
    }

    private fun decryptPayload(encoded: String, vdk: SecretKey): List<PasswordEntry> {
        val json = aead.decrypt(vdk, b64Decode(encoded), AAD_PAYLOAD)
        return gson.fromJson(String(json, Charsets.UTF_8), VaultPayload::class.java).entries
    }

    private fun b64(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)
    private fun b64Decode(value: String): ByteArray = Base64.getDecoder().decode(value)

    private fun constantTimeEquals(a: ByteArray, b: ByteArray): Boolean =
        java.security.MessageDigest.isEqual(a, b)

    companion object {
        private val AAD_DEVICE = "moje-hesla-2026:key:device".toByteArray(Charsets.UTF_8)
        private val AAD_PIN = "moje-hesla-2026:key:pin".toByteArray(Charsets.UTF_8)
        private val AAD_BIO = "moje-hesla-2026:key:biometric".toByteArray(Charsets.UTF_8)
        private val AAD_PAYLOAD = "moje-hesla-2026:payload".toByteArray(Charsets.UTF_8)

        fun fromContext(context: Context): VaultRepository = VaultRepository(
            store = FileVaultStore(context.applicationContext),
            keyProvider = AndroidKeystoreKeyProvider(context.applicationContext)
        )
    }
}
