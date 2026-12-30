package sk.vasek.stahovac.domain

/**
 * Meranie rýchlosti sťahovania z časových vzoriek.
 *
 * Čistý Kotlin bez závislosti na Androide, takže sa dá jednoducho testovať.
 * Počíta priemernú rýchlosť z okna posledných vzoriek; keď prestanú pribúdať
 * bajty, rýchlosť klesne na nulu a odhad času zmizne (neukazujeme klamlivé hodnoty).
 */
class SpeedMeter(
    private val windowMs: Long = DEFAULT_WINDOW_MS,
    private val minSpanMs: Long = DEFAULT_MIN_SPAN_MS,
    private val maxSamples: Int = DEFAULT_MAX_SAMPLES
) {
    private val samples = ArrayDeque<ProgressSample>()

    /** Zaznamená stav [bytes] v čase [atMillis]. */
    fun record(bytes: Long, atMillis: Long) {
        val safeBytes = bytes.coerceAtLeast(0L)
        val last = samples.lastOrNull()
        if (last != null && atMillis < last.atMillis) {
            // Hodiny sa vrátili späť (alebo prerušenie) – začíname odznova.
            samples.clear()
        }
        samples.addLast(ProgressSample(atMillis, safeBytes))
        while (samples.size > maxSamples) samples.removeFirst()

        val cutoff = atMillis - windowMs
        while (samples.size > 2 && samples.first().atMillis < cutoff) samples.removeFirst()
    }

    /**
     * Rýchlosť v bajtoch za sekundu, alebo `null`, ak ešte nie je dostatok údajov
     * (menej ako [minSpanMs] medzi prvou a poslednou vzorkou).
     */
    fun speedBytesPerSecond(): Long? {
        if (samples.size < 2) return null
        val first = samples.first()
        val last = samples.last()
        val spanMs = last.atMillis - first.atMillis
        if (spanMs < minSpanMs) return null
        val deltaBytes = last.bytes - first.bytes
        if (deltaBytes <= 0L) return 0L
        return (deltaBytes * 1000L) / spanMs
    }

    /** Posledná nameraná veľkosť, alebo `null`, ak ešte nebola žiadna vzorka. */
    fun lastBytes(): Long? = samples.lastOrNull()?.bytes

    fun reset() = samples.clear()

    companion object {
        const val DEFAULT_WINDOW_MS = 8_000L
        const val DEFAULT_MIN_SPAN_MS = 600L
        const val DEFAULT_MAX_SAMPLES = 12
    }
}

data class ProgressSample(val atMillis: Long, val bytes: Long)

/** Odhad celkovej veľkosti a zostávajúceho času pre priame súbory aj HLS. */
object ProgressMetrics {

    /**
     * Celková veľkosť v bajtoch, ktorú vieme odhadnúť.
     * Pri HLS bez udanej veľkosti vychádzame z priemeru na stiahnutú časť.
     */
    fun estimatedTotalBytes(item: DownloadItem): Long? {
        item.totalBytes?.let { total -> if (total > 0L) return total }
        if (item.isHls && item.segmentsTotal > 0 && item.segmentsDone > 0 && item.downloadedBytes > 0L) {
            val average = item.downloadedBytes / item.segmentsDone
            if (average > 0L) return average * item.segmentsTotal
        }
        return null
    }

    /**
     * Odhad zostávajúceho času v milisekundách.
     * `null`, keď nie je dostatok údajov alebo keď sťahovanie nepostupuje –
     * v takom prípade sa v rozhraní ukáže „zostávajúci čas sa zisťuje“.
     */
    fun etaMs(item: DownloadItem, speedBytesPerSecond: Long?): Long? {
        val speed = speedBytesPerSecond ?: return null
        if (speed <= 0L) return null
        if (item.state == DownloadState.COMPLETED) return 0L
        val total = estimatedTotalBytes(item) ?: return null
        val remaining = total - item.downloadedBytes
        if (remaining <= 0L) return null
        return (remaining * 1000L) / speed
    }
}
