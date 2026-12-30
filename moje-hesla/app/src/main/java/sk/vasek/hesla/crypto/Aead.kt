package sk.vasek.hesla.crypto

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.SecretKey

/**
 * AES-GCM autentifikované šifrovanie. Formát dát: 12 bajtov IV + šifrovaný text + 16 bajtov tag.
 * Kľúčom môže byť kľúč z Android Keystore aj kľúč odvodený z PIN kódu.
 */
interface Aead {
    fun encrypt(key: SecretKey, plaintext: ByteArray, associatedData: ByteArray = DEFAULT_AAD): ByteArray
    fun decrypt(key: SecretKey, ciphertext: ByteArray, associatedData: ByteArray = DEFAULT_AAD): ByteArray

    companion object {
        const val IV_LENGTH_BYTES = 12
        const val TAG_LENGTH_BITS = 128
        val DEFAULT_AAD = "moje-hesla-2026:v1".toByteArray(Charsets.UTF_8)
    }
}

class JceAead(private val secureRandom: SecureRandom = SecureRandom()) : Aead {

    override fun encrypt(key: SecretKey, plaintext: ByteArray, associatedData: ByteArray): ByteArray {
        val iv = ByteArray(Aead.IV_LENGTH_BYTES).also { secureRandom.nextBytes(it) }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(Aead.TAG_LENGTH_BITS, iv))
        cipher.updateAAD(associatedData)
        val encrypted = cipher.doFinal(plaintext)
        return iv + encrypted
    }

    override fun decrypt(key: SecretKey, ciphertext: ByteArray, associatedData: ByteArray): ByteArray {
        require(ciphertext.size > Aead.IV_LENGTH_BYTES) { "Neplatný šifrovaný blok." }
        val iv = ciphertext.copyOfRange(0, Aead.IV_LENGTH_BYTES)
        val body = ciphertext.copyOfRange(Aead.IV_LENGTH_BYTES, ciphertext.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(Aead.TAG_LENGTH_BITS, iv))
        cipher.updateAAD(associatedData)
        return cipher.doFinal(body)
    }

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
