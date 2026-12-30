package sk.vasek.hesla.crypto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.crypto.AEADBadTagException
import javax.crypto.spec.SecretKeySpec

class AeadTest {
    private val aead = JceAead()
    private val key = SecretKeySpec(ByteArray(32) { (it + 1).toByte() }, "AES")

    @Test
    fun roundTripEncryptDecrypt() {
        val plaintext = "Tajné heslo 🔐 2026".toByteArray()
        val encrypted = aead.encrypt(key, plaintext)
        assertNotEquals(plaintext.toList(), encrypted.toList())
        assertArrayEquals(plaintext, aead.decrypt(key, encrypted))
    }

    @Test
    fun randomIvProducesDifferentCiphertexts() {
        val plaintext = "rovnaké heslo".toByteArray()
        val first = aead.encrypt(key, plaintext)
        val second = aead.encrypt(key, plaintext)
        assertNotEquals(first.toList(), second.toList())
    }

    @Test(expected = AEADBadTagException::class)
    fun tamperedCiphertextFailsAuthentication() {
        val encrypted = aead.encrypt(key, "heslo".toByteArray())
        encrypted[encrypted.size - 1] = (encrypted[encrypted.size - 1].toInt() xor 1).toByte()
        aead.decrypt(key, encrypted)
    }

    @Test(expected = AEADBadTagException::class)
    fun wrongAssociatedDataFailsAuthentication() {
        val encrypted = aead.encrypt(key, "heslo".toByteArray(), "AAD-A".toByteArray())
        aead.decrypt(key, encrypted, "AAD-B".toByteArray())
    }

    @Test
    fun ivHasGcmStandardLength() {
        val encrypted = aead.encrypt(key, ByteArray(0))
        assertTrue(encrypted.size > Aead.IV_LENGTH_BYTES)
        assertTrue(encrypted.size == Aead.IV_LENGTH_BYTES + 16) // tag only for empty plaintext
    }
}
