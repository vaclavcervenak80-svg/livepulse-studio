package sk.vasek.stahovac

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import sk.vasek.stahovac.domain.UrlError
import sk.vasek.stahovac.domain.UrlPolicy
import sk.vasek.stahovac.domain.UrlValidation

class UrlPolicyTest {

    @Test
    fun priamyOdkazHttpsJePlatny() {
        val result = UrlPolicy.validate("  https://vlastny-server.sk/media/klip.mp4?token=abc  ")
        assertTrue(result is UrlValidation.Valid)
        assertEquals("https://vlastny-server.sk/media/klip.mp4?token=abc", (result as UrlValidation.Valid).url)
    }

    @Test
    fun odkazBezSchemyZiskaHttps() {
        val result = UrlPolicy.validate("vlastny-server.sk/audio.mp3")
        assertTrue(result is UrlValidation.Valid)
        assertEquals("https://vlastny-server.sk/audio.mp3", (result as UrlValidation.Valid).url)
    }

    @Test
    fun httpOdkazJePovolenyPreVlastnyServer() {
        val result = UrlPolicy.validate("http://192.168.1.10:8080/video.m3u8")
        assertTrue(result is UrlValidation.Valid)
    }

    @Test
    fun neplatnyAleboPrazdnyOdkazJeOdmietnuty() {
        assertEquals(UrlError.EMPTY, reject("   "))
        assertEquals(UrlError.INVALID, reject("nieco bez domeny"))
        assertEquals(UrlError.INVALID, reject("https://"))
    }

    @Test
    fun nepodporovaneSchemySuOdmietnute() {
        assertEquals(UrlError.UNSUPPORTED_SCHEME, reject("file:///sdcard/video.mp4"))
        assertEquals(UrlError.UNSUPPORTED_SCHEME, reject("ftp://server.sk/video.mp4"))
        assertEquals(UrlError.UNSUPPORTED_SCHEME, reject("javascript:alert(1)"))
    }

    @Test
    fun prihlasovacieUdajeVUrlSuOdmietnute() {
        assertEquals(UrlError.CREDENTIALS, reject("https://user:pass@vlastny-server.sk/video.mp4"))
    }

    @Test
    fun miestnyASystemovyServerJeOdmietnuty() {
        assertEquals(UrlError.LOCAL_ADDRESS, reject("http://localhost/video.mp4"))
        assertEquals(UrlError.LOCAL_ADDRESS, reject("http://127.0.0.1/video.mp4"))
        assertEquals(UrlError.LOCAL_ADDRESS, reject("http://169.254.169.254/latest/meta-data"))
    }

    @Test
    fun zakazaneDoménySuOdmietnuteVrátaneSubdomén() {
        val blocked = listOf(
            "https://www.youtube.com/watch?v=abcd",
            "https://youtu.be/abcd",
            "https://m.youtube-nocookie.com/embed/abcd",
            "https://vm.tiktok.com/Zabc/",
            "https://www.tiktok.com/@user/video/123",
            "https://facebook.com/watch/?v=1",
            "https://m.facebook.com/story.php",
            "https://fb.com/video/1",
            "https://www.instagram.com/p/abc/",
            "https://instagr.am/p/abc/",
            "HTTPS://YOUTUBE.COM/watch?v=1",
            "https://youtube.com:443/watch?v=1"
        )
        blocked.forEach { url ->
            assertEquals("Mal byť odmietnutý: $url", UrlError.BLOCKED_DOMAIN, reject(url))
        }
        assertTrue(UrlError.BLOCKED_DOMAIN.message.contains("YouTube"))
        assertTrue(UrlError.BLOCKED_DOMAIN.message.contains("TikTok"))
        assertTrue(UrlError.BLOCKED_DOMAIN.message.contains("Facebooku"))
        assertTrue(UrlError.BLOCKED_DOMAIN.message.contains("Instagramu"))
    }

    @Test
    fun povolenaDoménaSKoncovkouPodobnouNaZakazanuPrejde() {
        assertTrue(UrlPolicy.validate("https://youtube-moje-videa.sk/klip.mp4") is UrlValidation.Valid)
        assertTrue(UrlPolicy.validate("https://tiktok-archiv.sk/klip.mp4") is UrlValidation.Valid)
    }

    private fun reject(raw: String): UrlError =
        (UrlPolicy.validate(raw) as? UrlValidation.Rejected)?.error
            ?: error("Odkaz mal byť odmietnutý: $raw")
}
