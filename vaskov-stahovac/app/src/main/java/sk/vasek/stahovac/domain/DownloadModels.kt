package sk.vasek.stahovac.domain

enum class DownloadState {
    QUEUED, DOWNLOADING, PAUSED, COMPLETED, FAILED, CANCELLED;

    val slovakLabel: String
        get() = when (this) {
            QUEUED -> "V poradí"
            DOWNLOADING -> "Sťahuje sa"
            PAUSED -> "Pozastavené"
            COMPLETED -> "Dokončené"
            FAILED -> "Chyba"
            CANCELLED -> "Zrušené"
        }
}

enum class MediaKind {
    VIDEO, AUDIO, UNKNOWN;

    val slovakLabel: String
        get() = when (this) {
            VIDEO -> "Video"
            AUDIO -> "Zvuk"
            UNKNOWN -> "Médium"
        }
}

enum class QualityPreference(val key: String, val slovakLabel: String) {
    BEST("best", "Najlepšia dostupná"),
    P720("720", "Okolo 720p"),
    P480("480", "Okolo 480p"),
    SMALLEST("smallest", "Najmenšia"),
    ASK("ask", "Vždy sa opýtať");

    companion object {
        fun fromKey(key: String): QualityPreference =
            entries.firstOrNull { it.key == key } ?: ASK
    }
}

enum class TextScale(val key: String, val factor: Float, val slovakLabel: String) {
    NORMAL("normal", 1.00f, "Štandardná"),
    LARGE("large", 1.15f, "Veľká"),
    EXTRA_LARGE("extra_large", 1.30f, "Extra veľká");

    companion object {
        fun fromKey(key: String): TextScale =
            entries.firstOrNull { it.key == key } ?: NORMAL
    }
}

enum class StorageLocation(val key: String, val slovakLabel: String) {
    APP_FILES("app", "Úložisko aplikácie (odporúčané)"),
    MEDIA_STORE("mediastore", "Priečinok Stiahnuté cez MediaStore");

    companion object {
        fun fromKey(key: String): StorageLocation =
            entries.firstOrNull { it.key == key } ?: APP_FILES
    }
}

data class QualityOption(
    val id: String,
    val label: String,
    val url: String,
    val bandwidthBps: Long? = null,
    val height: Int? = null,
    val detail: String = "",
    val isHls: Boolean = false
)

/** Výber predvolenej kvality pre HLS varianty aj priamy súbor. */
object QualitySelector {
    fun select(options: List<QualityOption>, preference: QualityPreference): QualityOption? {
        if (options.isEmpty()) return null
        if (options.size == 1) return options.first()
        return when (preference) {
            QualityPreference.ASK -> null
            QualityPreference.BEST -> options.maxByOrNull { it.bandwidthBps ?: 0L }
            QualityPreference.SMALLEST -> options.minByOrNull { it.bandwidthBps ?: 0L }
            QualityPreference.P720 -> closest(options, 720)
            QualityPreference.P480 -> closest(options, 480)
        }
    }

    private fun closest(options: List<QualityOption>, target: Int): QualityOption =
        options.minWith(
            compareBy<QualityOption> { opt ->
                val h = opt.height
                if (h == null) Int.MAX_VALUE else kotlin.math.abs(h - target)
            }.thenByDescending { it.bandwidthBps ?: 0L }
        )
}

data class DownloadItem(
    val id: String,
    val sourceUrl: String,
    val targetUrl: String,
    val title: String,
    val fileName: String,
    val mediaKind: MediaKind,
    val qualityLabel: String,
    val isHls: Boolean = false,
    val totalBytes: Long? = null,
    val downloadedBytes: Long = 0L,
    val segmentsTotal: Int = 0,
    val segmentsDone: Int = 0,
    val state: DownloadState = DownloadState.QUEUED,
    val error: String? = null,
    val storageLocation: StorageLocation = StorageLocation.APP_FILES,
    val outputUri: String? = null,
    val createdAt: Long = 0L,
    val updatedAt: Long = 0L,
    val playbackPositionMs: Long = 0L,
    val durationMs: Long = 0L
)
