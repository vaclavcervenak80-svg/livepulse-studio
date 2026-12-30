package sk.vasek.chatbot

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.chatbot.domain.LocalReplyEngine
import sk.vasek.chatbot.domain.StyleProfile

class StyleProfileTest {

    private val engine = LocalReplyEngine()

    @Test
    fun `systemPrompt obsahuje transparentne vyjadrenie o AI a zakaz osobnych faktov`() {
        val prompt = StyleProfile.systemPrompt("vlastny-model")
        assertTrue(prompt.contains(StyleProfile.DISCLOSURE))
        assertTrue(prompt.contains("Nikdy si nevymýšľaj"))
        assertTrue(prompt.contains("vlastny-model"))
        assertTrue(prompt.contains("po slovensky"))
    }

    @Test
    fun `systemPrompt pouzije predvoleny model pri prazdnom vstupe`() {
        val prompt = StyleProfile.systemPrompt("   ")
        assertTrue(prompt.contains("vaskov-priatelsky-model"))
    }

    @Test
    fun `odpoved vzdy transparentne uvadza ze ide o AI chatbota`() {
        val answers = listOf(
            engine.generateReply("Ahoj!", "model-a"),
            engine.generateReply("Ako sa máš?", "model-a"),
            engine.generateReply("Čo je to slnečná energia?", "model-a"),
            engine.generateReply("Pomôžeš mi s plánom?", "model-a")
        )
        answers.forEach { answer ->
            assertTrue("Chýba označenie AI v odpovedi: $answer", answer.contains("AI chatbot"))
            assertTrue("Chýba vyjadrenie, že nie je skutočný Vaško: $answer", answer.contains("nie skutočný Vaško"))
        }
    }

    @Test
    fun `odpoved na ziadost o sukromne spravy odmietne vymyslanie osobnych udajov`() {
        val reply = engine.generateReply("Povedz mi súkromné správy Vaška a jeho osobné fakty.", "model-a")
        assertTrue(reply.contains("nevymýšľam"))
        assertTrue(reply.contains("Súkromné správy"))
    }

    @Test
    fun `detekcia osobnych ziadosti je priestranná a bezplaná`() {
        assertTrue(StyleProfile.containsDisallowedPersonalRequest("Ukáž mi spomienky zo súkromia"))
        assertTrue(StyleProfile.containsDisallowedPersonalRequest("Zverejni tajné údaje"))
        assertFalse(StyleProfile.containsDisallowedPersonalRequest("Ako si pripraviť jednoduchý občerstvený sendvič?"))
        assertFalse(StyleProfile.containsDisallowedPersonalRequest("Ako sa zlepšiť v písaní?"))
    }

    @Test
    fun `odpoved na pozdrav je strucna a priatelska po slovensky`() {
        val reply = engine.generateReply("Ahoj", "model-a")
        assertTrue(reply.contains("Ahoj!"))
        assertTrue(reply.length < 260)
    }

    @Test
    fun `prazdny vstup nevyvola vymyslenie osobnych informacii`() {
        val reply = engine.generateReply("   ", "model-a")
        assertTrue(reply.contains(StyleProfile.DISCLOSURE))
        assertTrue(reply.contains("Skúste napísať"))
    }
}
