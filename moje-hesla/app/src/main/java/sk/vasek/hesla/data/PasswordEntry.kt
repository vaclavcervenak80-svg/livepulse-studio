package sk.vasek.hesla.data

import java.util.UUID

data class PasswordEntry(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val username: String = "",
    val password: String,
    val website: String = "",
    val note: String = "",
    val createdAt: Long = 0L,
    val updatedAt: Long = 0L
)

/** Kryptograficky bezpečný generátor hesiel (bez zaujatých znakov). */
object PasswordGenerator {
    private const val LOWER = "abcdefghjkmnpqrstuvwxyz"
    private const val UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    private const val DIGITS = "23456789"
    private const val SYMBOLS = "!@#\$%&*?-_+"
    private const val DEFAULT_LENGTH = 20

    fun generate(length: Int = DEFAULT_LENGTH, random: java.security.SecureRandom = java.security.SecureRandom()): String {
        require(length >= 8) { "Generované heslo musí mať aspoň 8 znakov." }
        val all = LOWER + UPPER + DIGITS + SYMBOLS
        val chars = mutableListOf<Char>()
        chars += LOWER.random(random)
        chars += UPPER.random(random)
        chars += DIGITS.random(random)
        chars += SYMBOLS.random(random)
        while (chars.size < length) {
            chars += all.random(random)
        }
        chars.shuffle(random)
        return chars.joinToString("")
    }

    private fun String.random(random: java.security.SecureRandom): Char = this[random.nextInt(length)]
}

data class PasswordFormInput(
    val title: String = "",
    val username: String = "",
    val password: String = "",
    val website: String = "",
    val note: String = ""
)

data class ValidationResult(
    val titleError: Boolean = false,
    val passwordError: Boolean = false,
    val websiteError: Boolean = false
) {
    val isValid: Boolean get() = !titleError && !passwordError && !websiteError
}

object PasswordValidator {
    const val MAX_TITLE_LENGTH = 80
    const val MIN_PASSWORD_LENGTH = 8
    const val MAX_PASSWORD_LENGTH = 256
    const val MAX_NOTE_LENGTH = 2000
    const val MIN_PIN_LENGTH = 4
    const val MAX_PIN_LENGTH = 8

    fun validateTitle(title: String): Boolean =
        title.isNotBlank() && title.trim().length <= MAX_TITLE_LENGTH

    fun validatePassword(password: String): Boolean =
        password.length in MIN_PASSWORD_LENGTH..MAX_PASSWORD_LENGTH

    fun validateWebsite(website: String): Boolean {
        val trimmed = website.trim()
        if (trimmed.isEmpty()) return true
        return try {
            val uri = java.net.URI(trimmed)
            (uri.scheme == "https" || uri.scheme == "http") && !uri.host.isNullOrBlank()
        } catch (_: Exception) {
            false
        }
    }

    fun validateForm(input: PasswordFormInput): ValidationResult = ValidationResult(
        titleError = !validateTitle(input.title),
        passwordError = !validatePassword(input.password),
        websiteError = !validateWebsite(input.website)
    )

    fun validatePin(pin: CharArray): Boolean =
        pin.size in MIN_PIN_LENGTH..MAX_PIN_LENGTH && pin.all { it in '0'..'9' }

    fun validatePin(pin: String): Boolean =
        pin.length in MIN_PIN_LENGTH..MAX_PIN_LENGTH && pin.all { it in '0'..'9' }
}
