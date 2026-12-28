package sk.livepulse.studio

import org.junit.Assert.*
import org.junit.Test

/**
 * Unit tests for bounded JSON persistence and legacy data migration.
 */
class StudioDataCodecTest {
    /** Decoding malformed JSON must return empty data and flag corruption. */
    @Test fun decodesCorruptedJsonSafelyAsEmptyData() {
        val result = StudioDataCodec.decodeResult("{not-json")
        assertTrue(result.corrupted)
        assertTrue(result.data.events.isEmpty())
        assertTrue(result.data.history.isEmpty())
        assertTrue(result.data.liveUsername.isBlank())
        assertFalse(result.data.liveEnabled)
    }

    /** Legacy connector and simulator payloads are ignored while aliases still map. */
    @Test fun ignoresLegacyConnectorAndSimulatorDataAndMapsLegacyGiftSounds() {
        val legacy = """
            {
              "schema": 1,
              "connectorUrl": "https://old-connector.example/ws",
              "live": {"username": "@Jana_SK", "enabled": true},
              "events": [{"id": 1, "type": "COMMENT", "user": "@test", "text": "SIM", "source": "SIMULATOR"}],
              "history": ["simulated history"],
              "giftSounds": [
                {"giftId": "rose", "giftName": "Rose", "enabled": true, "soundId": "ROSE"},
                {"giftId": "lion", "giftName": "Lion", "enabled": true, "soundId": "FANFARE"},
                {"giftId": "bad", "giftName": "Bad", "enabled": true, "soundId": "UNKNOWN"}
              ],
              "rules": [{"id": 2, "name": "Pozdrav", "type": "COMMENT", "condition": "ANY", "value": "", "action": "NOTICE", "enabled": true}]
            }
        """.trimIndent()
        val result = StudioDataCodec.decodeResult(legacy)
        assertFalse(result.corrupted)
        assertEquals("jana_sk", result.data.liveUsername)
        assertTrue(result.data.liveEnabled)
        assertTrue(result.data.events.isEmpty())
        assertTrue(result.data.history.isEmpty())
        assertEquals(2, result.data.giftSounds.size)
        assertEquals(GiftSoundId.RUZICKA, result.data.giftSounds[0].soundId)
        assertEquals(GiftSoundId.LEV2, result.data.giftSounds[1].soundId)
        assertEquals(1, result.data.rules.size)
        assertFalse(StudioDataCodec.encode(result.data).contains("connector", ignoreCase = true))
    }

    /** Encoding clamps oversized lists and text to the configured limits. */
    @Test fun boundsOversizedListsTextAndInvalidItems() {
        val data = StudioData()
        for (i in 0 until StudioDataCodec.MAX_EVENTS + 100) {
            data.events.add(PulseEvent(i.toLong(), EventType.COMMENT, "@u$i", "x".repeat(900), source = "LIVE"))
        }
        for (i in 0 until StudioDataCodec.MAX_RULES + 50) {
            data.rules.add(StudioRule(i.toLong(), "R$i", EventType.COMMENT, RuleCondition.ANY, "", RuleAction.TTS))
        }
        for (i in 0 until StudioDataCodec.MAX_HISTORY + 80) {
            data.history.add("h$i".repeat(300))
        }
        val encoded = StudioDataCodec.encode(data)
        val decoded = StudioDataCodec.decode(encoded)
        assertTrue(decoded.events.size <= StudioDataCodec.MAX_EVENTS)
        assertTrue(decoded.rules.size <= StudioDataCodec.MAX_RULES)
        assertTrue(decoded.history.size <= StudioDataCodec.MAX_HISTORY)
        assertTrue(decoded.events.all { it.text.length <= StudioDataCodec.MAX_TEXT })
        assertTrue(decoded.history.all { it.length <= StudioDataCodec.MAX_TEXT })
    }

    /** Malformed stored array items are skipped while valid neighbors survive. */
    @Test fun skipsMalformedArrayItemsAndReadsValidOnes() {
        val raw = """
            {
              "schema": 2,
              "events": [
                "not-an-object",
                {"id": 1, "type": "UNKNOWN", "user": "@x"},
                {"id": 2, "type": "COMMENT", "user": "@ok", "text": "Ahoj", "source": "LIVE", "comboCount": 0}
              ],
              "goals": [
                {"id": 1, "name": "", "type": "FOLLOW", "target": 10},
                {"id": 2, "name": "Cieľ", "type": "GIFTS", "target": 5, "progress": 99}
              ]
            }
        """.trimIndent()
        val data = StudioDataCodec.decode(raw)
        assertEquals(1, data.events.size)
        assertEquals("@ok", data.events[0].user)
        assertEquals(1, data.events[0].comboCount)
        assertEquals(1, data.goals.size)
        assertEquals(5, data.goals[0].progress)
        assertTrue(data.goals[0].completed)
    }
}
