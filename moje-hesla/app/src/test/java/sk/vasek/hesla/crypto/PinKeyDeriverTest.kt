package sk.vasek.hesla.crypto

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class PinKeyDeriverTest {
    private val salt = ByteArray(16) { it.toByte() }

    @Test
    fun deterministicForSamePinAndSalt() {
        val first = PinKeyDeriver.derive("1234".toCharArray(), salt, iterations = 1000)
        val second = PinKeyDeriver.derive("1234".toCharArray(), salt, iterations = 1000)
        assertArrayEquals(first.encoded, second.encoded)
        assertEquals(32, first.encoded.size)
    }

    @Test
    fun differentPinOrSaltDerivesDifferentKey() {
        val base = PinKeyDeriver.derive("1234".toCharArray(), salt, iterations = 1000)
        val otherPin = PinKeyDeriver.derive("4321".toCharArray(), salt, iterations = 1000)
        val otherSalt = PinKeyDeriver.derive("1234".toCharArray(), ByteArray(16) { (it + 50).toByte() }, iterations = 1000)
        assertNotEquals(base.encoded.toList(), otherPin.encoded.toList())
        assertNotEquals(base.encoded.toList(), otherSalt.encoded.toList())
    }

    @Test
    fun newSaltAndVaultKeyHaveExpectedSizes() {
        assertEquals(PinKeyDeriver.SALT_LENGTH_BYTES, PinKeyDeriver.newSalt().size)
        assertEquals(32, newVaultKey().encoded.size)
    }

    @Test(expected = IllegalArgumentException::class)
    fun emptyPinIsRejected() {
        PinKeyDeriver.derive(charArrayOf(), salt, iterations = 1000)
    }
}
