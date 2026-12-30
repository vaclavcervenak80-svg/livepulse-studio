package sk.vasek.stahovac.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import sk.vasek.stahovac.domain.UrlError
import sk.vasek.stahovac.domain.UrlPolicy
import sk.vasek.stahovac.domain.UrlValidation
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

data class HttpResponse(
    val code: Int,
    val finalUrl: String,
    val contentType: String?,
    val contentLength: Long,
    val contentDisposition: String?,
    val acceptRanges: String?,
    val body: InputStream?
) {
    val isSuccess: Boolean get() = code in 200..299
    val supportsRange: Boolean get() = acceptRanges?.contains("bytes", true) == true
}

/** Priamy HTTP klient s overovaním každej adresy aj po presmerovaní. */
class NetworkClient {

    fun open(
        rawUrl: String,
        method: String = "GET",
        rangeFromBytes: Long? = null,
        connectTimeoutMs: Int = 20_000,
        readTimeoutMs: Int = 30_000,
        onConnection: (HttpURLConnection) -> Unit = {}
    ): HttpResponse {
        var currentUrl = requireValid(rawUrl)
        repeat(MAX_REDIRECTS) {
            val connection = URL(currentUrl).openConnection() as HttpURLConnection
            connection.instanceFollowRedirects = false
            connection.connectTimeout = connectTimeoutMs
            connection.readTimeout = readTimeoutMs
            connection.requestMethod = method
            connection.setRequestProperty("User-Agent", "VaskovStahovac/1.0")
            connection.setRequestProperty("Accept", "*/*")
            onConnection(connection)
            if (rangeFromBytes != null) {
                connection.setRequestProperty("Range", "bytes=$rangeFromBytes-")
            }

            val code = connection.responseCode
            if (code in 300..399) {
                val location = connection.getHeaderField("Location")
                connection.disconnect()
                currentUrl = requireValid(
                    location ?: throw IOException("Server neuviedol cieľ presmerovania.")
                )
                return@repeat // pokračuje ďalšou iteráciou
            }

            val stream = runCatching { connection.inputStream }.getOrNull()
                ?: connection.errorStream
            return HttpResponse(
                code = code,
                finalUrl = currentUrl,
                contentType = connection.contentType,
                contentLength = connection.contentLengthLong,
                contentDisposition = connection.getHeaderField("Content-Disposition"),
                acceptRanges = connection.getHeaderField("Accept-Ranges"),
                body = stream
            )
        }
        throw IOException("Príliš veľa presmerovaní od servera.")
    }

    private fun requireValid(rawUrl: String): String =
        when (val result = UrlPolicy.validate(rawUrl)) {
            is UrlValidation.Valid -> result.url
            is UrlValidation.Rejected -> throw SecurityException(result.error.message)
        }

    companion object {
        private const val MAX_REDIRECTS = 5

        fun isOnline(context: Context): Boolean {
            val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
            val network = manager.activeNetwork ?: return false
            val capabilities = manager.getNetworkCapabilities(network) ?: return false
            return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        }

        fun isWifi(context: Context): Boolean {
            val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
            val network = manager.activeNetwork ?: return false
            val capabilities = manager.getNetworkCapabilities(network) ?: return false
            return capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        }

        fun readUpTo(input: InputStream, limit: Int): ByteArray {
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(8 * 1024)
            var total = 0
            while (total < limit) {
                val read = input.read(buffer, 0, minOf(buffer.size, limit - total))
                if (read == -1) break
                out.write(buffer, 0, read)
                total += read
            }
            return out.toByteArray()
        }

        fun filenameFromHeader(header: String?): String? {
            if (header.isNullOrBlank()) return null
            val utf8 = Regex("""filename\*\s*=\s*UTF-8''([^;]+)""", RegexOption.IGNORE_CASE)
                .find(header)?.groupValues?.get(1)
            if (utf8 != null) {
                return runCatching { java.net.URLDecoder.decode(utf8.trim(), "UTF-8") }.getOrNull()
            }
            return Regex("""filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)""", RegexOption.IGNORE_CASE)
                .find(header)?.let { it.groupValues[1].ifEmpty { it.groupValues[2] } }
                ?.trim()
        }
    }
}
