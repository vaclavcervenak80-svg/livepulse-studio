package sk.vasek.stahovac

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.stahovac.domain.DownloadAction
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind
import java.io.IOException
import java.net.SocketTimeoutException

class DownloadStateMachineTest {

    private fun item(
        state: DownloadState = DownloadState.QUEUED,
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

    @Test
    fun povolenePrechodyStavov() {
        assertEquals(DownloadState.DOWNLOADING, DownloadStateMachine.transition(DownloadState.QUEUED, DownloadAction.START))
        assertEquals(DownloadState.PAUSED, DownloadStateMachine.transition(DownloadState.DOWNLOADING, DownloadAction.PAUSE))
        assertEquals(DownloadState.PAUSED, DownloadStateMachine.transition(DownloadState.QUEUED, DownloadAction.PAUSE))
        assertEquals(DownloadState.QUEUED, DownloadStateMachine.transition(DownloadState.PAUSED, DownloadAction.RESUME))
        assertEquals(DownloadState.CANCELLED, DownloadStateMachine.transition(DownloadState.DOWNLOADING, DownloadAction.CANCEL))
        assertEquals(DownloadState.CANCELLED, DownloadStateMachine.transition(DownloadState.PAUSED, DownloadAction.CANCEL))
        assertEquals(DownloadState.QUEUED, DownloadStateMachine.transition(DownloadState.FAILED, DownloadAction.RETRY))
        assertEquals(DownloadState.QUEUED, DownloadStateMachine.transition(DownloadState.CANCELLED, DownloadAction.RETRY))
    }

    @Test
    fun neplatnePrechodySuOdmietnute() {
        assertNull(DownloadStateMachine.transition(DownloadState.COMPLETED, DownloadAction.RETRY))
        assertNull(DownloadStateMachine.transition(DownloadState.COMPLETED, DownloadAction.CANCEL))
        assertNull(DownloadStateMachine.transition(DownloadState.DOWNLOADING, DownloadAction.RESUME))
        assertNull(DownloadStateMachine.transition(DownloadState.FAILED, DownloadAction.PAUSE))
        assertFalse(DownloadStateMachine.canPerform(DownloadState.PAUSED, DownloadAction.PAUSE))
        assertTrue(DownloadStateMachine.canPerform(DownloadState.FAILED, DownloadAction.RETRY))
    }

    @Test
    fun percentaPriamehoSuboruSucPriNeznamejVelkosti() {
        assertEquals(0, DownloadStateMachine.progressPercent(item(downloaded = 0L, total = 1000L)))
        assertEquals(42, DownloadStateMachine.progressPercent(item(downloaded = 420L, total = 1000L)))
        assertEquals(99, DownloadStateMachine.progressPercent(item(downloaded = 1200L, total = 1000L)))
        assertEquals(100, DownloadStateMachine.progressPercent(item(state = DownloadState.COMPLETED)))
        assertNull(DownloadStateMachine.progressPercent(item(downloaded = 100L, total = null)))
    }

    @Test
    fun percentaHlsPodlaDokoncenychCasti() {
        val running = item(isHls = true, segmentsDone = 3, segmentsTotal = 12)
        assertEquals(25, DownloadStateMachine.progressPercent(running))
        assertNull(DownloadStateMachine.progressPercent(item(isHls = true, segmentsDone = 1, segmentsTotal = 0)))
    }

    @Test
    fun obnovaPoRestartePozastaviRozpracovaneStiahnutia() {
        val items = listOf(
            item(state = DownloadState.QUEUED).copy(id = "q"),
            item(state = DownloadState.DOWNLOADING).copy(id = "d"),
            item(state = DownloadState.PAUSED).copy(id = "p"),
            item(state = DownloadState.COMPLETED).copy(id = "c"),
            item(state = DownloadState.FAILED).copy(id = "f")
        )
        val restored = DownloadStateMachine.restoreAfterRestart(items)
        assertEquals(DownloadState.PAUSED, restored.first { it.id == "q" }.state)
        assertEquals(DownloadState.PAUSED, restored.first { it.id == "d" }.state)
        assertEquals(DownloadStateMachine.INTERRUPTED_MESSAGE, restored.first { it.id == "d" }.error)
        assertEquals(DownloadState.PAUSED, restored.first { it.id == "p" }.state)
        assertNull(restored.first { it.id == "p" }.error)
        assertEquals(DownloadState.COMPLETED, restored.first { it.id == "c" }.state)
        assertEquals(DownloadState.FAILED, restored.first { it.id == "f" }.state)
        assertTrue(DownloadStateMachine.INTERRUPTED_MESSAGE.contains("Pokračovať"))
    }

    @Test
    fun slovenskeChyboveHlasky() {
        assertTrue(DownloadStateMachine.errorMessage(SocketTimeoutException()).contains("Vypršal čas"))
        assertTrue(DownloadStateMachine.errorMessage(IOException()).contains("Sťahovanie"))
        assertTrue(DownloadStateMachine.httpErrorMessage(403).contains("403"))
        assertTrue(DownloadStateMachine.WIFI_ONLY_MESSAGE.contains("Wi-Fi"))
        assertTrue(DownloadStateMachine.NO_NETWORK_MESSAGE.contains("internet"))
    }

    @Test
    fun formatovanieVelkostiACasuASanitizaciaNazvu() {
        assertEquals("1,5 kB", Formatters.formatBytes(1536L))
        assertEquals("2,0 MB", Formatters.formatBytes(2 * 1024 * 1024L))
        assertEquals("Neznáma", Formatters.formatBytes(null))
        assertEquals("1 min 05 s", Formatters.formatDuration(65_000L))
        assertEquals("1:05", Formatters.formatClock(65_000L))
        assertEquals("moje_video.mp4", Formatters.sanitizeFileName("../../moje:video.mp4?x=1"))
        assertEquals(MediaKind.AUDIO, Formatters.mediaKindFrom("pesnicka.mp3"))
        assertEquals(MediaKind.VIDEO, Formatters.mediaKindFrom("klip.ts", "video/mp2t"))
        assertEquals(MediaKind.UNKNOWN, Formatters.mediaKindFrom("subor.bin"))
    }
}
