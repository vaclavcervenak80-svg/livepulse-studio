package sk.vasek.stahovac.data

import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.HlsParseResult
import sk.vasek.stahovac.domain.HlsParser
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.domain.QualityOption
import sk.vasek.stahovac.domain.UrlError
import sk.vasek.stahovac.domain.UrlPolicy
import sk.vasek.stahovac.domain.UrlValidation
import java.io.IOException

data class LinkInspection(
    val title: String,
    val kind: MediaKind,
    val sizeBytes: Long?,
    val contentType: String?,
    val isHls: Boolean,
    val options: List<QualityOption>,
    val masterUrl: String? = null
)

/** Overí odkaz a pripraví zoznam kvalít bez sťahovania samotného média. */
class LinkInspector(private val network: NetworkClient = NetworkClient()) {

    fun inspect(rawUrl: String): LinkInspection {
        val url = when (val result = UrlPolicy.validate(rawUrl)) {
            is UrlValidation.Valid -> result.url
            is UrlValidation.Rejected -> throw SecurityException(result.error.message)
        }

        val looksLikeHls = url.substringBefore('?').endsWith(".m3u8", ignoreCase = true)

        val head = if (!looksLikeHls) network.open(url, method = "HEAD") else null
        val contentType = head?.contentType
        val isHlsManifest = looksLikeHls || contentType?.let {
            it.contains("mpegurl", true) || it.contains("x-mpegurl", true)
        } == true

        if (isHlsManifest) {
            return inspectHls(head?.finalUrl ?: url)
        }

        // Niektoré servery HEAD nepodporujú; skúsime krátky GET s rozsahom.
        val effective = if (head == null || head.code !in 200..299) {
            network.open(url, method = "GET", rangeFromBytes = 0L)
        } else {
            head
        }
        effective.body?.close()
        if (effective.code !in 200..299) {
            throw IOException(DownloadStateMachine.httpErrorMessage(effective.code))
        }

        val fileName = NetworkClient.filenameFromHeader(effective.contentDisposition)
            ?: Formatters.titleFromUrl(effective.finalUrl)
        val size = effective.contentLength.takeIf { it > 0 }
        val kind = Formatters.mediaKindFrom(fileName, contentType)

        val option = QualityOption(
            id = "original",
            label = "Pôvodný priamy súbor",
            url = effective.finalUrl,
            detail = listOfNotNull(
                kind.slovakLabel,
                contentType,
                Formatters.formatBytes(size).takeIf { size != null }
            ).joinToString(" · "),
            isHls = false
        )

        return LinkInspection(
            title = Formatters.sanitizeFileName(fileName.substringBeforeLast('.')),
            kind = kind,
            sizeBytes = size,
            contentType = contentType,
            isHls = false,
            options = listOf(option)
        )
    }

    private fun inspectHls(url: String): LinkInspection {
        val response = network.open(url)
        val text = response.body?.use { NetworkClient.readUpTo(it, MAX_BYTES).toString(Charsets.UTF_8) }
            ?: throw IOException(DownloadStateMachine.IO_MESSAGE)
        if (response.code !in 200..299) {
            throw IOException(DownloadStateMachine.httpErrorMessage(response.code))
        }

        when (val parsed = HlsParser.parse(response.finalUrl, text)) {
            is HlsParseResult.Rejected -> throw SecurityException(parsed.message)
            is HlsParseResult.Master -> {
                val options = parsed.variants.map { variant ->
                    requireAllowed(variant.url)
                    QualityOption(
                        id = variant.url,
                        label = variant.label,
                        url = variant.url,
                        bandwidthBps = variant.bandwidthBps,
                        height = variant.height,
                        detail = variant.detail,
                        isHls = true
                    )
                }
                return LinkInspection(
                    title = Formatters.titleFromUrl(response.finalUrl),
                    kind = MediaKind.VIDEO,
                    sizeBytes = null,
                    contentType = "application/vnd.apple.mpegurl",
                    isHls = true,
                    options = options,
                    masterUrl = response.finalUrl
                )
            }
            is HlsParseResult.Media -> {
                parsed.playlist.segments.forEach { requireAllowed(it) }
                return LinkInspection(
                    title = Formatters.titleFromUrl(response.finalUrl),
                    kind = MediaKind.VIDEO,
                    sizeBytes = null,
                    contentType = "application/vnd.apple.mpegurl",
                    isHls = true,
                    options = listOf(
                        QualityOption(
                            id = "media",
                            label = "Nešifrovaný HLS stream",
                            url = response.finalUrl,
                            detail = "${parsed.playlist.segments.size} častí",
                            isHls = true
                        )
                    ),
                    masterUrl = null
                )
            }
        }
    }

    private fun requireAllowed(url: String) {
        if (UrlPolicy.validate(url) is UrlValidation.Rejected) {
            throw SecurityException(UrlError.BLOCKED_DOMAIN.message)
        }
    }

    companion object {
        private const val MAX_BYTES = HlsParser.MAX_MANIFEST_BYTES.toInt()
    }
}
