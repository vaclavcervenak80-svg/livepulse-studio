package sk.vasek.stahovac.domain

import java.net.URI

data class HlsVariant(
    val url: String,
    val bandwidthBps: Long?,
    val width: Int?,
    val height: Int?,
    val codecs: String?,
    val label: String,
    val detail: String = ""
)

data class HlsMediaPlaylist(
    val segments: List<String>,
    val initMapUrl: String?,
    val isByteRangePlaylist: Boolean,
    val estimatedDurationSec: Double
)

sealed class HlsParseResult {
    data class Master(val variants: List<HlsVariant>) : HlsParseResult()
    data class Media(val playlist: HlsMediaPlaylist) : HlsParseResult()
    data class Rejected(val message: String) : HlsParseResult()
}

/** Parser nešifrovaných HLS zoznamov bez akéhokoľvek obchádzania DRM alebo ochrán. */
object HlsParser {

    const val MAX_MANIFEST_BYTES = 8L * 1024 * 1024
    const val MAX_SEGMENTS = 20_000
    const val MAX_VARIANTS = 200

    val DRM_MESSAGE =
        "Stream používa šifrovanie alebo DRM, ktoré aplikácia nepodporuje. " +
            "Sťahovať možno iba nešifrované streamy, na ktoré máte oprávnenie."
    val INVALID_MESSAGE = "Súbor nie je platný nešifrovaný HLS zoznam."
    val TOO_LARGE_MESSAGE = "HLS zoznam je príliš veľký alebo obsahuje príliš veľa častí."

    private val DRM_DATA_IDS = listOf(
        "com.apple.streamingkeydelivery",
        "widevine",
        "playready",
        "fairplay"
    )

    fun parse(manifestUrl: String, content: String): HlsParseResult {
        if (content.length * 2L > MAX_MANIFEST_BYTES) {
            return HlsParseResult.Rejected(TOO_LARGE_MESSAGE)
        }

        val lines = content.lineSequence()
            .map { it.trim().removePrefix("\uFEFF") }
            .filter { it.isNotEmpty() }
            .toList()

        if (lines.firstOrNull() != "#EXTM3U") {
            return HlsParseResult.Rejected(INVALID_MESSAGE)
        }

        val drmError = findProtection(lines)
        if (drmError != null) return HlsParseResult.Rejected(drmError)

        val variants = mutableListOf<HlsVariant>()
        val segments = mutableListOf<String>()
        var initMapUrl: String? = null
        var pendingVariantAttributes: String? = null
        var pendingSegmentDuration = 0.0
        var totalDuration = 0.0

        for (line in lines) {
            when {
                line.startsWith("#EXT-X-STREAM-INF:") -> {
                    if (variants.size >= MAX_VARIANTS) {
                        return HlsParseResult.Rejected(TOO_LARGE_MESSAGE)
                    }
                    pendingVariantAttributes = line.substringAfter(":")
                }

                line.startsWith("#EXT-X-MAP:") -> {
                    val uri = extractAttribute(line.substringAfter(":"), "URI")
                        ?: return HlsParseResult.Rejected(INVALID_MESSAGE)
                    initMapUrl = resolve(manifestUrl, uri)
                }

                line.startsWith("#EXTINF:") -> {
                    val duration = line.substringAfter(":").substringBefore(",").toDoubleOrNull()
                    pendingSegmentDuration = duration ?: 0.0
                    totalDuration += pendingSegmentDuration
                }

                line.startsWith("#") -> Unit

                else -> {
                    val resolved = resolve(manifestUrl, line)
                        ?: return HlsParseResult.Rejected(INVALID_MESSAGE)

                    val attributes = pendingVariantAttributes
                    if (attributes != null) {
                        pendingVariantAttributes = null
                        variants.add(buildVariant(resolved, attributes))
                    } else {
                        if (segments.size >= MAX_SEGMENTS) {
                            return HlsParseResult.Rejected(TOO_LARGE_MESSAGE)
                        }
                        segments.add(resolved)
                    }
                    pendingSegmentDuration = 0.0
                }
            }
        }

        if (variants.isNotEmpty()) {
            return HlsParseResult.Master(
                variants
                    .distinctBy { it.url }
                    .sortedWith(compareByDescending<HlsVariant> { it.bandwidthBps ?: 0L }.thenBy { it.label })
            )
        }

        if (segments.isEmpty()) return HlsParseResult.Rejected(INVALID_MESSAGE)

        return HlsParseResult.Media(
            HlsMediaPlaylist(
                segments = segments,
                initMapUrl = initMapUrl,
                isByteRangePlaylist = lines.any { it.startsWith("#EXT-X-BYTERANGE:") },
                estimatedDurationSec = totalDuration
            )
        )
    }

    /** Vyberie variant podľa predvolenej kvality. */
    fun selectVariant(variants: List<HlsVariant>, preference: QualityPreference): HlsVariant? {
        if (variants.isEmpty()) return null
        return when (preference) {
            QualityPreference.BEST -> variants.maxByOrNull { it.bandwidthBps ?: 0L }
            QualityPreference.SMALLEST -> variants.minByOrNull { it.bandwidthBps ?: 0L }
            QualityPreference.P720 -> closestHeight(variants, 720)
            QualityPreference.P480 -> closestHeight(variants, 480)
            QualityPreference.ASK -> null
        }
    }

    private fun closestHeight(variants: List<HlsVariant>, target: Int): HlsVariant {
        return variants.minWith(
            compareBy<HlsVariant> { variant ->
                val height = variant.height
                if (height == null) Int.MAX_VALUE else kotlin.math.abs(height - target)
            }.thenByDescending { it.bandwidthBps ?: 0L }
        )
    }

    private fun findProtection(lines: List<String>): String? {
        for (line in lines) {
            when {
                line.startsWith("#EXT-X-SESSION-KEY:") || line.startsWith("#EXT-X-DRM") ->
                    return DRM_MESSAGE

                line.startsWith("#EXT-X-KEY:") -> {
                    val method = extractAttribute(line.substringAfter(":"), "METHOD")
                    if (!method.equals("NONE", ignoreCase = true)) return DRM_MESSAGE
                }
            }
            if (line.startsWith("#EXT-X-SESSION-DATA:")) {
                val data = line.lowercase()
                if (DRM_DATA_IDS.any { data.contains(it) }) return DRM_MESSAGE
            }
        }
        return null
    }

    private fun buildVariant(url: String, attributes: String): HlsVariant {
        val bandwidth = extractAttribute(attributes, "BANDWIDTH")?.toLongOrNull()
        val resolution = extractAttribute(attributes, "RESOLUTION")
        val width = resolution?.substringBefore('x')?.toIntOrNull()
        val height = resolution?.substringAfter('x')?.toIntOrNull()
        val codecs = extractAttribute(attributes, "CODECS")

        val quality = when {
            height != null -> "${height}p"
            bandwidth != null -> "%.1f Mb/s".format(bandwidth / 1_000_000.0)
            else -> "Štandard"
        }
        val bitrate = bandwidth?.let { "%.1f Mb/s".format(it / 1_000_000.0) }
        val detail = listOfNotNull(bitrate, resolution, codecs).joinToString(" · ")

        return HlsVariant(
            url = url,
            bandwidthBps = bandwidth,
            width = width,
            height = height,
            codecs = codecs,
            label = quality,
            detail = detail
        )
    }

    private fun extractAttribute(attributes: String, key: String): String? {
        val pattern = Regex("""(?:^|,)\s*$key\s*=\s*("[^"]*"|[^,]*)""", RegexOption.IGNORE_CASE)
        val value = pattern.find(attributes)?.groupValues?.get(1) ?: return null
        return value.trim().trim('"').ifEmpty { null }
    }

    private fun resolve(baseUrl: String, reference: String): String? {
        val safeReference = reference.trim().replace(" ", "%20")
        return runCatching {
            val base = URI.create(baseUrl)
            val resolved = base.resolve(URI.create(safeReference))
            if (resolved.scheme == "http" || resolved.scheme == "https") resolved.toString() else null
        }.getOrNull()
    }
}
