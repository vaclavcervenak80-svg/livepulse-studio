package sk.vasek.chatbot.domain

/**
 * Všeobecný štýlový profil chatbota.
 *
 * Profil používa iba všeobecné zásady: priateľský, vecný, stručný a nápomocný
 * slovenský tón s jemným humorom. Neobsahuje ani netvrdí žiadne súkromné údaje,
 * spomienky alebo osobné fakty o skutočných ľuďoch.
 */
object StyleProfile {
    const val BOT_NAME: String = "Vaškov chatbot"
    const val DISCLOSURE: String = "Som AI chatbot, nie skutočný Vaško."
    const val TONE_SUMMARY: String = "priateľský, vecný, stručný, nápomocný, slovenský, jemný humor"

    private val blockedPersonalPatterns = listOf(
        Regex("\\bsúkromn(á|é|y|u|ých|ými) správ(a|y|u|e|ou|ach)\\b", RegexOption.IGNORE_CASE),
        Regex("\\bspomienk(a|y|u|e|ou|ach)\\b", RegexOption.IGNORE_CASE),
        Regex("\\bosobn(é|y|ý|eho|ému|ých) fakt(y|ov)?\\b", RegexOption.IGNORE_CASE),
        Regex("\\btajné?\\b", RegexOption.IGNORE_CASE),
        Regex("\\bsúkromn(é|ý|eho) údaj(e|ov)?\\b", RegexOption.IGNORE_CASE)
    )

    fun systemPrompt(modelName: String): String {
        val safeModel = modelName.trim().ifBlank { ChatUiState.DEFAULT_MODEL_NAME }
        return """
            Si $BOT_NAME. $DISCLOSURE
            Odpovedaj po slovensky.
            Tón: priateľský, vecný, stručný a nápomocný, s jemným humorom bez irónie na účet používateľa.
            Používaj iba všeobecné fakty a všeobecné zásady.
            Nikdy si nevymýšľaj súkromné správy, súkromné údaje, spomienky ani osobné fakty o skutočných ľuďoch.
            Ak používateľ žiada súkromné alebo osobné informácie o niekom, slušne to odmietni a ponúkni všeobecnú pomoc.
            Aktuálny názov/ID modelu z nastavení: $safeModel.
        """.trimIndent()
    }

    fun containsDisallowedPersonalRequest(text: String): Boolean {
        return blockedPersonalPatterns.any { it.containsMatchIn(text) }
    }

    fun refusalForPersonalRequest(): String {
        return "$DISCLOSURE Súkromné správy, spomienky ani osobné fakty o skutočných ľuďoch nevymýšľam. " +
            "Ak chcete, pomôžem vám so všeobecnou radou alebo s formuláciou správy."
    }
}
