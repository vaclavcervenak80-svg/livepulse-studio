package sk.vasek.prompty2026.domain

enum class ItemKind {
    PROMPT,
    MESSAGE,
}

data class SavedItem(
    val id: String,
    val title: String,
    val body: String,
    val kind: ItemKind,
    val createdAt: Long,
    val updatedAt: Long = createdAt,
)

/** Abstrakcia lokálneho úložiska, vhodná aj pre čisté JVM unit testy. */
interface SavedItemStore {
    fun load(): List<SavedItem>
    fun save(items: List<SavedItem>)
}

class InMemorySavedItemStore(initial: List<SavedItem> = emptyList()) : SavedItemStore {
    private var items: List<SavedItem> = initial

    override fun load(): List<SavedItem> = items

    override fun save(items: List<SavedItem>) {
        this.items = items.toList()
    }
}
