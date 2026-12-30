package sk.vasek.chatbot.domain

object ModelNameValidator {
    const val MAX_LENGTH = 80
    const val MIN_LENGTH = 1

    fun normalize(input: String): String {
        return input.trim().replace(Regex("\\s+"), " ")
    }

    fun validate(input: String): ValidationResult {
        val normalized = normalize(input)
        return when {
            normalized.isBlank() -> ValidationResult.InvalidEmpty
            normalized.length < MIN_LENGTH -> ValidationResult.InvalidEmpty
            normalized.length > MAX_LENGTH -> ValidationResult.InvalidTooLong(MAX_LENGTH)
            else -> ValidationResult.Valid(normalized)
        }
    }

    sealed interface ValidationResult {
        data class Valid(val value: String) : ValidationResult
        data object InvalidEmpty : ValidationResult
        data class InvalidTooLong(val maxLength: Int) : ValidationResult
    }
}
