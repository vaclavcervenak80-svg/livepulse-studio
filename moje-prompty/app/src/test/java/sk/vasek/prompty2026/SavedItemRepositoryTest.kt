package sk.vasek.prompty2026

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import sk.vasek.prompty2026.domain.InMemorySavedItemStore
import sk.vasek.prompty2026.domain.ItemKind
import sk.vasek.prompty2026.domain.SavedItemRepository
import sk.vasek.prompty2026.storage.FileSavedItemStore
import java.io.File

class SavedItemRepositoryTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    private fun repository(): SavedItemRepository {
        var counter = 0
        return SavedItemRepository(
            InMemorySavedItemStore(),
            idFactory = { "id-${++counter}" },
        )
    }

    @Test
    fun `pridá prompt a správu a oddelí ich podľa typu`() {
        val repo = repository()
        val prompt = repo.add(ItemKind.PROMPT, "  Napíš článok o Slovači  ", 100L)
        val message = repo.add(ItemKind.MESSAGE, "Dobrý deň, toto je moja správa", 200L)
        assertTrue(prompt != null)
        assertTrue(message != null)
        assertEquals("Napíš článok o Slovači", prompt!!.body)
        assertEquals(listOf(message), repo.list(ItemKind.MESSAGE))
        assertEquals(listOf(prompt), repo.list(ItemKind.PROMPT))
        assertEquals(2, repo.list().size)
    }

    @Test
    fun `odmietne prázdny text`() {
        val repo = repository()
        assertNull(repo.add(ItemKind.PROMPT, "   \n  ", 100L))
        assertTrue(repo.list().isEmpty())
    }

    @Test
    fun `vyhľadávanie ignoruje diakritiku a veľkosť písmen`() {
        val repo = repository()
        repo.add(ItemKind.PROMPT, "Napíš báseň o koni a žene", 100L)
        repo.add(ItemKind.MESSAGE, "Posielam faktúru", 200L)
        assertEquals(1, repo.list(query = "KONI").size)
        assertEquals(1, repo.list(query = "zene").size)
        assertEquals(1, repo.list(query = "ZENE KONI").size)
        assertEquals(0, repo.list(query = "napíš posielam").size) // slová musia byť v tej istej položke
    }

    @Test
    fun `aktualizuje text aj automatický názov a zoradí podľa času úpravy`() {
        val repo = repository()
        val older = repo.add(ItemKind.PROMPT, "Prvý prompt", 100L)!!
        val newer = repo.add(ItemKind.PROMPT, "Druhý prompt", 200L)!!
        val updated = repo.update(older.id, "Úplne nový prompt", 300L)
        assertEquals("Úplne nový prompt", updated!!.title)
        assertEquals(300L, updated.updatedAt)
        assertEquals(100L, updated.createdAt)
        assertEquals(listOf(older.id, newer.id).sorted(), repo.list().map { it.id }.sorted())
        assertEquals(updated.id, repo.list().first().id)
        assertNull(repo.update("neexistuje", "text", 400L))
        assertNull(repo.update(newer.id, "  ", 400L))
    }

    @Test
    fun `vymaže položku a pretrvá zmeny do úložiska`() {
        val store = InMemorySavedItemStore()
        val repo = SavedItemRepository(store, idFactory = { "id-fixed" })
        repo.add(ItemKind.MESSAGE, "Správa", 100L)
        assertTrue(repo.delete("id-fixed"))
        assertFalse(repo.delete("id-fixed"))
        assertTrue(store.load().isEmpty())
    }

    @Test
    fun `pretrvá uloženie do súboru a načíta ho znova`() {
        val file = File(tempFolder.root, "data/moje_texty.json")
        val first = SavedItemRepository(FileSavedItemStore(file), idFactory = { "id-1" })
        first.add(ItemKind.PROMPT, "Môj prvý prompt s diakritikou: žluťoučký kôň", 100L)
        first.add(ItemKind.MESSAGE, "Moja správa\ns dvoma riadkami", 200L)

        val second = SavedItemRepository(FileSavedItemStore(file))
        assertEquals(2, second.reload().size)
        assertEquals("Môj prvý prompt s diakritikou: žluťoučký kôň", second.list(ItemKind.PROMPT).single().body)
        assertEquals("Moja správa\ns dvoma riadkami", second.list(ItemKind.MESSAGE).single().body)
    }
}
