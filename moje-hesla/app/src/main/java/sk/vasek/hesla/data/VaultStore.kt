package sk.vasek.hesla.data

import android.content.Context
import java.io.File

/** Abstrakcia úložiska zašifrovaného súboru trezora (umožňuje testovanie bez Android kontextu). */
interface VaultStore {
    fun read(): String?
    fun write(content: String)
    fun exists(): Boolean
}

class FileVaultStore(context: Context, fileName: String = "vault.enc") : VaultStore {
    private val file = File(context.filesDir, fileName)
    private val tempFile = File(context.filesDir, "$fileName.tmp")

    override fun read(): String? = if (file.exists()) file.readText(Charsets.UTF_8) else null

    override fun exists(): Boolean = file.exists()

    override fun write(content: String) {
        // Zapisujeme iba zašifrovaný obsah, atomicky cez dočasný súbor.
        tempFile.writeText(content, Charsets.UTF_8)
        if (!tempFile.renameTo(file)) {
            tempFile.delete()
            error("Nepodarilo sa zapísať súbor trezora.")
        }
    }
}
