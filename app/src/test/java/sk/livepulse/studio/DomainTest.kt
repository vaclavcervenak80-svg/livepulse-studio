package sk.livepulse.studio

import org.junit.Assert.*
import org.junit.Test

class DomainTest {
    private val settings = TtsSettings(giftThreshold = 100)

    @Test fun stripsEmojiAndParentheticalText() {
        val event = PulseEvent(1, EventType.COMMENT, "Miro", "Ahoj 😀 (tajná poznámka) svet")
        val spoken = TtsPolicy.prepare(event, settings)!!
        assertEquals("Miro: Ahoj svet", spoken)
        assertFalse(spoken.contains("😀"))
        assertFalse(spoken.contains("tajná"))
    }

    @Test fun filtersRepeatedAndSpamText() {
        val repeated = PulseEvent(2, EventType.COMMENT, "Miro", "Ahoj všetci")
        assertNull(TtsPolicy.prepare(repeated, settings, "Miro: Ahoj všetci"))
        assertNull(TtsPolicy.prepare(repeated.copy(text = "spam spam spam spam"), settings))
        assertEquals("Oznámenie", TtsPolicy.cleanForSpeech("🎉 Oznámenie (nečítať)"))
    }

    @Test fun neverReadsLikesAndFiltersSmallGifts() {
        assertNull(TtsPolicy.prepare(PulseEvent(3, EventType.LIKE, "Miro"), settings))
        assertNull(TtsPolicy.prepare(PulseEvent(4, EventType.GIFT, "Miro", amount = 99), settings))
    }

    @Test fun readsBigGiftsAtInclusiveThreshold() {
        assertNotNull(TtsPolicy.prepare(PulseEvent(5, EventType.GIFT, "Miro", amount = 100), settings))
    }

    @Test fun scoresEventsAndAdvancesGoals() {
        assertEquals(10, Scoring.points(PulseEvent(6, EventType.FOLLOW, "Miro")))
        assertEquals(2, Scoring.points(PulseEvent(9, EventType.COMMENT, "Miro")))
        assertEquals(5, Scoring.points(PulseEvent(10, EventType.SHARE, "Miro")))
        assertEquals(25, Scoring.points(PulseEvent(11, EventType.GIFT, "Miro", amount = 25)))
        assertEquals(0, Scoring.points(PulseEvent(12, EventType.LIKE, "Miro")))
        val goal = StudioGoal(1, "Komunita", GoalType.FOLLOW, 1)
        val complete = GoalProgress.apply(goal, PulseEvent(7, EventType.FOLLOW, "Miro"))
        assertEquals(1, complete.progress)
        assertTrue(complete.completed)
        assertEquals(complete, GoalProgress.apply(complete, PulseEvent(8, EventType.FOLLOW, "Eva")))
    }

    @Test fun giftGoalCountsGiftsAndClampsAtTarget() {
        val goal = StudioGoal(2, "Darčeky", GoalType.GIFTS, 2)
        val first = GoalProgress.apply(goal, PulseEvent(13, EventType.GIFT, "Miro", amount = 500))
        assertEquals(1, first.progress)
        val complete = GoalProgress.apply(first, PulseEvent(14, EventType.GIFT, "Eva", amount = 1))
        assertEquals(2, complete.progress)
        assertTrue(complete.completed)
    }

    @Test fun rulesMatchEventTypeAndConditions() {
        val keywordRule = StudioRule(3, "Pozdrav", EventType.COMMENT, RuleCondition.KEYWORD,
            "ahoj", RuleAction.NOTICE)
        assertTrue(keywordRule.matches(PulseEvent(15, EventType.COMMENT, "Miro", "Ahoj všetci")))
        assertFalse(keywordRule.matches(PulseEvent(16, EventType.FOLLOW, "Miro", "Ahoj")))
        val giftRule = StudioRule(4, "Veľký dar", EventType.GIFT, RuleCondition.MINIMUM,
            "100", RuleAction.SOUND)
        assertFalse(giftRule.matches(PulseEvent(17, EventType.GIFT, "Miro", amount = 99)))
        assertTrue(giftRule.matches(PulseEvent(18, EventType.GIFT, "Miro", amount = 100)))
    }

    @Test fun parsesRealChatFixtureWithUniqueIdentity() {
        val event = LiveEventParser.parse(
            """{"type":"chat","messageId":"chat-42","uniqueId":"jana_sk","nickname":"Jana","avatarUrl":"https://example/avatar.jpg","text":"Ahoj všetci","time":1234}"""
        )!!
        assertEquals(EventType.COMMENT, event.type)
        assertEquals("@jana_sk", event.user)
        assertEquals("jana_sk", event.uniqueId)
        assertEquals("Jana", event.displayName)
        assertEquals("Ahoj všetci", event.text)
        assertEquals("chat-42", event.messageId)
        assertEquals("LIVE", event.source)
        assertEquals("https://example/avatar.jpg", event.avatarUrl)
    }

    @Test fun parserAcceptsNestedUserAndRejectsMissingIdentity() {
        val event = LiveEventParser.parse(
            """{"event":"comment","msgId":"m-1","user":{"uniqueId":"@marek","nickname":"Marek"},"comment":"Super"}"""
        )!!
        assertEquals("marek", event.uniqueId)
        assertEquals("Marek", event.displayName)
        assertNull(LiveEventParser.parse("""{"type":"chat","text":"bez používateľa"}"""))
    }

    @Test fun deduplicatesMessageIdsAndKeepsBoundedQueue() {
        val deduper = MessageDeduplicator(3)
        assertTrue(deduper.accept("a"))
        assertFalse(deduper.accept("a"))
        assertTrue(deduper.accept("b"))
        assertTrue(deduper.accept("c"))
        assertTrue(deduper.accept("d"))
        assertTrue(deduper.accept("a"))
    }

    @Test fun reconnectBackoffIsExponentialAndJittered() {
        val first = ReconnectPolicy.delayMs(0, 100)
        val fifth = ReconnectPolicy.delayMs(5, 100)
        assertEquals(1100, first)
        assertTrue(fifth >= 32_000)
        assertTrue(fifth <= 32_600)
    }

    @Test fun mapsConnectionErrorsToSlovakStates() {
        assertEquals(LiveErrorCode.NOT_LIVE, LiveEventParser.parseError("""{"error":"not_live"}"""))
        assertEquals(LiveErrorCode.RATE_LIMIT, LiveEventParser.parseError("""{"code":"429_rate_limit"}"""))
        assertEquals(LiveErrorCode.SIGNATURE, LiveEventParser.parseError("""{"error":"403_signature"}"""))
        assertEquals(LiveStatusFormatter.NOT_LIVE, LiveErrorCode.NOT_LIVE.label)
        assertEquals(LiveStatusFormatter.NOT_LIVE, LiveErrorCode.PRIVATE.label)
        assertEquals(LiveStatusFormatter.RECONNECTING, LiveErrorCode.NETWORK.label)
        assertEquals(LiveStatusFormatter.RECONNECTING, LiveErrorCode.CONNECTOR.label)
        assertEquals(LiveStatusFormatter.RECONNECTING, LiveErrorCode.SIGNATURE.label)
    }

    @Test fun approvedGiftSoundsAreUniqueAndDefaultListIsStable() {
        assertTrue(GiftSoundPolicy.uniqueSoundAssignment(GiftSoundCatalog.defaults))
        val rose = GiftSoundCatalog.defaults.first { it.giftId == "rose" }
        assertEquals(GiftSoundId.ROSE, rose.soundId)
        assertEquals(GiftSoundId.ROSE, GiftSoundCatalog.defaults.first { it.giftId == "rose" }.soundId)
    }

    @Test fun parsesLiveGiftIdentityNameCountAndCombo() {
        val event = LiveEventParser.parse(
            """{"type":"gift","messageId":"gift-9","uniqueId":"peter_sk","nickname":"Peter","giftId":"lion","giftName":"Lion","diamondCount":2999,"comboCount":3}"""
        )!!
        assertEquals("@peter_sk", event.user)
        assertEquals("Peter", event.displayName)
        assertEquals("lion", event.giftId)
        assertEquals("Lion", event.giftName)
        assertEquals(3, event.comboCount)
        assertEquals(2999, event.amount)
    }

    @Test fun giftPolicyHonorsEnableDisableAndFallback() {
        val settings = mutableListOf(
            GiftSoundSetting("rose", "Rose", true, GiftSoundId.ROSE),
            GiftSoundSetting("lion", "Lion", false, GiftSoundId.FANFARE)
        )
        assertEquals(GiftSoundId.ROSE, GiftSoundPolicy.resolve(settings, "rose", "Rose"))
        assertNull(GiftSoundPolicy.resolve(settings, "lion", "Lion"))
        assertNull(GiftSoundPolicy.resolve(settings, "unknown", "Unknown"))
        val fallback = GiftSoundPolicy.resolve(settings, "unknown", "Unknown") ?: GiftSoundId.GLASS
        assertEquals(GiftSoundId.GLASS, fallback)
    }

    @Test fun giftMessageDeduplicatorHandlesMessageIdAndCombo() {
        val deduper = GiftMessageDeduplicator()
        val first = PulseEvent(1, EventType.GIFT, "@jana", amount = 100,
            messageId = "gift-1", giftId = "rose", giftName = "Rose", comboCount = 1)
        val repeat = first.copy(comboCount = 2)
        assertTrue(deduper.accept(first))
        assertTrue(deduper.accept(repeat))
        assertFalse(deduper.accept(repeat.copy()))
    }

    @Test fun giftQueueCooldownAndCapacityRemainStable() {
        var time = 1000L
        val queue = GiftSoundQueue(capacity = 3, cooldownMs = 500, now = { time })
        assertTrue(queue.enqueue(GiftSoundId.ROSE))
        assertEquals(GiftSoundId.ROSE, queue.dequeue())
        assertFalse(queue.enqueue(GiftSoundId.ROSE))
        time += 500
        assertTrue(queue.enqueue(GiftSoundId.ROSE))
        assertTrue(queue.enqueue(GiftSoundId.HEART))
        assertTrue(queue.enqueue(GiftSoundId.FANFARE))
        assertTrue(queue.enqueue(GiftSoundId.STAR))
        assertEquals(3, queue.size())
    }
}
