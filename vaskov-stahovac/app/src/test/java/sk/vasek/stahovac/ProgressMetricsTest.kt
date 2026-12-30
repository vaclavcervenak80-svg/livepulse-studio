package sk.vasek.stahovac

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.domain.ProgressMetrics
import sk.vasek.stahovac.domain.SpeedMeter

/**
 * Testy rýchlosti a odhadu zostávajúceho času – presne tie hodnoty,
 * ktoré aplikácia ukazuje používateľovi podľa priebehu sťahovania.
 */
class ProgressMetricsTest {

    private fun item(
        state: DownloadState = DownloadState.DOWNLOADING,
        downloaded: Long = 0L,
        total: Long? = null,
        isHls: Boolean = false,
        segmentsDone: Int = 0,
        segmentsTotal: Int = 0
    ) = DownloadItem(
        id = "test",
        sourceUrl = "https://vlastny.sk/video.mp4",
        targetUrl = "https://vlastny.sk/video.mp4",
        title = "Video",
        fileName = "video.mp4",
        mediaKind = MediaKind.VIDEO,
        qualityLabel = "Pôvodný priamy súbor",
        isHls = isHls,
        totalBytes = total,
        downloadedBytes = downloaded,
        segmentsDone = segmentsDone,
        segmentsTotal = segmentsTotal,
        state = state
    )

    // --- SpeedMeter -------------------------------------------------------

    @Test
    fun `bez vzoriek nie je zmeraná rychlost`() {
        assertNull(SpeedMeter().speedBytesPerSecond())
    }

    @Test
    fun `prilis kratky interval nevracia rychlost`() {
        val meter = SpeedMeter()
        meter.record(1_000L, atMillis = 0L)
        meter.record(5_000L, atMillis = 300L)
        // Menej ako 600 ms medzi vzorkami – ešte nemeráme.
        assertNull(meter.speedBytesPerSecond())
    }

    @Test
    fun `rychlost z priemeru za okno`() {
        val meter = SpeedMeter()
        meter.record(0L, atMillis = 0L)
        meter.record(50_000L, atMillis = 1_000L)
        // 50 000 B za 1 s
        assertEquals(50_000L, meter.speedBytesPerSecond())
        assertEquals(50_000L, meter.lastBytes())
    }

    @Test
    fun `stojace sťahovanie ma nulovu rychlost`() {
        val meter = SpeedMeter()
        meter.record(10_000L, atMillis = 0L)
        meter.record(10_000L, atMillis = 2_000L)
        assertEquals(0L, meter.speedBytesPerSecond())
    }

    @Test
    fun `vratene hodiny zacnu meranie odznova`() {
        val meter = SpeedMeter()
        meter.record(10_000L, atMillis = 5_000L)
        meter.record(999_000L, atMillis = 1_000L)
        // Po vrátení hodín ostáva len nová vzorka – bez rýchlosti.
        assertNull(meter.speedBytesPerSecond())
    }

    @Test
    fun `reset odstrani vsetky vzorky`() {
        val meter = SpeedMeter()
        meter.record(0L, atMillis = 0L)
        meter.record(10_000L, atMillis = 1_000L)
        meter.reset()
        assertNull(meter.speedBytesPerSecond())
        assertNull(meter.lastBytes())
    }

    @Test
    fun `stare vzorky vypadavaju z okna`() {
        val meter = SpeedMeter(windowMs = 8_000L)
        meter.record(0L, atMillis = 0L)
        meter.record(8_000L, atMillis = 8_000L)
        meter.record(16_000L, atMillis = 16_000L)
        // Vo vzorkách ostáva okno posledných 8 s: 8 000 B / 8 000 ms.
        assertEquals(1_000L, meter.speedBytesPerSecond())
    }

    // --- ProgressMetrics.estimatedTotalBytes ------------------------------

    @Test
    fun `znama celkova velkost ma prednost`() {
        val total = ProgressMetrics.estimatedTotalBytes(item(total = 700L))
        assertEquals(700L, total)
    }

    @Test
    fun `hls bez velkosti odhadne podielom segmentov`() {
        // 3 stiahnuté segmenty po 1 000 B, spolu 10 segmentov → 10 000 B.
        val estimate = ProgressMetrics.estimatedTotalBytes(
            item(
                downloaded = 3_000L,
                isHls = true,
                segmentsDone = 3,
                segmentsTotal = 10
            )
        )
        assertEquals(10_000L, estimate)
    }

    @Test
    fun `bez udajov sa celkova velkost neodhaduje`() {
        assertNull(ProgressMetrics.estimatedTotalBytes(item(total = null)))
        assertNull(
            ProgressMetrics.estimatedTotalBytes(
                item(downloaded = 0L, isHls = true, segmentsDone = 0, segmentsTotal = 10)
            )
        )
    }

    // --- ProgressMetrics.etaMs -------------------------------------------

    @Test
    fun `dokoncene sťahovanie ma nulovy zvysny cas`() {
        val eta = ProgressMetrics.etaMs(
            item(state = DownloadState.COMPLETED, downloaded = 100L, total = 100L),
            speedBytesPerSecond = 10L
        )
        assertEquals(0L, eta)
    }

    @Test
    fun `eta sa vypocita z rychlosti a zvysku`() {
        // Zostáva 50 000 B pri rýchlosti 10 000 B/s → 5 s.
        val eta = ProgressMetrics.etaMs(
            item(downloaded = 50_000L, total = 100_000L),
            speedBytesPerSecond = 10_000L
        )
        assertEquals(5_000L, eta)
    }

    @Test
    fun `bez rychlosti alebo velkosti nie je odhad`() {
        assertNull(
            ProgressMetrics.etaMs(item(downloaded = 10L, total = 100L), speedBytesPerSecond = null)
        )
        assertNull(
            ProgressMetrics.etaMs(item(downloaded = 10L, total = null), speedBytesPerSecond = 5L)
        )
        assertNull(
            ProgressMetrics.etaMs(
                item(downloaded = 10L, total = 100L),
                speedBytesPerSecond = 0L
            )
        )
    }

    @Test
    fun `prekrocena velkost nevraca zaporne casy`() {
        assertNull(
            ProgressMetrics.etaMs(
                item(downloaded = 200L, total = 100L),
                speedBytesPerSecond = 10L
            )
        )
    }
}
