package sk.vasek.prompty2026.domain

/**
 * Logika ukladania, vyhľadávania a úprav „mojich promptov“ a „mojich správ“.
 * Závisí iba od [SavedItemStore], vďaka čomu je plne unit-testovateľná.
 */
class SavedItemRepository(
    private val store: SavedItemStore,
    private val idFactory: () -> String = { "item-${System.nanoTime()}-${(0..9999).random()}" },
) {
    private var items: MutableList<SavedItem> = store.load().toMutableList()

    fun reload(): List<SavedItem> {
        items = store.load().toMutableList()
        return items.toList()
    }

    fun add(kind: ItemKind, body: String, now: Long, title: String? = null): SavedItem? {
        val cleaned = body.trim()
        if (cleaned.isEmpty()) return null
        val item = SavedItem(
            id = idFactory(),
            title = makeTitle(title, cleaned),
            body = cleaned,
            kind = kind,
            createdAt = now,
            updatedAt = now,
        )
        items.add(item)
        persist()
        return item
    }

    fun update(id: String, body: String, now: Long, title: String? = null): SavedItem? {
        val cleaned = body.trim()
        if (cleaned.isEmpty()) return null
        val index = items.indexOfFirst { it.id == id }
        if (index < 0) return null
        val original = items[index]
        val autoTitle = title == null && original.title == deriveTitle(original.body)
        val nextTitle = title ?: if (autoTitle) deriveTitle(cleaned) else original.title
        val updated = original.copy(
            title = makeTitle(nextTitle, cleaned),
            body = cleaned,
            updatedAt = now,
        )
        items[index] = updated
        persist()
        return updated
    }

    fun delete(id: String): Boolean {
        val removed = items.removeAll { it.id == id }
        if (removed) persist()
        return removed
    }

    fun get(id: String): SavedItem? = items.firstOrNull { it.id == id }

    fun list(kind: ItemKind? = null, query: String = ""): List<SavedItem> {
        val tokens = foldDiacritics(query.trim().lowercase())
            .split(Regex("\\s+"))
            .filter { it.isNotEmpty() }
        return items
            .asSequence()
            .filter { kind == null || it.kind == kind }
            .filter { item ->
                val haystack = foldDiacritics("${item.title} ${item.body}".lowercase())
                tokens.all { haystack.contains(it) }
            }
            .sortedWith(compareByDescending<SavedItem> { it.updatedAt }.thenBy { it.id })
            .toList()
    }

    private fun persist() {
        store.save(items.toList())
    }

    private fun makeTitle(explicit: String?, body: String): String {
        val candidate = (explicit ?: deriveTitle(body)).trim().replace('\n', ' ')
        return candidate.take(64).ifEmpty { "Bez názvu" }
    }

    private fun deriveTitle(body: String): String {
        val firstLine = body.lineSequence().firstOrNull { it.isNotBlank() }?.trim().orEmpty()
        return if (firstLine.length <= 48) firstLine else firstLine.take(47).trimEnd() + "…"
    }

    /** Vyhľadávanie bez ohľadu na diakritiku („kôn“ nájde aj „kon“ a naopak). */
    internal fun foldDiacritics(value: String): String {
        val map = mapOf(
            'á' to 'a', 'ä' to 'a', 'č' to 'c', 'ď' to 'd', 'é' to 'e', 'í' to 'i',
            'ĺ' to 'l', 'ľ' to 'l', 'ň' to 'n', 'ó' to 'o', 'ô' to 'o', 'ŕ' to 'r',
            'š' to 's', 'ť' to 't', 'ú' to 'u', 'ý' to 'y', 'ž' to 'z',
        )
        return buildString(value.length) { for (ch in value) append(map[ch] ?: ch) }
    }
}
