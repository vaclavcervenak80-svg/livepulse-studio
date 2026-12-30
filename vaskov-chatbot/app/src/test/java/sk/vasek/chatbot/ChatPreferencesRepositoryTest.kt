package sk.vasek.chatbot

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.chatbot.data.ChatHistoryCodec
import sk.vasek.chatbot.domain.ChatMessage
import sk.vasek.chatbot.domain.Sender

class ChatPreferencesRepositoryTest {

    @Test
    fun `zakodovana historia sa da spätne precitat bez straty`() {
        val original = listOf(
            ChatMessage(id = "1", text = "Ahoj", sender = Sender.USER, timestampMillis = 1000L),
            ChatMessage(id = "2", text = "Ahoj! Som AI chatbot.", sender = Sender.BOT, timestampMillis = 2000L)
        )
        val raw = ChatHistoryCodec.encode(original)
        val decoded = ChatHistoryCodec.decode(raw)

        assertEquals(original, decoded)
    }

    @Test
    fun `poskodeny alebo prazdny json vrati prazdnu historiu`() {
        assertTrue(ChatHistoryCodec.decode(null).isEmpty())
        assertTrue(ChatHistoryCodec.decode("").isEmpty())
        assertTrue(ChatHistoryCodec.decode("{neplatny").isEmpty())
    }

    @Test
    fun `neplatny odosielatel alebo prazdna sprava sa ignoruju`() {
        val raw = """[{"id":"1","text":"Platna","sender":"USER","timestampMillis":10},
            |{"id":"2","text":"   ","sender":"BOT","timestampMillis":20},
            |{"id":"3","text":"Zla","sender":"UNKNOWN","timestampMillis":30}]""".trimMargin()

        val decoded = ChatHistoryCodec.decode(raw)
        assertEquals(1, decoded.size)
        assertEquals("Platna", decoded.first().text)
    }
}
