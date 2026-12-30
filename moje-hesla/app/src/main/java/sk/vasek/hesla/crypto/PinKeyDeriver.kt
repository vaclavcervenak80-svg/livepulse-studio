package sk.vasek.hesla.crypto

import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import javax.crypto.SecretKey
import java.security.SecureRandom

/**
 * Odvodí 256-bitový AES kľúč z PIN kódu pomocou PBKDF2WithHmacSHA256.
 * PIN kód ani odvodený kľúč sa nikdy neukladajú v plaintexte.
 */
object PinKeyDeriver {
    const val SALT_LENGTH_BYTES = 16
    const val ITERATIONS = 120_000
    const val KEY_LENGTH_BITS = 256

    fun newSalt(secureRandom: SecureRandom = SecureRandom()): ByteArray =
        ByteArray(SALT_LENGTH_BYTES).also { secureRandom.nextBytes(it) }

    fun derive(pin: CharArray, salt: ByteArray, iterations: Int = ITERATIONS): SecretKey {
        require(pin.isNotEmpty()) { "PIN kód nesmie byť prázdny." }
        require(iterations > 0) { "Počet iterácií musí byť kladný." }
        val spec = PBEKeySpec(pin, salt, iterations, KEY_LENGTH_BITS)
        return try {
            val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            SecretKeySpec(factory.generateSecret(spec).encoded, "AES")
        } finally {
            spec.clearPassword()
        }
    }
}

/** Vygeneruje náhodný 256-bitový AES kľúč trezora (v pamäti, nikdy v plaintext na disku). */
fun newVaultKey(secureRandom: SecureRandom = SecureRandom()): SecretKey {
    val bytes = ByteArray(32).also { secureRandom.nextBytes(it) }
    return SecretKeySpec(bytes, "AES")
}
