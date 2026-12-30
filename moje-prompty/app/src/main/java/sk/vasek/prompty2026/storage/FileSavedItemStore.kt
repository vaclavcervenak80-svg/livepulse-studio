package sk.vasek.prompty2026.storage

import sk.vasek.prompty2026.domain.SavedItem
import sk.vasek.prompty2026.domain.SavedItemCodec
import sk.vasek.prompty2026.domain.SavedItemStore
import java.io.File

/** Lokálne úložisko v súbore aplikácie (žiaden cloud, žiadne oprávnenie na disk). */
class FileSavedItemStore(private val file: File) : SavedItemStore {
    override fun load(): List<SavedItem> {
        if (!file.exists()) return emptyList()
        return runCatching { SavedItemCodec.decode(file.readText(Charsets.UTF_8)) }
            .getOrDefault(emptyList())
    }

    override fun save(items: List<SavedItem>) {
        file.parentFile?.mkdirs()
        val temp = File(file.parentFile, "${file.name}.tmp")
        temp.writeText(SavedItemCodec.encode(items), Charsets.UTF_8)
        if (!temp.renameTo(file)) {
            file.writeText(SavedItemCodec.encode(items), Charsets.UTF_8)
            temp.delete()
        }
    }
}
