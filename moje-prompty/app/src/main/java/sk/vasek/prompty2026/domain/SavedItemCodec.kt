package sk.vasek.prompty2026.domain

/**
 * Jednoduchý, bezzávislostný JSON kodek pre lokálne ukladanie položiek.
 * Čisté Kotlin JVM kódy (žiadny android.util.JsonReader), takže je plne testovateľný
 * v jednotkových testoch bez Android emulátora.
 */
object SavedItemCodec {
    fun encode(items: List<SavedItem>): String = buildString {
        append('[')
        items.forEachIndexed { index, item ->
            if (index > 0) append(',')
            append("{\"id\":").append(quote(item.id))
            append(",\"title\":").append(quote(item.title))
            append(",\"body\":").append(quote(item.body))
            append(",\"kind\":").append(quote(item.kind.name))
            append(",\"createdAt\":").append(item.createdAt)
            append(",\"updatedAt\":").append(item.updatedAt)
            append('}')
        }
        append(']')
    }

    fun decode(json: String): List<SavedItem> {
        val parser = Parser(json)
        val value = parser.parseValue()
        parser.skipWhitespace()
        if (parser.pos != json.length) throw IllegalArgumentException("Neočakávaný znak za JSON dátami.")
        if (value !is List<*>) throw IllegalArgumentException("Očakával sa zoznam uložených položiek.")
        return value.mapNotNull { entry ->
            if (entry !is Map<*, *>) return@mapNotNull null
            val id = entry["id"] as? String ?: return@mapNotNull null
            val title = entry["title"] as? String ?: return@mapNotNull null
            val body = entry["body"] as? String ?: return@mapNotNull null
            val kindName = entry["kind"] as? String ?: return@mapNotNull null
            val kind = runCatching { ItemKind.valueOf(kindName) }.getOrNull() ?: return@mapNotNull null
            val createdAt = (entry["createdAt"] as? Number)?.toLong() ?: 0L
            val updatedAt = (entry["updatedAt"] as? Number)?.toLong() ?: createdAt
            SavedItem(id, title, body, kind, createdAt, updatedAt)
        }
    }

    private fun quote(value: String): String = buildString(value.length + 2) {
        append('"')
        for (ch in value) {
            when (ch) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> if (ch.code < 0x20) append("\\u%04x".format(ch.code)) else append(ch)
            }
        }
        append('"')
    }

    private class Parser(private val input: String) {
        var pos = 0
            private set

        fun skipWhitespace() {
            while (pos < input.length && input[pos].isWhitespace()) pos++
        }

        fun parseValue(): Any? {
            skipWhitespace()
            if (pos >= input.length) throw IllegalArgumentException("Neočakávaný koniec JSON dát.")
            return when (input[pos]) {
                '[' -> parseArray()
                '{' -> parseObject()
                '"' -> parseString()
                't' -> literal("true", true)
                'f' -> literal("false", false)
                'n' -> literal("null", null)
                else -> parseNumber()
            }
        }

        private fun literal(text: String, value: Any?): Any? {
            if (!input.startsWith(text, pos)) throw IllegalArgumentException("Neplatný JSON literál pri $pos.")
            pos += text.length
            return value
        }

        private fun parseArray(): List<Any?> {
            pos++ // [
            val result = mutableListOf<Any?>()
            skipWhitespace()
            if (pos < input.length && input[pos] == ']') {
                pos++
                return result
            }
            while (true) {
                result.add(parseValue())
                skipWhitespace()
                if (pos >= input.length) throw IllegalArgumentException("Neuzavreté JSON pole.")
                when (input[pos]) {
                    ',' -> pos++
                    ']' -> {
                        pos++
                        return result
                    }
                    else -> throw IllegalArgumentException("Očakávala sa čiarka alebo ] pri $pos.")
                }
            }
        }

        private fun parseObject(): Map<String, Any?> {
            pos++ // {
            val result = mutableMapOf<String, Any?>()
            skipWhitespace()
            if (pos < input.length && input[pos] == '}') {
                pos++
                return result
            }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                if (pos >= input.length || input[pos] != ':') {
                    throw IllegalArgumentException("Očakávala sa dvojbodka pri $pos.")
                }
                pos++
                result[key] = parseValue()
                skipWhitespace()
                if (pos >= input.length) throw IllegalArgumentException("Neuzavretý JSON objekt.")
                when (input[pos]) {
                    ',' -> pos++
                    '}' -> {
                        pos++
                        return result
                    }
                    else -> throw IllegalArgumentException("Očakávala sa čiarka alebo } pri $pos.")
                }
            }
        }

        private fun parseString(): String {
            if (pos >= input.length || input[pos] != '"') {
                throw IllegalArgumentException("Očakával sa reťazec pri $pos.")
            }
            pos++
            val sb = StringBuilder()
            while (pos < input.length) {
                val ch = input[pos++]
                if (ch == '"') return sb.toString()
                if (ch == '\\') {
                    if (pos >= input.length) throw IllegalArgumentException("Neúplný escape v JSON.")
                    when (val esc = input[pos++]) {
                        '"' -> sb.append('"')
                        '\\' -> sb.append('\\')
                        '/' -> sb.append('/')
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            if (pos + 4 > input.length) throw IllegalArgumentException("Neúplný \\u kód.")
                            val hex = input.substring(pos, pos + 4)
                            pos += 4
                            sb.append(hex.toInt(16).toChar())
                        }
                        else -> throw IllegalArgumentException("Neznámy JSON escape: \\$esc")
                    }
                } else {
                    sb.append(ch)
                }
            }
            throw IllegalArgumentException("Neuzavretý JSON reťazec.")
        }

        private fun parseNumber(): Number {
            val start = pos
            while (pos < input.length && (input[pos].isDigit() || input[pos] == '-' || input[pos] == '+' || input[pos] == '.' || input[pos] == 'e' || input[pos] == 'E')) {
                pos++
            }
            val raw = input.substring(start, pos)
            return raw.toLongOrNull() ?: raw.toDoubleOrNull()
                ?: throw IllegalArgumentException("Neplatné JSON číslo pri $start: $raw")
        }
    }
}
