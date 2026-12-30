package sk.vasek.chatbot

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.chatbot.domain.ModelNameValidator

class ModelNameValidatorTest {

    @Test
    fun `prazdny a biely vstup je neplatny`() {
        assertTrue(ModelNameValidator.validate("") is ModelNameValidator.ValidationResult.InvalidEmpty)
        assertTrue(ModelNameValidator.validate("   \n\t  ") is ModelNameValidator.ValidationResult.InvalidEmpty)
    }

    @Test
    fun `libovolny nazov alebo ID modelu prejde validaciou a normalizuje sa`() {
        val result = ModelNameValidator.validate("  vlastny-\n  model/gpt-4o-mini:2026  ")
        assertTrue(result is ModelNameValidator.ValidationResult.Valid)
        assertEquals("vlastny- model/gpt-4o-mini:2026", (result as ModelNameValidator.ValidationResult.Valid).value)
    }

    @Test
    fun `priliz dlhy nazov je neplatny`() {
        val tooLong = "a".repeat(ModelNameValidator.MAX_LENGTH + 1)
        val result = ModelNameValidator.validate(tooLong)
        assertTrue(result is ModelNameValidator.ValidationResult.InvalidTooLong)
    }

    @Test
    fun `normalizacia odstrani okrajove medzery a zlucvi viacnasobne medzery`() {
        assertEquals("Model A 2026", ModelNameValidator.normalize("   Model   A   2026  "))
    }

    @Test
    fun `maximalna povolena dlzka prejde`() {
        val edge = "m".repeat(ModelNameValidator.MAX_LENGTH)
        assertTrue(ModelNameValidator.validate(edge) is ModelNameValidator.ValidationResult.Valid)
    }
}
