package sk.vasek.stahovac

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.stahovac.domain.HlsParseResult
import sk.vasek.stahovac.domain.HlsParser
import sk.vasek.stahovac.domain.QualityOption
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.QualitySelector

class HlsParserTest {

    private val masterUrl = "https://media.vlastny.sk/stream/master.m3u8"

    @Test
    fun masterPlaylistRozparsujeAVariantyZoradiPodlaBitrate() {
        val manifest = """
            #EXTM3U
            #EXT-X-VERSION:3
            #EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.42c01e,mp4a.40.2"
            low/index.m3u8
            #EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"
            high/index.m3u8
            #EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=854x480
            mid/index.m3u8
        """.trimIndent()

        val result = HlsParser.parse(masterUrl, manifest)
        assertTrue(result is HlsParseResult.Master)
        val variants = (result as HlsParseResult.Master).variants
        assertEquals(3, variants.size)
        assertEquals("https://media.vlastny.sk/stream/high/index.m3u8", variants[0].url)
        assertEquals(720, variants[0].height)
        assertEquals("720p", variants[0].label)
        assertEquals(2_500_000L, variants[0].bandwidthBps)
        assertTrue(variants[0].detail.contains("2.5 Mb/s"))
        assertEquals("https://media.vlastny.sk/stream/mid/index.m3u8", variants[1].url)
        assertEquals("https://media.vlastny.sk/stream/low/index.m3u8", variants[2].url)
    }

    @Test
    fun mediaPlaylistRozparsujeCastiAIniciacnySegment() {
        val manifest = """
            #EXTM3U
            #EXT-X-TARGETDURATION:6
            #EXT-X-MAP:URI="init.mp4"
            #EXTINF:6.0,
            seg0.m4s
            #EXTINF:5.5,
            https://cdn.vlastny.sk/seg1.m4s
            #EXT-X-ENDLIST
        """.trimIndent()

        val result = HlsParser.parse(masterUrl, manifest)
        assertTrue(result is HlsParseResult.Media)
        val playlist = (result as HlsParseResult.Media).playlist
        assertEquals("https://media.vlastny.sk/stream/init.mp4", playlist.initMapUrl)
        assertEquals(
            listOf(
                "https://media.vlastny.sk/stream/seg0.m4s",
                "https://cdn.vlastny.sk/seg1.m4s"
            ),
            playlist.segments
        )
        assertEquals(11.5, playlist.estimatedDurationSec, 0.01)
    }

    @Test
    fun extensionKeyMethodNoneJePovolena() {
        val manifest = """
            #EXTM3U
            #EXT-X-KEY:METHOD=NONE
            #EXTINF:4.0,
            cast0.ts
        """.trimIndent()
        assertTrue(HlsParser.parse(masterUrl, manifest) is HlsParseResult.Media)
    }

    @Test
    fun sifrovaneHlsVariantySuOdmietnuteSlovenskouHlaskou() {
        val encrypted = listOf(
            "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXTINF:4,\nc0.ts",
            "#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI=\"skd://key\"\n#EXTINF:4,\nc0.ts",
            "#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES-CTR,KEYFORMAT=\"com.apple.streamingkeydelivery\"\n#EXTINF:4,\nc0.ts",
            "#EXTM3U\n#EXT-X-SESSION-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nv.m3u8",
            "#EXTM3U\n#EXT-X-DRM:WIDEVINE\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nv.m3u8",
            "#EXTM3U\n#EXT-X-SESSION-DATA:DATA-ID=\"com.apple.streamingkeydelivery\",VALUE=\"skd://x\"\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nv.m3u8",
            "#EXTM3U\n#EXT-X-SESSION-DATA:DATA-ID=\"com.widevine.alpha\"\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nv.m3u8"
        )
        encrypted.forEach { manifest ->
            val result = HlsParser.parse(masterUrl, manifest)
            assertTrue("Mal by byť odmietnutý DRM/šifrovaný manifest", result is HlsParseResult.Rejected)
            assertEquals(HlsParser.DRM_MESSAGE, (result as HlsParseResult.Rejected).message)
        }
        assertTrue(HlsParser.DRM_MESSAGE.contains("DRM"))
        assertTrue(HlsParser.DRM_MESSAGE.contains("nešifrované"))
    }

    @Test
    fun neplatnyManifestJeOdmietnuty() {
        val result = HlsParser.parse(masterUrl, "Toto nie je HLS zoznam")
        assertEquals(HlsParser.INVALID_MESSAGE, (result as HlsParseResult.Rejected).message)
    }

    @Test
    fun vyberVariantuPodlaPredvolenejKvality() {
        val variants = (HlsParser.parse(masterUrl, """
            #EXTM3U
            #EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=426x240
            a.m3u8
            #EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=854x480
            b.m3u8
            #EXT-X-STREAM-INF:BANDWIDTH=2600000,RESOLUTION=1280x720
            c.m3u8
        """.trimIndent()) as HlsParseResult.Master).variants

        val base = "https://media.vlastny.sk/stream/"
        assertEquals("${base}c.m3u8", HlsParser.selectVariant(variants, QualityPreference.BEST)?.url)
        assertEquals("${base}a.m3u8", HlsParser.selectVariant(variants, QualityPreference.SMALLEST)?.url)
        assertEquals("${base}c.m3u8", HlsParser.selectVariant(variants, QualityPreference.P720)?.url)
        assertEquals("${base}b.m3u8", HlsParser.selectVariant(variants, QualityPreference.P480)?.url)
        assertNull(HlsParser.selectVariant(variants, QualityPreference.ASK))
    }

    @Test
    fun qualitySelectorFungujePreHlsAjPriamySubor() {
        val options = listOf(
            QualityOption("a", "240p", "https://x/a.m3u8", 400_000L, 240, isHls = true),
            QualityOption("b", "720p", "https://x/b.m3u8", 2_600_000L, 720, isHls = true)
        )
        assertEquals("b", QualitySelector.select(options, QualityPreference.BEST)?.id)
        assertEquals("a", QualitySelector.select(options, QualityPreference.SMALLEST)?.id)
        assertNull(QualitySelector.select(options, QualityPreference.ASK))

        val direct = listOf(QualityOption("original", "Pôvodný priamy súbor", "https://x/f.mp4"))
        assertEquals("original", QualitySelector.select(direct, QualityPreference.ASK)?.id)
    }
}
