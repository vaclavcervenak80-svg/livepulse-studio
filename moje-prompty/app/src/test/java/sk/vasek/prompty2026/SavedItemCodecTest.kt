package sk.vasek.prompty2026

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.prompty2026.domain.ItemKind
import sk.vasek.prompty2026.domain.SavedItem
import sk.vasek.prompty2026.domain.SavedItemCodec

class SavedItemCodecTest {

    @Test
    fun `zakóduje a dekóduje slovenské texty, úvodzovky aj nové riadky`() {
        val items = listOf(
            SavedItem(
                id = "id-1",
                title = "Žiadosť o prompt",
                body = "Napíš „krátky“ text;\ns ďakujem!\n\"Úvodzovky\" \\ lomka",
                kind = ItemKind.PROMPT,
                createdAt = 1_700_000_000_000L,
                updatedAt = 1_700_000_000_500L,
            ),
            SavedItem(
                id = "id-2",
                title = "Správa pre šéfa",
                body = "Dobrý deň, posielam výsledky.",
                kind = ItemKind.MESSAGE,
                createdAt = 1_700_000_001_000L,
            ),
        )
        val json = SavedItemCodec.encode(items)
        assertEquals(items, SavedItemCodec.decode(json))
    }

    @Test
    fun `prázdny zoznam sa zakóduje a dekóduje`() {
        assertEquals("[]", SavedItemCodec.encode(emptyList()))
        assertTrue(SavedItemCodec.decode("[]").isEmpty())
    }

    @Test(expected = IllegalArgumentException::class)
    fun `poškodený JSON vyhodí chybu`() {
        SavedItemCodec.decode("[{\"id\": \"x\",")
    }
}
