package sk.vasek.stahovac.data

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.StorageLocation
import java.io.File

/** Bezpečné ukladanie iba do úložiska aplikácie alebo cez MediaStore (bez oprávnení na úložisko). */
object MediaStorage {

    fun appDownloadDir(context: Context): File =
        context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir

    fun downloadsCacheDir(context: Context): File =
        File(context.cacheDir, "downloads").apply { mkdirs() }

    fun partFile(context: Context, id: String): File =
        File(downloadsCacheDir(context), "${Formatters.sanitizeFileName(id, "cast")}.part")

    fun segmentFile(context: Context, id: String, index: Int): File =
        File(downloadsCacheDir(context), "${Formatters.sanitizeFileName(id, "cast")}.cast$index")

    fun cleanupTemp(context: Context, id: String, segmentCount: Int = 0) {
        partFile(context, id).delete()
        repeat(segmentCount) { index -> segmentFile(context, id, index).delete() }
    }

    fun mimeType(fileName: String): String =
        MimeTypeMapCompat.fromExtension(fileName.substringAfterLast('.', "")) ?: "application/octet-stream"

    fun uniqueAppFile(context: Context, fileName: String): File {
        val dir = appDownloadDir(context)
        val safe = Formatters.sanitizeFileName(fileName)
        val base = safe.substringBeforeLast('.')
        val ext = safe.substringAfterLast('.', "").let { if (it == safe) "" else ".$it" }
        var candidate = File(dir, safe)
        var suffix = 1
        while (candidate.exists()) {
            candidate = File(dir, "$base ($suffix)$ext")
            suffix++
        }
        return candidate
    }

    /** Vytvorí záznam v MediaStore Downloads v stave „čaká na dokončenie“. */
    @android.annotation.TargetApi(29)
    fun createPendingMediaStoreEntry(context: Context, fileName: String, mime: String): Uri? {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, Formatters.sanitizeFileName(fileName))
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Vaškov sťahovač")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        return runCatching {
            context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        }.getOrNull()
    }

    fun finishMediaStoreEntry(context: Context, uri: Uri): Boolean = runCatching {
        val values = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
        context.contentResolver.update(uri, values, null, null) == 1
    }.getOrDefault(false)

    fun discardMediaStoreEntry(context: Context, uri: Uri) {
        runCatching { context.contentResolver.delete(uri, null, null) }
    }

    /** URI pre ExoPlayer alebo pre zdieľanie súboru. */
    fun uriForFile(context: Context, item: DownloadItem): Uri? {
        val stored = item.outputUri
        if (!stored.isNullOrBlank()) {
            val uri = Uri.parse(stored)
            if (uri.scheme == "content") return uri
            val file = File(stored)
            if (file.isFile) return uriFromFile(context, file)
        }
        val fallback = File(appDownloadDir(context), item.fileName)
        return if (fallback.isFile) uriFromFile(context, fallback) else null
    }

    fun uriFromFile(context: Context, file: File): Uri =
        FileProvider.getUriForFile(context, "${context.packageName}.suborovyposkytovatel", file)

    fun deleteOutput(context: Context, item: DownloadItem) {
        val stored = item.outputUri
        if (!stored.isNullOrBlank()) {
            val uri = Uri.parse(stored)
            if (uri.scheme == "content") {
                if (item.storageLocation == StorageLocation.MEDIA_STORE) {
                    runCatching { context.contentResolver.delete(uri, null, null) }
                }
                return
            }
            runCatching { File(stored).delete() }
        }
        runCatching { File(appDownloadDir(context), item.fileName).delete() }
    }

    fun displayPath(context: Context, item: DownloadItem): String =
        if (item.storageLocation == StorageLocation.MEDIA_STORE) {
            "Stiahnuté/Vaškov sťahovač/${item.fileName}"
        } else {
            "Úložisko aplikácie/Download/${item.fileName}"
        }
}

private object MimeTypeMapCompat {
    fun fromExtension(ext: String): String? =
        android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext.lowercase())
}
