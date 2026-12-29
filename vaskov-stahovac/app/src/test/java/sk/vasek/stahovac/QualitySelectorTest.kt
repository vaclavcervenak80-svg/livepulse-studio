package sk.vasek.stahovac

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import sk.vasek.stahovac.domain.QualityOption
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.QualitySelector

/** Testy výberu kvality podľa používateľského nastavenia. */
class QualitySelectorTest {

    private fun option(
        id: String,
        height: Int? = null,
        bandwidth: Long? = null
    ) = QualityOption(
        id = id,
        label = id,
        url = "https://vlastny.sk/$id.m3u8",
        bandwidthBps = bandwidth,
        height = height,
        isHls = true
    )

    private val low = option("360p", height = 360, bandwidth = 400_000L)
    private val mid = option("720p", height = 720, bandwidth = 1_200_000L)
    private val high = option("1080p", height = 1080, bandwidth = 3_000_000L)
    private val variants = listOf(low, mid, high)

    @Test
    fun `bez moznosti nie je vyber`() {
        assertNull(QualitySelector.select(emptyList(), QualityPreference.BEST))
    }

    @Test
    fun `jedina moznost sa vyberie vzdy`() {
        val only = listOf(mid)
        assertEquals(
            mid,
            QualitySelector.select(only, QualityPreference.SMALLEST)
        )
        assertEquals(mid, QualitySelector.select(only, QualityPreference.ASK))
    }

    @Test
    fun `otazka pri viacerych moznostiach vrati null`() {
        assertNull(QualitySelector.select(variants, QualityPreference.ASK))
    }

    @Test
    fun `najvyssia a najnizsia kvalita`() {
        assertEquals(high, QualitySelector.select(variants, QualityPreference.BEST))
        assertEquals(low, QualitySelector.select(variants, QualityPreference.SMALLEST))
    }

    @Test
    fun `vyber podla cielovej vysky`() {
        assertEquals(mid, QualitySelector.select(variants, QualityPreference.P720))
        assertEquals(low, QualitySelector.select(variants, QualityPreference.P480))
    }

    @Test
    fun `chybajuce rozmery neblokuju vyber`() {
        val noHeights = listOf(
            option("a", bandwidth = 500_000L),
            option("b", bandwidth = 900_000L)
        )
        // Bez výšok sa rozhoduje podľa prenosovej schopnosti.
        assertEquals(
            "b",
            QualitySelector.select(noHeights, QualityPreference.P720)?.id
        )
    }

    @Test
    fun `rovnaka vyska sa rozhoduje podla rychlosti`() {
        val tie = listOf(
            option("lacny", height = 720, bandwidth = 500_000L),
            option("bohatsi", height = 720, bandwidth = 900_000L)
        )
        assertEquals(
            "bohatsi",
            QualitySelector.select(tie, QualityPreference.P720)?.id
        )
    }
}
