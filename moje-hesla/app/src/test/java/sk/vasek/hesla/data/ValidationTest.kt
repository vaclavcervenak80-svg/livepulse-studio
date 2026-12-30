package sk.vasek.hesla.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ValidationTest {

    @Test
    fun titleValidation() {
        assertTrue(PasswordValidator.validateTitle("Banka"))
        assertFalse(PasswordValidator.validateTitle("   "))
        assertFalse(PasswordValidator.validateTitle("x".repeat(PasswordValidator.MAX_TITLE_LENGTH + 1)))
    }

    @Test
    fun passwordLengthValidation() {
        assertFalse(PasswordValidator.validatePassword("1234567"))
        assertTrue(PasswordValidator.validatePassword("12345678"))
        assertTrue(PasswordValidator.validatePassword("a".repeat(PasswordValidator.MAX_PASSWORD_LENGTH)))
        assertFalse(PasswordValidator.validatePassword("a".repeat(PasswordValidator.MAX_PASSWORD_LENGTH + 1)))
    }

    @Test
    fun websiteValidation() {
        assertTrue(PasswordValidator.validateWebsite(""))
        assertTrue(PasswordValidator.validateWebsite("https://banka.sk/prihlasenie"))
        assertTrue(PasswordValidator.validateWebsite("http://localhost:8080"))
        assertFalse(PasswordValidator.validateWebsite("banka.sk"))
        assertFalse(PasswordValidator.validateWebsite("ftp://banka.sk"))
        assertFalse(PasswordValidator.validateWebsite("https://"))
    }

    @Test
    fun pinValidation() {
        assertTrue(PasswordValidator.validatePin("1234"))
        assertTrue(PasswordValidator.validatePin("12345678"))
        assertFalse(PasswordValidator.validatePin("123"))
        assertFalse(PasswordValidator.validatePin("123456789"))
        assertFalse(PasswordValidator.validatePin("12ab"))
        assertTrue(PasswordValidator.validatePin("1234".toCharArray()))
    }

    @Test
    fun formValidationAggregatesErrors() {
        val result = PasswordValidator.validateForm(
            PasswordFormInput(title = "", password = "short", website = "zle")
        )
        assertFalse(result.isValid)
        assertTrue(result.titleError && result.passwordError && result.websiteError)

        val valid = PasswordValidator.validateForm(
            PasswordFormInput(title = "Banka", password = "dlheHeslo123", website = "https://banka.sk")
        )
        assertTrue(valid.isValid)
    }

    @Test
    fun generatedPasswordsAreStrongAndUnique() {
        val first = PasswordGenerator.generate()
        val second = PasswordGenerator.generate()
        assertEquals(20, first.length)
        assertNotEquals(first, second)
        assertTrue(first.any(Char::isLowerCase))
        assertTrue(first.any(Char::isUpperCase))
        assertTrue(first.any(Char::isDigit))
        assertTrue(first.any { !it.isLetterOrDigit() })
        for (i in 1..50) assertTrue(PasswordValidator.validatePassword(PasswordGenerator.generate(i + 8)))
    }
}
