package sk.vasek.prompty2026.domain

/**
 * Predvídateľné, opakova­teľné čistenie textu z diktovania.
 * Žiadne „magické“ prepisy ani odstraňovanie významu: každá úprava je voliteľná
 * a riadená [CleanupOptions].
 */
data class CleanupOptions(
    val normalizeSpaces: Boolean = true,
    val fixPunctuation: Boolean = true,
    val capitalizeSentences: Boolean = true,
    val normalizeParagraphs: Boolean = true,
    val removeFillers: Boolean = true,
    val addMissingTerminalPunctuation: Boolean = false,
    val paragraphMaxChars: Int = 320,
) : java.io.Serializable {
    companion object {
        /** Bezpečný profil: iba medzery, interpunkcia, veľké písmená a odseky. */
        val SAFE = CleanupOptions(removeFillers = false)

        /** Štandardný profil: odstráni aj známe slovenské výplňové slová. */
        val DEFAULT = CleanupOptions()
    }
}

object PromptCleaner {
    /**
     * Uzavretý zoznam unambiguousných výplňových slov v slovenčine.
     * Odstraňujú sa iba ako samostatné slová (nie ako súčasť iného slova)
     * a iba vtedy, ak vo vete zostane aspoň jedno iné slovo.
     */
    val FILLER_WORDS: Set<String> = setOf(
        "ehm", "hm", "mmm", "uh", "um", "akože", "proste", "vlastne", "teda", "čiže"
    )

    private val FILLER_PATTERN = Regex(
        "(?<!\\p{L})(?:${FILLER_WORDS.joinToString("|")}),?(?=\\s|$|[.!?;:)\\]„\"»])",
        RegexOption.IGNORE_CASE,
    )
    private val SENTENCE_SPLIT = Regex("(?<=[.!?\\n])")
    private val BULLET_LINE = Regex("^\\s*(?:[-•*]|\\d+[.)])\\s+")

    fun clean(input: String, options: CleanupOptions = CleanupOptions.DEFAULT): String {
        var text = input.replace("\r\n", "\n").replace('\r', '\n')
        text = text.replace('\u00A0', ' ').replace('\u2007', ' ').replace('\u202F', ' ').replace('\t', ' ')

        if (options.normalizeSpaces) {
            text = normalizeHorizontalSpaces(text)
        }
        if (options.removeFillers) {
            text = removeFillers(text)
        }
        if (options.fixPunctuation) {
            text = fixPunctuation(text)
        }
        if (options.capitalizeSentences) {
            text = capitalizeSentences(text)
        }
        if (options.normalizeParagraphs) {
            text = normalizeParagraphs(text, options.paragraphMaxChars)
        } else {
            text = text.replace("\n{3,}".toRegex(), "\n\n")
        }
        if (options.addMissingTerminalPunctuation && text.isNotBlank()) {
            val trimmed = text.trimEnd()
            val last = trimmed.last()
            if (last !in ".!?:;…\"')") {
                text = "$trimmed."
            }
        }
        return text.trim()
    }

    private fun normalizeHorizontalSpaces(text: String): String =
        text.lines().joinToString("\n") { line -> line.replace(" {2,}".toRegex(), " ").trimEnd() }

    private fun removeFillers(text: String): String {
        if (text.isBlank()) return text
        return SENTENCE_SPLIT.split(text).joinToString("") { segment ->
            val words = segment.split(Regex("\\s+")).filter { it.isNotEmpty() && it.any(Char::isLetterOrDigit) }
            val meaningful = words.filterNot {
                it.trim { ch -> ch in ".,!?;:„\"«»()[]" }.lowercase() in FILLER_WORDS
            }
            if (meaningful.isEmpty()) segment
            else FILLER_PATTERN.replace(segment, "")
                .replace(" {2,}".toRegex(), " ")
                .replace("^\\s*([,;:])".toRegex(), "$1")
                .replace(" ([,.!?;:])".toRegex(), "$1")
        }
    }

    private fun fixPunctuation(text: String): String {
        // Chráň trojbodku a desatinné čiary/body pred zmenou.
        val ellipsis = "\uE000"
        val decimalComma = "\uE001"
        val decimalDot = "\uE002"
        var out = text.replace("\\.{3,}".toRegex(), ellipsis)
        out = out.replace("(?<=\\d),(?=\\d)".toRegex(), decimalComma)
        out = out.replace("(?<=\\d)\\.(?=\\d)".toRegex(), decimalDot)

        out = out.replace("([!?;:,])\\1+".toRegex(), "$1")
        out = out.replace("\\s+([,.!?;:])".toRegex(), "$1")
        out = out.replace("(?<![\\d$decimalComma$decimalDot])([,.;:!?])(?!\\s|\\d|[$ellipsis])(?=\\p{L})".toRegex(), "$1 ")
        out = out.replace("\\s+($ellipsis)".toRegex(), "$1")
        out = out.replace("($ellipsis)(?=\\p{L})".toRegex(), "$1 ")
        out = out.replace("([,.!?;:])(\\s+)(?=[,.;:!?])".toRegex(), "$1 ")

        return out
            .replace(ellipsis, "...")
            .replace(decimalComma, ",")
            .replace(decimalDot, ".")
            .replace(" {2,}".toRegex(), " ")
            .lines().joinToString("\n") { it.trimEnd() }
    }

    private fun capitalizeSentences(text: String): String {
        val sb = StringBuilder(text.length + 8)
        var atSentenceStart = true
        var prevDigit = false
        for (ch in text) {
            val letter = ch.isLetter()
            if (atSentenceStart && letter) {
                sb.append(ch.uppercaseChar())
                atSentenceStart = false
            } else {
                sb.append(ch)
                if (ch == '.' && !prevDigit) atSentenceStart = true
                else if (ch == '!' || ch == '?' || ch == '\n') atSentenceStart = true
                else if (!ch.isWhitespace() && !(ch.isPunctuationChar)) atSentenceStart = false
            }
            prevDigit = ch.isDigit()
        }
        // Slovenské „ja“ sa píše vždy s veľkým písmenom, ale iba ako samostatné slovo.
        return Regex("(?<!\\p{L})ja(?!\\p{L})").replace(sb.toString()) { "Ja" }
    }

    private fun normalizeParagraphs(text: String, maxChars: Int): String {
        val blocks = text.replace("\n{3,}".toRegex(), "\n\n").split(Regex("\n\\s*\n"))
        return blocks.joinToString("\n\n") { block ->
            val trimmed = block.trim()
            if (trimmed.isEmpty() || trimmed.length <= maxChars) return@joinToString trimmed
            if (trimmed.lines().any { BULLET_LINE.matches(it) }) return@joinToString trimmed

            // Rozdelíme na vety a zoskupíme ich do odsekov podľa maximálnej dĺžky.
            val sentences = SENTENCE_SPLIT.split(trimmed).map { it.trim() }.filter { it.isNotEmpty() }
            if (sentences.size <= 1) return@joinToString trimmed
            val groups = mutableListOf<String>()
            val current = StringBuilder()
            for (sentence in sentences) {
                if (current.isNotEmpty() && current.length + 1 + sentence.length > maxChars) {
                    groups.add(current.toString())
                    current.clear()
                }
                if (current.isNotEmpty()) current.append(' ')
                current.append(sentence)
            }
            if (current.isNotEmpty()) groups.add(current.toString())
            groups.joinToString("\n\n")
        }
    }

    private val Char.isPunctuationChar: Boolean
        get() = this in ".,!?;:„\"«»()[]—–-/\\@#&*"
}
