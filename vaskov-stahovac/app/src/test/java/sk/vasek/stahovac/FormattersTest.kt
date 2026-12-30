package sk.vasek.stahovac

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.MediaKind

/** Testy slovenských formátov, ktoré vidí používateľ aj čítačka obrazovky. */
class FormattersTest {

    // --- formatBytes ------------------------------------------------------

    @Test
    fun `velkosti v bajtoch`() {
        assertEquals("0 B", Formatters.formatBytes(0L))
        assertEquals("512 B", Formatters.formatBytes(512L))
    }

    @Test
    fun `velkosti v kilobajtoch a megabajtoch`() {
        assertEquals("1,0 kB", Formatters.formatBytes(1_024L))
        assertEquals("1,5 kB", Formatters.formatBytes(1_536L))
        assertEquals("10 kB", Formatters.formatBytes(10_240L))
        assertEquals("1,0 MB", Formatters.formatBytes(1_048_576L))
    }

    @Test
    fun `neznama velkost`() {
        assertEquals("Neznáma", Formatters.formatBytes(null))
        assertEquals("Neznáma", Formatters.formatBytes(-5L))
    }

    // --- formatDuration ---------------------------------------------------

    @Test
    fun `trvanie v sekundach`() {
        assertEquals("0 s", Formatters.formatDuration(0L))
        assertEquals("12 s", Formatters.formatDuration(12_000L))
    }

    @Test
    fun `trvanie v minutach a hodinach`() {
        assertEquals("1 min 05 s", Formatters.formatDuration(65_000L))
        assertEquals("2 min 30 s", Formatters.formatDuration(150_000L))
        assertEquals("1 h 02 min 03 s", Formatters.formatDuration(3_723_000L))
    }

    @Test
    fun `zaporne trvanie sa nezobrazuje zaporne`() {
        assertEquals("0 s", Formatters.formatDuration(-1_000L))
    }

    // --- formatClock ------------------------------------------------------

    @Test
    fun `hodiny prehravaca`() {
        assertEquals("0:05", Formatters.formatClock(5_000L))
        assertEquals("1:05", Formatters.formatClock(65_000L))
        assertEquals("1:02:03", Formatters.formatClock(3_723_000L))
    }

    // --- sanitizeFileName -------------------------------------------------

    @Test
    fun `meno suboru bez cesty a dotazniku`() {
        assertEquals("video.mp4", Formatters.sanitizeFileName("/data/video.mp4"))
        assertEquals("video.mp4", Formatters.sanitizeFileName("video.mp4?token=abc"))
        assertEquals("video.mp4", Formatters.sanitizeFileName("C:\\temp\\video.mp4"))
    }

    @Test
    fun `neplatne znaky sa nahradia`() {
        assertEquals("a_b__c", Formatters.sanitizeFileName("a<b>:c"))
    }

    @Test
    fun `prazdne meno dostane nahradny nazov`() {
        assertEquals("stiahnute_medium", Formatters.sanitizeFileName("///"))
        assertEquals("vlastny", Formatters.sanitizeFileName("..", fallback = "vlastny"))
    }

    @Test
    fun `dlhe meno sa skraati`() {
        val long = "x".repeat(300)
        assertEquals(110, Formatters.sanitizeFileName(long).length)
    }

    @Test
    fun `meno z adresy neobsahuje parametre`() {
        assertEquals("film.mp4", Formatters.titleFromUrl("https://vlastny.sk/film.mp4?x=1"))
    }

    // --- mediaKindFrom ----------------------------------------------------

    @Test
    fun `druh mediuma podla pripony`() {
        assertEquals(MediaKind.VIDEO, Formatters.mediaKindFrom("film.mp4"))
        assertEquals(MediaKind.AUDIO, Formatters.mediaKindFrom("pesnicka.mp3"))
        assertEquals(MediaKind.VIDEO, Formatters.mediaKindFrom("playlist.m3u8"))
        assertEquals(MediaKind.UNKNOWN, Formatters.mediaKindFrom("dokument.pdf"))
    }

    @Test
    fun `druh mediuma podla content-type`() {
        assertEquals(MediaKind.AUDIO, Formatters.mediaKindFrom("bezponuky", "audio/mpeg"))
        assertEquals(MediaKind.VIDEO, Formatters.mediaKindFrom("bezponuky", "video/mp4; codecs=avc1"))
        assertEquals(MediaKind.UNKNOWN, Formatters.mediaKindFrom("bezponuky", "text/plain"))
    }

    @Test
    fun `formatBytes je vzdy citatelny`() {
        val values = listOf(0L, 1L, 999L, 1_000L, 12_345_678L, Long.MAX_VALUE)
        values.forEach { value ->
            val text = Formatters.formatBytes(value)
            assertTrue("Hodnota $value nemá byť prázdna", text.isNotBlank())
            assertTrue("Hodnota $value má obsahovať jednotku", text.contains(" "))
        }
    }
}
