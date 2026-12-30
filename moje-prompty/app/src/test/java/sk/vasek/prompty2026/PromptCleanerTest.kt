package sk.vasek.prompty2026

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.prompty2026.domain.CleanupOptions
import sk.vasek.prompty2026.domain.PromptCleaner

class PromptCleanerTest {

    @Test
    fun `normalizuje medzery, tabulatory a nezlomne medzery`() {
        val input = "  ahoj\u00A0   svete\t ,  napíš\n\n\n  prompt   "
        assertEquals("Ahoj svete, napíš\n\nPrompt", PromptCleaner.clean(input))
    }

    @Test
    fun `opraví interpunkciu a zachová trojbodku aj desatinnú čiaru`() {
        val input = "dobrý deň , ako sa máš??   mám 3,14 eur ...  na to treba"
        assertEquals(
            "Dobrý deň, ako sa máš? Mám 3,14 eur... Na to treba",
            PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(removeFillers = false, normalizeParagraphs = false))
        )
    }

    @Test
    fun `píše veľké písmená na začiatku viet a slovenské ja`() {
        val input = "dobrý deň. ja potrebujem prompt. čo máš?"
        assertEquals(
            "Dobrý deň. Ja potrebujem prompt. Čo máš?",
            PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(removeFillers = false, normalizeParagraphs = false))
        )
    }

    @Test
    fun `opatrne odstráni iba samostatné výplňové slová`() {
        val input = "ehm, napíš mi proste krátky text v prostredí aplikácie"
        assertEquals(
            "Napíš mi krátky text v prostredí aplikácie.",
            PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(normalizeParagraphs = false, addMissingTerminalPunctuation = true))
        )
    }

    @Test
    fun `nevymaže výplňové slovo ak je jediným slom vo vete`() {
        val input = "ehm. napíš text"
        assertEquals("Ehm. Napíš text.", PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(normalizeParagraphs = false, addMissingTerminalPunctuation = true)))
    }

    @Test
    fun `bezpečný profil ponechá výplňové slová`() {
        val input = "ehm, napíš mi proste text"
        val result = PromptCleaner.clean(input, CleanupOptions.SAFE.copy(normalizeParagraphs = false, addMissingTerminalPunctuation = true))
        assertEquals("Ehm, napíš mi proste text.", result)
        assertTrue(result.contains("proste"))
    }

    @Test
    fun `rozdelí dlhý text na odseky na hraniciach viet`() {
        val sentences = List(8) { index ->
            "Veta číslo $index popisuje dlhší prompt na vyčistenie textu z diktovania."
        }
        val input = sentences.joinToString(" ")
        val output = PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(paragraphMaxChars = 220))
        assertTrue(output.contains("\n\n"))
        assertFalse(output.contains(" {2,}".toRegex()))
        assertTrue(output.lines().all { it.length <= 220 || it.isEmpty() })
    }

    @Test
    fun `čistenie je idempotentné`() {
        val input = "  ehm,  dva   krát ,  napíš   prompt??  ja  to potrebujem "
        val first = PromptCleaner.clean(input)
        assertEquals(first, PromptCleaner.clean(first))
    }

    @Test
    fun `pridá chýbajúcu bodku iba keď je zapnuté`() {
        val input = "napíš krátky zoznam"
        assertEquals(
            "Napíš krátky zoznam",
            PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(addMissingTerminalPunctuation = false, normalizeParagraphs = false))
        )
        assertEquals(
            "Napíš krátky zoznam.",
            PromptCleaner.clean(input, CleanupOptions.DEFAULT.copy(addMissingTerminalPunctuation = true, normalizeParagraphs = false))
        )
    }
}
