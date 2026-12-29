package sk.vasek.stahovac.domain

import java.net.URI

enum class UrlError(val message: String) {
    EMPTY("Zadajte odkaz, ktorý chcete skontrolovať."),
    INVALID("Neplatný odkaz. Zadajte úplnú adresu http alebo https s názvom servera."),
    UNSUPPORTED_SCHEME("Podporované sú iba odkazy http a https."),
    CREDENTIALS("Odkaz nesmie obsahovať prihlasovacie údaje ani vložené prístupové tokeny."),
    LOCAL_ADDRESS("Tento odkaz vedie na miestny alebo systémový server a nie je povolený."),
    BLOCKED_DOMAIN(
        "Táto doména nie je podporovaná. Aplikácia nepodporuje sťahovanie z YouTube, " +
            "TikTok, Facebooku ani Instagramu. Použite iba vlastné alebo výslovne oprávnené " +
            "priame odkazy a nešifrované HLS streamy."
    )
}

sealed class UrlValidation {
    data class Valid(val url: String) : UrlValidation()
    data class Rejected(val error: UrlError) : UrlValidation()
}

/**
 * Povolí iba priame http/https odkazy. Neskráca, neprepája ani neobchádza
 * prihlasovanie, paywally ani technické ochrany.
 */
object UrlPolicy {

    val BLOCKED_DOMAINS = listOf(
        "youtube.com",
        "youtu.be",
        "youtube-nocookie.com",
        "tiktok.com",
        "facebook.com",
        "fb.com",
        "instagram.com",
        "instagr.am"
    )

    fun validate(rawInput: String): UrlValidation {
        val trimmed = rawInput.trim()
        if (trimmed.isEmpty()) return UrlValidation.Rejected(UrlError.EMPTY)

        val beforeColon = trimmed.substringBefore(':')
        val hasScheme = trimmed.contains("://") || (
            trimmed.contains(':') &&
                beforeColon.matches(Regex("^[a-zA-Z][a-zA-Z0-9+.-]*$")) &&
                !beforeColon.contains('.') &&
                beforeColon.lowercase() != "localhost"
            )

        val withScheme = if (hasScheme) {
            trimmed
        } else if (looksLikeHost(trimmed) || trimmed.startsWith("localhost")) {
            "https://$trimmed"
        } else {
            return UrlValidation.Rejected(UrlError.INVALID)
        }

        val uri = runCatching { URI(withScheme) }.getOrNull()
            ?: return UrlValidation.Rejected(UrlError.INVALID)

        val scheme = uri.scheme?.lowercase()
        if (scheme != "http" && scheme != "https") {
            return UrlValidation.Rejected(UrlError.UNSUPPORTED_SCHEME)
        }

        if (!uri.userInfo.isNullOrEmpty()) {
            return UrlValidation.Rejected(UrlError.CREDENTIALS)
        }

        val host = uri.host?.lowercase()?.trimEnd('.')
            ?: return UrlValidation.Rejected(UrlError.INVALID)
        if (host.isEmpty() || host.any { it.isWhitespace() }) {
            return UrlValidation.Rejected(UrlError.INVALID)
        }
        if (uri.port != -1 && (uri.port < 1 || uri.port > 65535)) {
            return UrlValidation.Rejected(UrlError.INVALID)
        }

        if (isBlockedHost(host)) return UrlValidation.Rejected(UrlError.BLOCKED_DOMAIN)
        if (isLocalOrMetadataHost(host)) return UrlValidation.Rejected(UrlError.LOCAL_ADDRESS)

        return UrlValidation.Valid(uri.toString())
    }

    fun isBlockedHost(host: String): Boolean {
        val normalized = host.lowercase().trimEnd('.')
        return BLOCKED_DOMAINS.any { domain ->
            normalized == domain || normalized.endsWith(".$domain")
        }
    }

    private fun looksLikeHost(value: String): Boolean {
        if (value.any { it.isWhitespace() }) return false
        val hostPart = value.substringBefore('/').substringBefore('?').substringBefore('#')
        return hostPart.contains('.') && hostPart.firstOrNull()?.isLetterOrDigit() == true
    }

    private fun isLocalOrMetadataHost(host: String): Boolean {
        if (host == "localhost" || host == "0.0.0.0" || host == "::1" || host == "[::1]" ||
            host.startsWith("127.") || host.startsWith("fe80:")
        ) {
            return true
        }
        // Cloud metadata endpoint; bežné domáce alebo firemné LAN adresy ostanú povolené.
        if (host == "169.254.169.254" || host == "metadata.google.internal") return true
        return false
    }
}
