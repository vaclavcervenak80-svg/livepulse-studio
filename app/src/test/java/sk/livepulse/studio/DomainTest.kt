package sk.livepulse.studio

import org.junit.Assert.*
import org.junit.Test

/**
 * Unit tests for speech filtering, parsing, scoring and policies.
 */
class DomainTest {
    private val settings = TtsSettings(giftThreshold = 100)

    /** Verifies the stripsEmojiAndParentheticalText scenario. */
    @Test fun stripsEmojiAndParentheticalText() {
        val event = PulseEvent(1, EventType.COMMENT, "Miro", "Ahoj 😀 (tajná poznámka) svet")
        val spoken = TtsPolicy.prepare(event, settings)!!
        assertEquals("Miro: Ahoj svet", spoken)
        assertFalse(spoken.contains("😀"))
        assertFalse(spoken.contains("tajná"))
    }

    /** Verifies the filtersRepeatedAndSpamText scenario. */
    @Test fun filtersRepeatedAndSpamText() {
        val repeated = PulseEvent(2, EventType.COMMENT, "Miro", "Ahoj všetci")
        assertNull(TtsPolicy.prepare(repeated, settings, "Miro: Ahoj všetci"))
        assertNull(TtsPolicy.prepare(repeated.copy(text = "spam spam spam spam"), settings))
        assertEquals("Oznámenie", TtsPolicy.cleanForSpeech("🎉 Oznámenie (nečítať)"))
    }

    /** Verifies the neverReadsLikesAndFiltersSmallGifts scenario. */
    @Test fun neverReadsLikesAndFiltersSmallGifts() {
        assertNull(TtsPolicy.prepare(PulseEvent(3, EventType.LIKE, "Miro"), settings))
        assertNull(TtsPolicy.prepare(PulseEvent(4, EventType.GIFT, "Miro", amount = 99), settings))
    }

    /** Verifies the readsBigGiftsAtInclusiveThreshold scenario. */
    @Test fun readsBigGiftsAtInclusiveThreshold() {
        assertNotNull(TtsPolicy.prepare(PulseEvent(5, EventType.GIFT, "Miro", amount = 100), settings))
    }

    /** Verifies the scoresEventsAndAdvancesGoals scenario. */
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

    /** Verifies the giftGoalCountsGiftsAndClampsAtTarget scenario. */
    @Test fun giftGoalCountsGiftsAndClampsAtTarget() {
        val goal = StudioGoal(2, "Darčeky", GoalType.GIFTS, 2)
        val first = GoalProgress.apply(goal, PulseEvent(13, EventType.GIFT, "Miro", amount = 500))
        assertEquals(1, first.progress)
        val complete = GoalProgress.apply(first, PulseEvent(14, EventType.GIFT, "Eva", amount = 1))
        assertEquals(2, complete.progress)
        assertTrue(complete.completed)
    }

    /** Verifies the rulesMatchEventTypeAndConditions scenario. */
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

    /** Verifies the parsesRealChatFixtureWithUniqueIdentity scenario. */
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

    /** Verifies the parserAcceptsNestedUserAndRejectsMissingIdentity scenario. */
    @Test fun parserAcceptsNestedUserAndRejectsMissingIdentity() {
        val event = LiveEventParser.parse(
            """{"event":"comment","msgId":"m-1","user":{"uniqueId":"@marek","nickname":"Marek"},"comment":"Super"}"""
        )!!
        assertEquals("marek", event.uniqueId)
        assertEquals("Marek", event.displayName)
        assertNull(LiveEventParser.parse("""{"type":"chat","text":"bez používateľa"}"""))
    }

    /** Verifies the deduplicatesMessageIdsAndKeepsBoundedQueue scenario. */
    @Test fun deduplicatesMessageIdsAndKeepsBoundedQueue() {
        val deduper = MessageDeduplicator(3)
        assertTrue(deduper.accept("a"))
        assertFalse(deduper.accept("a"))
        assertTrue(deduper.accept("b"))
        assertTrue(deduper.accept("c"))
        assertTrue(deduper.accept("d"))
        assertTrue(deduper.accept("a"))
    }

    /** Verifies the reconnectBackoffIsExponentialAndJittered scenario. */
    @Test fun reconnectBackoffIsExponentialAndJittered() {
        val first = ReconnectPolicy.delayMs(0, 100)
        val fifth = ReconnectPolicy.delayMs(5, 100)
        assertEquals(1100, first)
        assertTrue(fifth >= 32_000)
        assertTrue(fifth <= 32_600)
    }

    /** Verifies the mapsConnectionErrorsToSlovakStates scenario. */
    @Test fun mapsConnectionErrorsToSlovakStates() {
        assertEquals(LiveErrorCode.NOT_LIVE, LiveEventParser.parseError("""{"error":"not_live"}"""))
        assertEquals(LiveErrorCode.RATE_LIMIT, LiveEventParser.parseError("""{"code":"429_rate_limit"}"""))
        assertEquals(LiveErrorCode.NETWORK, LiveEventParser.parseError("""{"error":"403_signature"}"""))
        assertEquals(LiveStatusFormatter.NOT_LIVE, LiveErrorCode.NOT_LIVE.label)
        assertEquals(LiveStatusFormatter.NOT_LIVE, LiveErrorCode.PRIVATE.label)
        assertEquals(LiveStatusFormatter.RECONNECTING, LiveErrorCode.NETWORK.label)
        assertEquals(LiveStatusFormatter.RECONNECTING, LiveErrorCode.UNKNOWN.label)
    }

    /** Verifies the approvedGiftSoundsAreUniqueAndDefaultListIsStable scenario. */
    @Test fun approvedGiftSoundsAreUniqueAndDefaultListIsStable() {
        assertTrue(GiftSoundPolicy.uniqueSoundAssignment(GiftSoundCatalog.defaults))
        val rose = GiftSoundCatalog.defaults.first { it.giftId == "rose" }
        assertEquals(GiftSoundId.RUZICKA, rose.soundId)
        assertEquals(GiftSoundId.RUZICKA, GiftSoundCatalog.defaults.first { it.giftId == "rose" }.soundId)
        assertEquals(
            listOf("Minca", "Peniaze", "Follow", "Ruzicka", "Rieka", "Pistola", "Labut", "Vlak", "Galaxia", "Lev2"),
            GiftSoundId.approvedLabels
        )
        assertEquals(GiftSoundId.MINCA, GiftSoundId.fromStored("CHIME"))
        assertEquals(GiftSoundId.LEV2, GiftSoundId.fromStored("FANFARE"))
        assertEquals(GiftSoundId.RUZICKA, GiftSoundId.fromStored("ROSE"))
    }

    /** Verifies the parsesLiveGiftIdentityNameCountAndCombo scenario. */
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

    /** Verifies the giftPolicyHonorsEnableDisableAndFallback scenario. */
    @Test fun giftPolicyHonorsEnableDisableAndFallback() {
        val settings = mutableListOf(
            GiftSoundSetting("rose", "Rose", true, GiftSoundId.RUZICKA),
            GiftSoundSetting("lion", "Lion", false, GiftSoundId.LEV2)
        )
        assertEquals(GiftSoundId.RUZICKA, GiftSoundPolicy.resolve(settings, "rose", "Rose"))
        assertNull(GiftSoundPolicy.resolve(settings, "lion", "Lion"))
        assertNull(GiftSoundPolicy.resolve(settings, "unknown", "Unknown"))
        val fallback = GiftSoundPolicy.resolve(settings, "unknown", "Unknown") ?: GiftSoundId.MINCA
        assertEquals(GiftSoundId.MINCA, fallback)
    }

    /** Verifies the giftMessageDeduplicatorHandlesMessageIdAndCombo scenario. */
    @Test fun giftMessageDeduplicatorHandlesMessageIdAndCombo() {
        val deduper = GiftMessageDeduplicator()
        val first = PulseEvent(1, EventType.GIFT, "@jana", amount = 100,
            messageId = "gift-1", giftId = "rose", giftName = "Rose", comboCount = 1)
        val repeat = first.copy(comboCount = 2)
        assertTrue(deduper.accept(first))
        assertTrue(deduper.accept(repeat))
        assertFalse(deduper.accept(repeat.copy()))
    }

    /** Verifies the giftQueueCooldownAndCapacityRemainStable scenario. */
    @Test fun giftQueueCooldownAndCapacityRemainStable() {
        var time = 1000L
        val queue = GiftSoundQueue(capacity = 3, cooldownMs = 500, now = { time })
        assertTrue(queue.enqueue(GiftSoundId.RUZICKA))
        assertEquals(GiftSoundId.RUZICKA, queue.dequeue())
        assertFalse(queue.enqueue(GiftSoundId.RUZICKA))
        time += 500
        assertTrue(queue.enqueue(GiftSoundId.RUZICKA))
        assertTrue(queue.enqueue(GiftSoundId.MINCA))
        assertTrue(queue.enqueue(GiftSoundId.LEV2))
        assertTrue(queue.enqueue(GiftSoundId.PENIAZE))
        assertEquals(3, queue.size())
    }

    /** Verifies the giftGoalIncrementsByComboCountWithFallback scenario. */
    @Test fun giftGoalIncrementsByComboCountWithFallback() {
        val goal = StudioGoal(5, "Darčeky", GoalType.GIFTS, 10)
        val first = GoalProgress.apply(goal, PulseEvent(20, EventType.GIFT, "Miro", amount = 500, comboCount = 0))
        assertEquals(1, first.progress)
        val second = GoalProgress.apply(first, PulseEvent(21, EventType.GIFT, "Miro", amount = 500, comboCount = 4))
        assertEquals(5, second.progress)
    }

    /** Verifies the speechQueueIsBoundedDropsOldestCommentsAndPrioritizesGifts scenario. */
    @Test fun speechQueueIsBoundedDropsOldestCommentsAndPrioritizesGifts() {
        val queue = SpeechQueue(capacity = 3)
        assertTrue(queue.offer("komentár 1"))
        assertTrue(queue.offer("komentár 2"))
        assertTrue(queue.offer("komentár 3"))
        assertTrue(queue.offer("darček", priority = true))
        assertEquals(3, queue.size())
        assertEquals("darček", queue.poll()?.text)
        assertEquals("komentár 2", queue.poll()?.text)
        assertEquals("komentár 3", queue.poll()?.text)
        assertNull(queue.poll())
        for (i in 1..5) assertTrue(queue.offer("c$i"))
        assertTrue(queue.offer("g1", priority = true))
        assertTrue(queue.offer("g2", priority = true))
        assertEquals(3, queue.size())
        assertEquals("g1", queue.poll()?.text)
        assertEquals("g2", queue.poll()?.text)
        assertEquals("c5", queue.poll()?.text)
    }

    /** Verifies the watchdogPolicyReconnectsStaleHeartbeatAndRespectsHealthySession scenario. */
    @Test fun watchdogPolicyReconnectsStaleHeartbeatAndRespectsHealthySession() {
        assertEquals(WatchdogAction.RECONNECT, LiveSessionPolicy.watchdogAction(100_000, 10_000, 100_000))
        assertEquals(WatchdogAction.HEARTBEAT, LiveSessionPolicy.watchdogAction(100_000, 99_000, 80_000))
        assertEquals(WatchdogAction.NONE, LiveSessionPolicy.watchdogAction(100_000, 99_000, 95_000))
        assertTrue(LiveSessionPolicy.isHealthySession(1_000, 31_000))
        assertFalse(LiveSessionPolicy.isHealthySession(1_000, 10_000))
        assertEquals(1, LiveSessionPolicy.nextCdnIndex(0, 3))
        assertEquals(2, LiveSessionPolicy.nextCdnIndex(1, 3))
        assertEquals(0, LiveSessionPolicy.nextCdnIndex(2, 3))
        assertFalse(LiveSessionPolicy.shouldFlipCompress(0))
        assertTrue(LiveSessionPolicy.shouldFlipCompress(1))
    }

    /** Verifies extreme gift values cannot overflow goal progress. */
    @Test fun extremeGiftValuesCannotOverflowGoalProgress() {
        val pointsGoal = StudioGoal(30, "Body", GoalType.POINTS, 1_000_000, progress = 999_999)
        val points = GoalProgress.apply(
            pointsGoal,
            PulseEvent(30L, EventType.GIFT, "Miro", amount = Int.MAX_VALUE)
        )
        assertEquals(1_000_000, points.progress)
        assertTrue(points.completed)

        val giftGoal = StudioGoal(31, "Darčeky", GoalType.GIFTS, 1_000_000, progress = 999_999)
        val gifts = GoalProgress.apply(
            giftGoal,
            PulseEvent(31L, EventType.GIFT, "Miro", amount = Int.MAX_VALUE, comboCount = Int.MAX_VALUE)
        )
        assertEquals(1_000_000, gifts.progress)
        assertTrue(gifts.completed)
    }

    /** Verifies disconnect cleanup clears message, gift and sound caches. */
    @Test fun cleanupClearsDeduplicatorsAndSoundCooldown() {
        val messages = MessageDeduplicator(10)
        assertTrue(messages.accept("m-1"))
        assertFalse(messages.accept("m-1"))
        messages.clear()
        assertTrue(messages.accept("m-1"))

        val gifts = GiftMessageDeduplicator(10)
        val gift = PulseEvent(40, EventType.GIFT, "@jana", messageId = "g-1", giftId = "rose", giftName = "Rose")
        assertTrue(gifts.accept(gift))
        assertFalse(gifts.accept(gift.copy()))
        gifts.clear()
        assertTrue(gifts.accept(gift.copy()))

        var time = 1_000L
        val queue = GiftSoundQueue(capacity = 2, cooldownMs = 500, now = { time })
        assertTrue(queue.enqueue(GiftSoundId.RUZICKA))
        assertEquals(GiftSoundId.RUZICKA, queue.dequeue())
        assertFalse(queue.enqueue(GiftSoundId.RUZICKA))
        queue.clear()
        assertTrue(queue.enqueue(GiftSoundId.RUZICKA))
    }

    /** Verifies comments containing only emoji, brackets or symbols stay silent. */
    @Test fun filterOnlyCommentsStaySilent() {
        val comment = PulseEvent(50, EventType.COMMENT, "@jana", "😀🎉 [skryté] {tajné} ★")
        assertNull(TtsPolicy.prepare(comment, settings))
        assertNull(TtsPolicy.cleanForSpeech(comment.text))
    }

    /** Verifies the parserCopiesRewritesMalformedAndMissingCountSafely scenario. */
    @Test fun parserCopiesRewritesMalformedAndMissingCountSafely() {
        val missingCount = PulseEvent(22, EventType.GIFT, "@peter", amount = 100, giftId = "rose", giftName = "Rose", comboCount = 0)
        assertNotNull(TtsPolicy.prepare(missingCount, settings))
        assertNotNull(TtsPolicy.prepare(PulseEvent(23, EventType.COMMENT, "@jana", "Ahoj bez ukončenej zátvorky (test"), settings))
        assertNull(TtsPolicy.cleanForSpeech("([{neni zavrete"))
        assertNull(LiveEventParser.parse(""))
        assertNull(LiveEventParser.parse("{broken"))
        assertNull(LiveEventParser.parse("[]"))
        val safeGift = LiveEventParser.parse("""{"type":"gift","uniqueId":"peter_sk","comboCount":"not-a-number"}""")!!
        assertEquals(1, safeGift.comboCount)
        assertEquals(0, safeGift.amount)
        assertNull(LiveEventParser.parse("""{"type":"gift","comboCount":2}"""))
    }
}
