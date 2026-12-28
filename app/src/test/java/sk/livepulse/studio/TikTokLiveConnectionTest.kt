package sk.livepulse.studio

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.zip.GZIPOutputStream

/**
 * Unit tests for username parsing, protobuf codec and room resolution.
 */
class TikTokLiveConnectionTest {
    private val settings = TtsSettings(giftThreshold = 100)

    // --- Username parsing ---

    /** Verifies the parsesPlainAndAtPrefixedUsernames scenario. */
    @Test fun parsesPlainAndAtPrefixedUsernames() {
        assertEquals("vaclav_sk", TikTokUsernameParser.parse("vaclav_sk"))
        assertEquals("vaclav_sk", TikTokUsernameParser.parse("@vaclav_sk"))
        assertEquals("vaclav.sk", TikTokUsernameParser.parse("  @Vaclav.SK  "))
        assertEquals("creator123", TikTokUsernameParser.parse("@@creator123"))
    }

    /** Verifies the parsesTikTokProfileAndLiveUrls scenario. */
    @Test fun parsesTikTokProfileAndLiveUrls() {
        assertEquals("mojkanal", TikTokUsernameParser.parse("https://www.tiktok.com/@mojkanal"))
        assertEquals("mojkanal", TikTokUsernameParser.parse("https://www.tiktok.com/@mojkanal/live"))
        assertEquals("mojkanal", TikTokUsernameParser.parse("https://m.tiktok.com/@MojKanal/live?lang=sk#top"))
        assertEquals("mojkanal", TikTokUsernameParser.parse("tiktok.com/@mojkanal/live"))
        assertEquals("mojkanal", TikTokUsernameParser.parse("@mojkanal/live?foo=bar"))
    }

    /** Verifies the rejectsBlankAndInvalidUsernames scenario. */
    @Test fun rejectsBlankAndInvalidUsernames() {
        assertNull(TikTokUsernameParser.parse(""))
        assertNull(TikTokUsernameParser.parse("   "))
        assertNull(TikTokUsernameParser.parse("@"))
        assertNull(TikTokUsernameParser.parse("a"))
        assertNull(TikTokUsernameParser.parse("bad name"))
        assertNull(TikTokUsernameParser.parse("bad!name"))
        assertNull(TikTokUsernameParser.parse("a".repeat(25)))
    }

    // --- Connection state messages ---

    /** Verifies the formatsClearSlovakTalkBackStatuses scenario. */
    @Test fun formatsClearSlovakTalkBackStatuses() {
        assertEquals("Odpojené", LiveStatusFormatter.format(LiveConnectionState.OFFLINE, "vaclav", null))
        assertEquals("Pripájam…", LiveStatusFormatter.format(LiveConnectionState.CONNECTING, "vaclav", null))
        assertEquals(
            "Pripojené na LIVE používateľa vaclav",
            LiveStatusFormatter.format(LiveConnectionState.CONNECTED, "@Vaclav", null)
        )
        assertEquals(
            "Používateľ nie je naživo",
            LiveStatusFormatter.format(LiveConnectionState.OFFLINE, "vaclav", LiveStatusFormatter.NOT_LIVE)
        )
        assertEquals(
            "Spojenie spadlo, skúšam znova",
            LiveStatusFormatter.format(LiveConnectionState.RECONNECTING, "vaclav", "HTTP 403 DEVICE_BLOCKED")
        )
        assertEquals(
            "Spojenie spadlo, skúšam znova",
            LiveStatusFormatter.format(LiveConnectionState.ERROR, "vaclav", "WebSocket endpoint signature failed")
        )
        assertEquals(
            "Zadaj svoje TikTok meno.",
            LiveStatusFormatter.format(LiveConnectionState.ERROR, "", LiveStatusFormatter.INVALID_USERNAME)
        )
    }

    /** Verifies the neverExposesTechnicalTermsInUserFacingLabels scenario. */
    @Test fun neverExposesTechnicalTermsInUserFacingLabels() {
        val forbidden = listOf("konektor", "connector", "kľúč", "key", "token", "api", "podpis", "sign", "websocket", "euler", "endpoint", "http")
        val allLabels = LiveConnectionState.entries.map { it.label } +
            LiveErrorCode.entries.map { it.label } +
            listOf(
                LiveStatusFormatter.offline(),
                LiveStatusFormatter.connecting(),
                LiveStatusFormatter.connected("test_user"),
                LiveStatusFormatter.notLive(),
                LiveStatusFormatter.reconnecting(),
                LiveStatusFormatter.invalidUsername()
            )
        for (label in allLabels) {
            val lower = label.lowercase(Locale.ROOT)
            for (word in forbidden) {
                assertFalse("Label '$label' must not contain '$word'", lower.contains(word))
            }
        }
    }

    // --- Comment filtering ---

    /** Verifies the filtersEmojiAllBracketTypesSymbolsAndSpam scenario. */
    @Test fun filtersEmojiAllBracketTypesSymbolsAndSpam() {
        val event = PulseEvent(
            id = 1L,
            type = EventType.COMMENT,
            user = "@jana",
            text = "Ahoj 😀✨ (poznámka) [skryté] {tajné} ★ ♪ svet"
        )
        assertEquals("@jana: Ahoj svet", TtsPolicy.prepare(event, settings))
        assertNull(TtsPolicy.cleanForSpeech("😀🎉🔥"))
        assertNull(TtsPolicy.cleanForSpeech("(iba zátvorky)"))
        assertNull(TtsPolicy.cleanForSpeech("[iba hranaté]"))
        assertNull(TtsPolicy.cleanForSpeech("{iba zložené}"))
        assertNull(TtsPolicy.cleanForSpeech("★★★ ♪♪"))
        assertNull(TtsPolicy.prepare(event.copy(text = "lol lol lol lol"), settings))
        assertNull(TtsPolicy.prepare(event.copy(text = "ahoj ahoj ahoj ahoj tu"), settings))
        assertNull(TtsPolicy.prepare(event.copy(type = EventType.LIKE), settings))
        assertNull(TtsPolicy.prepare(event.copy(type = EventType.GIFT, amount = 50), settings))
        assertNotNull(TtsPolicy.prepare(event.copy(type = EventType.GIFT, amount = 100), settings))
    }

    // --- Protobuf codec & TikTok event decoding ---

    /** Verifies the buildsHeartbeatEnterRoomAndAckFrames scenario. */
    @Test fun buildsHeartbeatEnterRoomAndAckFrames() {
        val hb = TikTokProtoCodec.decodePushFrame(TikTokProtoCodec.buildHeartbeat("7456789012345678901"))
        assertEquals("hb", hb.payloadType)
        assertEquals(7456789012345678901L, TikTokProtoCodec.decode(hb.payload).getVarint(1))

        val enter = TikTokProtoCodec.decodePushFrame(TikTokProtoCodec.buildEnterRoom("7456789012345678901"))
        assertEquals("im_enter_room", enter.payloadType)
        val enterInner = TikTokProtoCodec.decode(enter.payload)
        assertEquals(7456789012345678901L, enterInner.getVarint(1))
        assertEquals("audience", enterInner.getString(5))

        val ack = TikTokProtoCodec.decodePushFrame(TikTokProtoCodec.buildAck(42L, byteArrayOf(1, 2, 3)))
        assertEquals("ack", ack.payloadType)
        assertEquals(42L, ack.logId)
        assertArrayEquals(byteArrayOf(1, 2, 3), ack.payload)
    }

    /** Verifies the decodesGzippedChatFollowShareLikeGiftAndLiveEndedFrames scenario. */
    @Test fun decodesGzippedChatFollowShareLikeGiftAndLiveEndedFrames() {
        val userBytes = TikTokProtoCodec.encode {
            writeString(3, "Jana SK")
            writeString(38, "jana_sk")
            writeBytes(9, TikTokProtoCodec.encode { writeString(1, "https://example.com/a.jpg") })
        }
        val chatPayload = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode { writeUint64(2, 1001L); writeUint64(4, 1700000000L) })
            writeBytes(2, userBytes)
            writeString(3, "Ahoj z prenosu!")
        }
        val followPayload = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode { writeUint64(2, 1002L) })
            writeBytes(2, userBytes)
            writeUint64(4, 1L)
        }
        val sharePayload = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode { writeUint64(2, 1003L) })
            writeBytes(2, userBytes)
            writeUint64(4, 3L)
        }
        val likePayload = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode { writeUint64(2, 1004L) })
            writeUint64(2, 15L)
            writeBytes(5, userBytes)
        }
        val comboInProgressGift = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode { writeUint64(2, 1005L) })
            writeUint64(2, 5655L)
            writeUint64(5, 2L)
            writeBytes(7, userBytes)
            writeUint64(9, 0L)
            writeBytes(15, TikTokProtoCodec.encode {
                writeUint64(11, 1L)
                writeUint64(12, 100L)
                writeString(16, "Rose")
            })
        }
        val comboFinishedGift = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode { writeUint64(2, 1006L) })
            writeUint64(2, 5655L)
            writeUint64(5, 3L)
            writeBytes(7, userBytes)
            writeUint64(9, 1L)
            writeBytes(15, TikTokProtoCodec.encode {
                writeUint64(11, 1L)
                writeUint64(12, 100L)
                writeString(16, "Rose")
            })
        }
        val controlEndPayload = TikTokProtoCodec.encode { writeUint64(2, 3L) }

        val webcastResponse = TikTokProtoCodec.encode {
            writeBytes(1, wrapMsg("WebcastChatMessage", chatPayload))
            writeBytes(1, wrapMsg("WebcastSocialMessage", followPayload))
            writeBytes(1, wrapMsg("WebcastSocialMessage", sharePayload))
            writeBytes(1, wrapMsg("WebcastLikeMessage", likePayload))
            writeBytes(1, wrapMsg("WebcastGiftMessage", comboInProgressGift))
            writeBytes(1, wrapMsg("WebcastGiftMessage", comboFinishedGift))
            writeBytes(1, wrapMsg("WebcastControlMessage", controlEndPayload))
            writeBytes(5, byteArrayOf(9, 8, 7))
            writeUint64(9, 1L)
        }
        val pushFrame = TikTokProtoCodec.encode {
            writeUint64(2, 777L)
            writeString(7, "msg")
            writeBytes(8, gzip(webcastResponse))
        }

        val decoded = TikTokProtoCodec.decodeServerFrame(pushFrame, fallbackTime = 5000L)
        assertNotNull(decoded.ackFrame)
        val ack = TikTokProtoCodec.decodePushFrame(decoded.ackFrame!!)
        assertEquals("ack", ack.payloadType)
        assertEquals(777L, ack.logId)

        val events = decoded.messages.filterIsInstance<TikTokProtoCodec.DecodedMessage.Event>().map { it.event }
        assertEquals(5, events.size) // comboInProgressGift skipped

        assertEquals(EventType.COMMENT, events[0].type)
        assertEquals("@jana_sk", events[0].user)
        assertEquals("Jana SK", events[0].displayName)
        assertEquals("Ahoj z prenosu!", events[0].text)
        assertEquals("LIVE", events[0].source)
        assertEquals(1700000000000L, events[0].time)

        assertEquals(EventType.FOLLOW, events[1].type)
        assertEquals(EventType.SHARE, events[2].type)
        assertEquals(EventType.LIKE, events[3].type)
        assertNull(TtsPolicy.prepare(events[3], settings))

        assertEquals(EventType.GIFT, events[4].type)
        assertEquals("Rose", events[4].giftName)
        assertEquals(3, events[4].comboCount)
        assertEquals(300, events[4].amount)
        assertEquals(GiftSoundId.RUZICKA, GiftSoundPolicy.resolve(GiftSoundCatalog.defaults, events[4].giftId, events[4].giftName))

        assertTrue(decoded.messages.any { it === TikTokProtoCodec.DecodedMessage.LiveEnded })
    }

    // --- Room resolution, ttwid cookie & WSS URL ---

    /** Verifies the parsesApiLiveRoomResponses scenario. */
    @Test fun parsesApiLiveRoomResponses() {
        val online = TikTokWebcastClient.parseApiLiveRoomJson(
            """{"statusCode":0,"data":{"user":{"id":"123","roomId":"987654321","status":2},"liveRoom":{"status":2}}}""",
            200,
            ttwid = "abc"
        )
        assertTrue(online is TikTokWebcastClient.RoomResolution.Online)
        assertEquals("987654321", (online as TikTokWebcastClient.RoomResolution.Online).roomId)
        assertEquals("abc", online.ttwid)

        assertEquals(
            TikTokWebcastClient.RoomResolution.NotLive,
            TikTokWebcastClient.parseApiLiveRoomJson(
                """{"statusCode":0,"data":{"user":{"id":"123","roomId":"0","status":4},"liveRoom":{"status":4}}}""",
                200
            )
        )
        assertEquals(
            TikTokWebcastClient.RoomResolution.UserNotFound,
            TikTokWebcastClient.parseApiLiveRoomJson("""{"statusCode":19881007}""", 200)
        )
        assertTrue(
            TikTokWebcastClient.parseApiLiveRoomJson("<html>blocked</html>", 200)
                is TikTokWebcastClient.RoomResolution.TransientError
        )
    }

    /** Verifies the parsesSigiHtmlLiveAndProfileFallbacks scenario. */
    @Test fun parsesSigiHtmlLiveAndProfileFallbacks() {
        val liveHtml = """
            <html><head></head><body>
            <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">
            {"__DEFAULT_SCOPE__":{"webapp.live-detail":{"statusCode":0,"liveRoomUserInfo":{"user":{"id":"11","roomId":"222333"},"liveRoom":{"status":2}}}}}
            </script></body></html>
        """.trimIndent()
        val liveRes = TikTokWebcastClient.parseSigiHtml(liveHtml, ttwid = "cookie1", routeName = "html-live")
        assertTrue(liveRes is TikTokWebcastClient.RoomResolution.Online)
        assertEquals("222333", (liveRes as TikTokWebcastClient.RoomResolution.Online).roomId)

        val offlineLiveDetail = """
            <html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">
            {"__DEFAULT_SCOPE__":{"webapp.live-detail":{"statusCode":10222}}}
            </script></body></html>
        """.trimIndent()
        assertEquals(
            TikTokWebcastClient.RoomResolution.NotLive,
            TikTokWebcastClient.parseSigiHtml(offlineLiveDetail, routeName = "html-live")
        )

        val liveStatusWithRoom = """
            <html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">
            {"__DEFAULT_SCOPE__":{"webapp.live-detail":{"statusCode":5,"liveRoomUserInfo":{"user":{"id":"12","roomId":"444555"},"liveRoom":{"status":2}}}}}
            </script></body></html>
        """.trimIndent()
        val tolerant = TikTokWebcastClient.parseSigiHtml(liveStatusWithRoom, routeName = "html-live")
        assertTrue(tolerant is TikTokWebcastClient.RoomResolution.Online)
        assertEquals("444555", (tolerant as TikTokWebcastClient.RoomResolution.Online).roomId)

        val unknownLiveUser = """
            <html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">
            {"__DEFAULT_SCOPE__":{"webapp.live-detail":{"statusCode":19881007}}}
            </script></body></html>
        """.trimIndent()
        assertEquals(
            TikTokWebcastClient.RoomResolution.UserNotFound,
            TikTokWebcastClient.parseSigiHtml(unknownLiveUser, routeName = "html-live")
        )

        val offlineHtml = """
            <html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">
            {"__DEFAULT_SCOPE__":{"webapp.user-detail":{"statusCode":0,"userInfo":{"user":{"id":"11","roomId":""}}}}}
            </script></body></html>
        """.trimIndent()
        assertEquals(TikTokWebcastClient.RoomResolution.NotLive, TikTokWebcastClient.parseSigiHtml(offlineHtml))

        assertEquals(
            TikTokWebcastClient.RoomInfoCheck.Online,
            TikTokWebcastClient.parseRoomInfoJson("""{"status_code":4003110}""")
        )
        assertEquals(
            TikTokWebcastClient.RoomInfoCheck.NotLive,
            TikTokWebcastClient.parseRoomInfoJson("""{"status_code":0,"data":{"status":4}}""")
        )
    }

    /** Verifies the extractsTtwidAndBuildsLocaleSafeWssUrl scenario. */
    @Test fun extractsTtwidAndBuildsLocaleSafeWssUrl() {
        val ttwid = TikTokWebcastClient.extractTtwidFromHeaders(
            listOf(
                "msToken=foo; Path=/",
                "ttwid=1%7Cxyz123; Domain=.tiktok.com; Path=/; HttpOnly; Secure"
            )
        )
        assertEquals("1%7Cxyz123", ttwid)

        val previousLocale = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag("sk-SK"))
            val url = TikTokWebcastClient.buildWssUrl(
                cdnHost = "webcast-ws.eu.tiktok.com",
                roomId = "999888777",
                language = "sk",
                region = "SK",
                timezone = "Europe/Bratislava",
                compress = true,
                heartbeatMs = 10_000L,
                lastRttMs = 123.456
            )
            assertTrue(url.startsWith("wss://webcast-ws.eu.tiktok.com/webcast/im/ws_proxy/ws_reuse_supplement/?"))
            assertTrue(url.contains("room_id=999888777"))
            assertTrue(url.contains("last_rtt=123.456"))
            assertFalse(url.contains("last_rtt=123%2C456"))
            assertTrue(url.contains("compress=gzip"))
            assertTrue(url.contains("heartbeat_duration=10000"))
        } finally {
            Locale.setDefault(previousLocale)
        }
    }

    private fun wrapMsg(method: String, payload: ByteArray): ByteArray = TikTokProtoCodec.encode {
        writeString(1, method)
        writeBytes(2, payload)
    }

    private fun gzip(bytes: ByteArray): ByteArray {
        val baos = ByteArrayOutputStream()
        GZIPOutputStream(baos).use { it.write(bytes) }
        return baos.toByteArray()
    }
}
