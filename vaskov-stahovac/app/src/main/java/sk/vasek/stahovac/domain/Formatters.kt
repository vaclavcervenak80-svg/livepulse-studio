package sk.vasek.stahovac.domain

import java.util.Locale

object Formatters {

    fun formatBytes(bytes: Long?): String {
        if (bytes == null || bytes < 0) return "Neznáma"
        val value = bytes.toDouble()
        val units = listOf("B", "kB", "MB", "GB")
        var index = 0
        var scaled = value
        while (scaled >= 1024.0 && index < units.lastIndex) {
            scaled /= 1024.0
            index++
        }
        val pattern = if (index == 0) "%.0f" else if (scaled < 10) "%.1f" else "%.0f"
        return "${String.format(Locale("sk", "SK"), pattern, scaled)} ${units[index]}"
    }

    /** Čas pre TalkBack a prehrávač, napr. „1 min 05 s“ alebo „12 s“. */
    fun formatDuration(ms: Long): String {
        val totalSeconds = (ms / 1000L).coerceAtLeast(0L)
        val hours = totalSeconds / 3600L
        val minutes = (totalSeconds % 3600L) / 60L
        val seconds = totalSeconds % 60L
        return when {
            hours > 0 -> "$hours h %02d min %02d s".format(minutes, seconds)
            minutes > 0 -> "$minutes min %02d s".format(seconds)
            else -> "$seconds s"
        }
    }

    /** Krátky čas pre zobrazenie v zozname, napr. „1:05“. */
    fun formatClock(ms: Long): String {
        val totalSeconds = (ms / 1000L).coerceAtLeast(0L)
        val hours = totalSeconds / 3600L
        val minutes = (totalSeconds % 3600L) / 60L
        val seconds = totalSeconds % 60L
        return if (hours > 0) {
            "%d:%02d:%02d".format(hours, minutes, seconds)
        } else {
            "%d:%02d".format(minutes, seconds)
        }
    }

    /** Bezpečný názov súboru bez ciest a neplatných znakov. */
    fun sanitizeFileName(raw: String, fallback: String = "stiahnute_medium"): String {
        val withoutPath = raw.substringAfterLast('/').substringAfterLast('\\')
        val withoutQuery = withoutPath.substringBefore('?').substringBefore('#')
        val cleaned = withoutQuery
            .replace(Regex("[\\x00-\\x1F<>:\"/\\\\|?*]"), "_")
            .trim('.', ' ', '_')
        return cleaned.take(110).ifEmpty { fallback }
    }

    fun titleFromUrl(url: String): String =
        sanitizeFileName(url.substringBefore('?'), "stiahnute_medium")

    fun mediaKindFrom(fileName: String, contentType: String? = null): MediaKind {
        val ext = fileName.substringAfterLast('.', "").lowercase()
        val type = contentType?.substringBefore(';')?.trim()?.lowercase()
        return when {
            type?.startsWith("audio/") == true || ext in AUDIO_EXT -> MediaKind.AUDIO
            type?.startsWith("video/") == true || ext in VIDEO_EXT -> MediaKind.VIDEO
            type == "application/ogg" || type == "application/x-mpegurl" ||
                type == "application/vnd.apple.mpegurl" || ext == "m3u8" -> MediaKind.VIDEO
            else -> MediaKind.UNKNOWN
        }
    }

    private val VIDEO_EXT = setOf(
        "mp4", "m4v", "mkv", "webm", "mov", "avi", "ts", "m2ts", "3gp", "ogv"
    )
    private val AUDIO_EXT = setOf(
        "mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "flac", "wma"
    )
}
