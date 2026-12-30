package sk.vasek.chatbot.domain

import kotlin.math.abs

/**
 * Lokálny generátor odpovedí.
 *
 * Nevolá sieť a nepoužíva API kľúč. Odpovede sú tvorené z všeobecných pravidiel
 * a štýlového profilu. Nikdy nevymýšľa súkromné ani osobné fakty.
 */
class LocalReplyEngine {

    fun generateReply(userText: String, modelName: String): String {
        val text = userText.trim()
        if (text.isBlank()) {
            return "${StyleProfile.DISCLOSURE} Skúste napísať krátku otázku alebo správu a rád pomôžem."
        }

        if (StyleProfile.containsDisallowedPersonalRequest(text)) {
            return StyleProfile.refusalForPersonalRequest()
        }

        val normalized = text.lowercase()
        val safeModel = modelName.trim().ifBlank { ChatUiState.DEFAULT_MODEL_NAME }

        val body = when {
            containsAny(normalized, listOf("ahoj", "čau", "cau", "dobrý deň", "dobry den", "hello")) ->
                "Ahoj! Som tu, aby som pomohol vecne a bez zbytočných okolkov. Čo dnes riešime?"

            containsAny(normalized, listOf("kto si", "si vaško", "si vasko", "si skutočný", "si skutocny")) ->
                "${StyleProfile.DISCLOSURE} Môžem odpovedať v priateľskom slovenskom tóne, ale nevystupujem ako skutočná osoba."

            containsAny(normalized, listOf("ako sa máš", "ako sa mas")) ->
                "Ďakujem, mám sa digitálne výborne. Ak to pomôže, môžeme hneď prejsť na vašu otázku."

            containsAny(normalized, listOf("pomoc", "pomôž", "porad", "nevie", "neviem")) ->
                "Jasné, skúsim pomôcť. Napíšte, čo potrebujete vyriešiť, a ak treba, rozdelím to na jednoduché kroky."

            containsAny(normalized, listOf("vtip", "zasmej")) ->
                "Malý jemný vtip na cestu: prečo mal počítač radosť? Lebo konečne dostal jasný vstup. Teraz ale späť k veci — s čím pomôžem?"

            containsAny(normalized, listOf("ďak", "dakujem", "dak")) ->
                "Nemáte za čo. Ak budete potrebovať ďalšiu radu, som tu."

            containsAny(normalized, listOf("nastaven", "model")) ->
                "Názov alebo ID modelu si môžete zmeniť v nastaveniach. Aktuálne je nastavený model: $safeModel."

            normalized.endsWith("?") || containsAny(normalized, listOf("ako", "čo", "co", "prečo", "preco", "kedy", "kde")) ->
                "Dobrá otázka. Všeobecne platí, že najlepšie je začať cieľom, potom si overiť fakty a nakoniec vybrať najjednoduchšie riešenie. " +
                    "Ak mi napíšete viac detailov, odpoviem konkrétnejšie."

            text.length > 220 ->
                "Počul som vás. Vaša správa je dlhšia, takže stručne: zameral by som sa na hlavnú myšlienku a jeden ďalší krok. " +
                    "Ak chcete, môžem vám to pomôcť zhrnúť do bodov."

            else ->
                "Rozumiem. ${pickGeneralTip(normalized)} Ak chcete, napíšte viac detailov a upracím odpoveď presnejšie."
        }

        return "${StyleProfile.DISCLOSURE} $body"
    }

    private fun containsAny(text: String, needles: List<String>): Boolean = needles.any { text.contains(it) }

    private fun pickGeneralTip(seed: String): String {
        val tips = listOf(
            "Pri rozhodovaní pomáha porovnať prínosy, riziká a najbližší krok.",
            "Keď niečo nie je jasné, dobrá je krátka otázka a jednoduchý príklad.",
            "Aj malé kroky sa rátajú, hlavne keď sú pravidelné.",
            "Ak sa dá úloha rozdeliť, rieši sa ľahšie a pokojnejšie."
        )
        val index = abs(seed.hashCode()) % tips.size
        return tips[index]
    }
}
