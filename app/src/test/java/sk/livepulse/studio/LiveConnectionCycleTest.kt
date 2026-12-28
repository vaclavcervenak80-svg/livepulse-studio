package sk.livepulse.studio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

/**
 * Regression tests for fresh per-connect resources, comment delivery and speech queueing.
 */
class LiveConnectionCycleTest {
    @Test
    fun deliversCommentsThroughSpeechQueueAcrossTwelveConnectDisconnectCycles() {
        val harness = ConnectionHarness()
        val pipeline = TestSpeechPipeline(capacity = 30)
        val data = StudioData()
        var eventCount = 0
        var spokenCount = 0

        for (cycle in 1..12) {
            harness.connectAndOpen()
            val transport = harness.environment.latestTransport()
            val socket = transport.sockets.last()
            val worker = harness.environment.latestWorker()

            assertEquals(cycle, harness.environment.transports.size)
            assertEquals(cycle, harness.environment.workers.size)
            assertEquals(cycle, harness.environment.networkRegistrations)
            assertEquals(listOf("jana_sk"), transport.resolveCalls)
            assertEquals("cookie-$cycle", socket.request.ttwid)
            assertEquals((1000 + cycle).toString(), transport.lastResolvedRoom)
            assertTrue(socket.request.url.contains("room_id=${1000 + cycle}"))
            assertEquals(2, socket.sent.size)

            val validFrame = commentFrame(
                messageId = 9000L,
                uniqueId = "jana_sk",
                nickname = "Jana",
                text = "Ahoj $cycle 😀 (tajné) [skryté] {tiež} ★ svet"
            )
            val spamFrame = commentFrame(
                messageId = 9001L,
                uniqueId = "spam_sk",
                nickname = "Spam",
                text = "lol lol lol lol"
            )
            val symbolFrame = commentFrame(
                messageId = 9002L,
                uniqueId = "symbol_sk",
                nickname = "Symbol",
                text = "😀🎉 [iba] {znaky} ★"
            )

            socket.deliver(validFrame)
            socket.deliver(validFrame)
            socket.deliver(spamFrame)
            socket.deliver(symbolFrame)
            harness.environment.pump()

            val cycleEvents = harness.events.drop(eventCount)
            eventCount = harness.events.size
            assertEquals("cycle $cycle must emit each new message once", 3, cycleEvents.size)
            assertEquals("Ahoj $cycle 😀 (tajné) [skryté] {tiež} ★ svet", cycleEvents[0].text)

            var lastQueued: String? = null
            for (event in cycleEvents) {
                val delivered = pipeline.dispatcher.deliver(
                    event = event,
                    data = data,
                    matchingRules = data.rules.filter { it.matches(event) },
                    lastQueuedTts = lastQueued
                )
                if (delivered != null && delivered.rememberAsLastComment) {
                    lastQueued = delivered.text
                }
            }
            pipeline.speakPending()
            val newSpoken = pipeline.spoken.drop(spokenCount)
            spokenCount = pipeline.spoken.size
            assertEquals(1, newSpoken.size)
            assertEquals("@jana sk: Ahoj $cycle svet", newSpoken[0])

            val previousSocket = socket
            harness.connection.stop()
            harness.environment.pump()

            assertFalse(harness.connection.isActive())
            assertEquals(LiveConnectionState.OFFLINE, harness.states.last().first)
            assertTrue(previousSocket.closed)
            assertTrue(previousSocket.cancelled)
            assertEquals(1, transport.closeCount)
            assertTrue(worker.shutdown)
            assertEquals(cycle, harness.environment.networkUnregistrations)
            assertEquals(0, harness.environment.scheduler.pendingDelayedCount())

            previousSocket.callbacks.onOpen()
            previousSocket.deliver(commentFrame(9100L + cycle, "old_sk", "Old", "Stará správa"))
            harness.environment.pump()
            assertEquals(eventCount, harness.events.size)
        }

        assertEquals(12, harness.environment.transports.size)
        assertEquals(12, harness.environment.workers.size)
        assertEquals(12, harness.environment.networkRegistrations)
        assertEquals(12, harness.environment.networkUnregistrations)
        assertTrue(harness.environment.transports.all { it.closeCount == 1 })
        assertTrue(harness.environment.workers.all { it.shutdown })
        assertTrue(harness.environment.transports.map { System.identityHashCode(it) }.toSet().size == 12)
        assertEquals(36, harness.events.size)
        assertEquals(12, pipeline.spoken.size)
    }

    @Test
    fun oldSocketCallbacksCannotLeakIntoSecondConnection() {
        val harness = ConnectionHarness()
        harness.connectAndOpen()
        val firstSocket = harness.environment.latestTransport().sockets.last()
        val firstFrame = commentFrame(1L, "prvy", "Prvý", "Prvý komentár")
        firstSocket.deliver(firstFrame)
        harness.environment.pump()
        assertEquals(1, harness.events.size)

        harness.connection.connect("jana_sk")
        harness.environment.pump()
        assertEquals(2, harness.environment.transports.size)
        assertNotSame(harness.environment.transports[0], harness.environment.transports[1])
        val secondSocket = harness.environment.latestTransport().sockets.last()
        secondSocket.callbacks.onOpen()
        harness.environment.pump()

        firstSocket.callbacks.onOpen()
        firstSocket.deliver(commentFrame(2L, "stary", "Starý", "Stará správa"))
        firstSocket.callbacks.onClosed()
        harness.environment.pump()
        assertEquals(1, harness.events.size)

        secondSocket.deliver(commentFrame(3L, "druhy", "Druhý", "Druhý komentár"))
        harness.environment.pump()
        assertEquals(2, harness.events.size)
        assertEquals("Druhý komentár", harness.events.last().text)
    }

    @Test
    fun heartbeatReconnectBackoffWatchdogAndNetworkReturnWork() {
        val harness = ConnectionHarness()
        harness.connectAndOpen()
        val transport = harness.environment.latestTransport()
        val worker = harness.environment.latestWorker()
        val firstSocket = transport.sockets.last()
        assertTrue(harness.states.any { it.first == LiveConnectionState.CONNECTED })
        assertEquals(2, firstSocket.sent.size)
        assertTrue(decodedPayloadTypes(firstSocket.sent).containsAll(listOf("hb", "im_enter_room")))

        harness.environment.scheduler.advanceBy(5_000L)
        assertEquals("first watchdog tick must not send another heartbeat yet", 2, firstSocket.sent.size)
        harness.environment.scheduler.advanceBy(5_000L)
        assertEquals(3, firstSocket.sent.size)
        assertEquals("hb", TikTokProtoCodec.decodePushFrame(firstSocket.sent.last()).payloadType)

        firstSocket.callbacks.onFailure(deviceBlocked = false)
        harness.environment.pump()
        assertEquals(LiveConnectionState.RECONNECTING, harness.states.last().first)
        assertTrue(harness.environment.scheduler.pendingDelayedCount() >= 1)
        assertEquals(1, transport.requests.size)

        harness.environment.scheduler.advanceBy(2_000L)
        harness.environment.pump()
        assertEquals(2, transport.requests.size)
        assertEquals(1, transport.resolveCalls.size)
        assertTrue(transport.fetchTtwidCalls >= 1)
        assertEquals("fallback-ttwid", transport.sockets.last().request.ttwid)
        transport.sockets.last().callbacks.onOpen()
        harness.environment.pump()
        assertEquals(LiveConnectionState.CONNECTED, harness.states.last().first)
        assertEquals(0, worker.pendingCount())

        val secondSocket = transport.sockets.last()
        harness.environment.scheduler.advanceBy(65_000L)
        harness.environment.pump()
        assertTrue(secondSocket.closed)
        assertTrue(secondSocket.cancelled)
        assertEquals(LiveConnectionState.RECONNECTING, harness.states.last().first)
        harness.environment.scheduler.advanceBy(2_000L)
        harness.environment.pump()
        assertEquals(3, transport.requests.size)
        transport.sockets.last().callbacks.onOpen()
        harness.environment.pump()
        assertEquals(LiveConnectionState.CONNECTED, harness.states.last().first)

        val beforeNetwork = transport.requests.size
        transport.sockets.last().callbacks.onFailure(deviceBlocked = false)
        harness.environment.pump()
        assertEquals(LiveConnectionState.RECONNECTING, harness.states.last().first)
        harness.environment.networkAvailable()
        harness.environment.pump()
        assertTrue(transport.requests.size > beforeNetwork)
        transport.sockets.last().callbacks.onOpen()
        harness.environment.pump()
        assertEquals(LiveConnectionState.CONNECTED, harness.states.last().first)

        harness.connection.stop()
        harness.environment.pump()
        assertEquals(0, harness.environment.scheduler.pendingDelayedCount())
        assertEquals(harness.environment.networkRegistrations, harness.environment.networkUnregistrations)
    }

    @Test
    fun notLiveResponseStopsConnectionCleanly() {
        val environment = FakeEnvironment()
        environment.nextResolveResult = TikTokWebcastClient.RoomResolution.NotLive
        val harness = ConnectionHarness(environment)
        harness.connection.connect("jana_sk")
        environment.pump()

        assertFalse(harness.connection.isActive())
        assertEquals(LiveConnectionState.OFFLINE, harness.states.last().first)
        assertEquals(LiveStatusFormatter.NOT_LIVE, harness.states.last().second)
        assertTrue(environment.transports.single().closeCount == 1)
        assertTrue(environment.workers.single().shutdown)
        assertEquals(1, environment.networkUnregistrations)
        assertEquals(0, environment.scheduler.pendingDelayedCount())
    }

    @Test
    fun speechDispatcherFiltersQueuesAndRejectsWithoutMarkingRead() {
        val pipeline = TestSpeechPipeline(capacity = 1)
        val data = StudioData()
        val comment = PulseEvent(
            id = 1L,
            type = EventType.COMMENT,
            user = "@jana",
            text = "Ahoj 😀 (tajné) [x] {y} ★ svet",
            source = "LIVE"
        )

        val delivered = pipeline.dispatcher.deliver(comment, data, data.rules, lastQueuedTts = null)
        assertNotNull(delivered)
        assertEquals("@jana: Ahoj svet", delivered?.text)
        assertTrue(delivered?.rememberAsLastComment == true)
        assertEquals(1, pipeline.queue.size())
        pipeline.speakPending()
        assertEquals(listOf("@jana: Ahoj svet"), pipeline.spoken)

        assertNull(pipeline.dispatcher.deliver(comment, data, data.rules, "@jana: Ahoj svet"))
        assertNull(
            pipeline.dispatcher.deliver(
                comment.copy(id = 2L, text = "lol lol lol lol"),
                data,
                data.rules,
                lastQueuedTts = null
            )
        )
        assertNull(
            pipeline.dispatcher.deliver(
                comment.copy(id = 3L, text = "😀🎉 [iba] {znaky} ★"),
                data,
                data.rules,
                lastQueuedTts = null
            )
        )
        assertNull(
            pipeline.dispatcher.deliver(
                comment.copy(id = 4L, type = EventType.LIKE),
                data,
                data.rules,
                lastQueuedTts = null
            )
        )
        assertNull(
            pipeline.dispatcher.deliver(
                comment.copy(id = 5L, type = EventType.GIFT, amount = 50),
                data,
                data.rules,
                lastQueuedTts = null
            )
        )

        val bigGift = PulseEvent(
            id = 6L,
            type = EventType.GIFT,
            user = "@miro",
            amount = 500,
            giftName = "Rose",
            source = "LIVE"
        )
        val acceptedGift = pipeline.dispatcher.deliver(bigGift, data, data.rules, lastQueuedTts = null)
        assertNotNull(acceptedGift)
        assertEquals(1, pipeline.queue.size())
        assertNull(pipeline.dispatcher.deliver(comment.copy(id = 7L, text = "Ďalší komentár"), data, data.rules, null))
        assertEquals(1, pipeline.queue.size())
        pipeline.speakPending()
        assertEquals(listOf("@jana: Ahoj svet", acceptedGift?.text), pipeline.spoken)

        val mutedData = data.copy(ttsEnabled = false)
        assertNull(pipeline.dispatcher.deliver(comment.copy(id = 8L, text = "Iný komentár"), mutedData, mutedData.rules, null))

        val ruleData = data.copy(
            rules = mutableListOf(
                StudioRule(1L, "Tichý komentár", EventType.COMMENT, RuleCondition.KEYWORD, "nikdy", RuleAction.TTS)
            )
        )
        assertNull(
            pipeline.dispatcher.deliver(
                comment.copy(id = 9L, text = "Bežný komentár"),
                ruleData,
                ruleData.rules.filter { it.matches(comment) },
                null
            )
        )
    }

    private class ConnectionHarness(val environment: FakeEnvironment = FakeEnvironment()) {
        val events = mutableListOf<PulseEvent>()
        val states = mutableListOf<Pair<LiveConnectionState, String?>>()
        val connection = LiveConnection(
            environment = environment,
            emit = { events.add(it) },
            stateChanged = { state, message -> states.add(state to message) }
        )

        fun connectAndOpen(username: String = "jana_sk"): FakeSocket {
            connection.connect(username)
            environment.pump()
            val socket = environment.latestTransport().sockets.last()
            socket.callbacks.onOpen()
            environment.pump()
            return socket
        }
    }

    private class TestSpeechPipeline(capacity: Int) {
        val queue = SpeechQueue(capacity)
        val spoken = mutableListOf<String>()
        val dispatcher = SpeechDispatcher { text, priority -> queue.offer(text, priority) }

        fun speakPending() {
            while (true) {
                val item = queue.poll() ?: break
                spoken.add(item.text)
            }
        }
    }

    private class FakeEnvironment : LiveConnectionEnvironment {
        override val scheduler = FakeScheduler()
        val transports = mutableListOf<FakeTransport>()
        val workers = mutableListOf<FakeWorker>()
        private val networkCallbacks = mutableListOf<NetworkEntry>()
        var networkRegistrations = 0
        var networkUnregistrations = 0
        var nextResolveResult: TikTokWebcastClient.RoomResolution? = null
            set(value) {
                field = value
                pendingResolveResults.clear()
                if (value != null) pendingResolveResults.add(value)
            }
        private val pendingResolveResults = ArrayDeque<TikTokWebcastClient.RoomResolution>()

        override fun isOnMainThread(): Boolean = true

        override fun createTransport(): LiveConnectionTransport {
            val index = transports.size + 1
            val transport = FakeTransport(index)
            if (pendingResolveResults.isNotEmpty()) {
                transport.resolveResults.addAll(pendingResolveResults)
                pendingResolveResults.clear()
            }
            transports.add(transport)
            return transport
        }

        override fun createWorker(): LiveConnectionWorker =
            FakeWorker().also { workers.add(it) }

        override fun registerNetwork(onAvailable: () -> Unit): LiveNetworkRegistration {
            networkRegistrations++
            val entry = NetworkEntry(onAvailable)
            networkCallbacks.add(entry)
            return LiveNetworkRegistration {
                if (entry.active) {
                    entry.active = false
                    networkUnregistrations++
                }
            }
        }

        fun latestTransport(): FakeTransport = transports.last()

        fun latestWorker(): FakeWorker = workers.last()

        fun networkAvailable() {
            networkCallbacks.filter { it.active }.forEach { it.callback() }
        }

        fun pump() {
            var guard = 0
            while (true) {
                scheduler.drain()
                val worker = workers.firstOrNull { it.pendingCount() > 0 } ?: break
                worker.runNext()
                check(++guard < 1000)
            }
            scheduler.drain()
        }

        private class NetworkEntry(val callback: () -> Unit) {
            var active = true
        }
    }

    private class FakeTransport(private val index: Int) : LiveConnectionTransport {
        val resolveResults = ArrayDeque<TikTokWebcastClient.RoomResolution>()
        val resolveCalls = mutableListOf<String>()
        var fetchTtwidCalls = 0
        val requests = mutableListOf<LiveSocketRequest>()
        val sockets = mutableListOf<FakeSocket>()
        var closeCount = 0
        var lastResolvedRoom = ""

        override fun resolveRoom(
            username: String,
            userAgent: String,
            isCancelled: () -> Boolean,
            callTracker: CallTracker
        ): TikTokWebcastClient.RoomResolution {
            resolveCalls.add(username)
            val result = resolveResults.removeFirstOrNull()
                ?: TikTokWebcastClient.RoomResolution.Online((1000 + index).toString(), ttwid = "cookie-$index")
            if (result is TikTokWebcastClient.RoomResolution.Online) {
                lastResolvedRoom = result.roomId
            }
            return result
        }

        override fun fetchTtwid(
            userAgent: String,
            username: String,
            isCancelled: () -> Boolean,
            callTracker: CallTracker
        ): String? {
            fetchTtwidCalls++
            return "fallback-ttwid"
        }

        override fun openWebSocket(
            request: LiveSocketRequest,
            callbacks: LiveSocketCallbacks
        ): LiveSocket? {
            requests.add(request)
            val socket = FakeSocket(request, callbacks)
            sockets.add(socket)
            return socket
        }

        override fun close() {
            closeCount++
        }
    }

    private class FakeSocket(
        val request: LiveSocketRequest,
        val callbacks: LiveSocketCallbacks
    ) : LiveSocket {
        val sent = mutableListOf<ByteArray>()
        var closed = false
        var cancelled = false

        override fun send(payload: ByteArray): Boolean {
            if (closed || cancelled) return false
            sent.add(payload)
            return true
        }

        override fun close(code: Int, reason: String?) {
            closed = true
        }

        override fun cancel() {
            cancelled = true
        }

        fun deliver(frame: ByteArray) {
            callbacks.onMessage(frame)
        }
    }

    private class FakeWorker : LiveConnectionWorker {
        private val tasks = ArrayDeque<() -> Unit>()
        var shutdown = false
            private set

        override fun execute(task: () -> Unit): Boolean {
            if (shutdown) return false
            tasks.addLast(task)
            return true
        }

        override fun shutdownNow() {
            shutdown = true
            tasks.clear()
        }

        fun pendingCount(): Int = tasks.size

        fun runNext(): Boolean {
            val task = tasks.removeFirstOrNull() ?: return false
            task()
            return true
        }
    }

    private class FakeScheduler(private var now: Long = 10_000L) : LiveConnectionScheduler {
        private data class Delayed(
            val token: Any,
            val due: Long,
            val sequence: Long,
            val block: () -> Unit
        )

        private val immediate = ArrayDeque<() -> Unit>()
        private val delayed = mutableListOf<Delayed>()
        private var sequence = 0L

        override fun post(block: () -> Unit) {
            immediate.addLast(block)
        }

        override fun postDelayed(token: Any, delayMs: Long, block: () -> Unit) {
            delayed.add(Delayed(token, now + delayMs.coerceAtLeast(0L), sequence++, block))
        }

        override fun cancel(token: Any) {
            delayed.removeAll { it.token === token }
        }

        override fun nowMs(): Long = now

        fun pendingDelayedCount(): Int = delayed.size

        fun drain() {
            var guard = 0
            while (immediate.isNotEmpty()) {
                immediate.removeFirst()()
                check(++guard < 10_000)
            }
        }

        fun advanceBy(ms: Long) {
            val target = now + ms.coerceAtLeast(0L)
            var guard = 0
            while (true) {
                val next = delayed
                    .filter { it.due <= target }
                    .minWithOrNull(compareBy<Delayed> { it.due }.thenBy { it.sequence })
                    ?: break
                delayed.remove(next)
                if (next.due > now) now = next.due
                next.block()
                drain()
                check(++guard < 10_000)
            }
            now = target
        }
    }

    private fun decodedPayloadTypes(frames: List<ByteArray>): List<String> =
        frames.map { TikTokProtoCodec.decodePushFrame(it).payloadType }

    private fun commentFrame(
        messageId: Long,
        uniqueId: String,
        nickname: String,
        text: String,
        timeSeconds: Long = 1_700_000_000L
    ): ByteArray {
        val user = TikTokProtoCodec.encode {
            writeString(3, nickname)
            writeString(38, uniqueId)
        }
        val chat = TikTokProtoCodec.encode {
            writeBytes(1, TikTokProtoCodec.encode {
                writeUint64(2, messageId)
                writeUint64(4, timeSeconds)
            })
            writeBytes(2, user)
            writeString(3, text)
        }
        val wrapper = TikTokProtoCodec.encode {
            writeString(1, "WebcastChatMessage")
            writeBytes(2, chat)
        }
        val response = TikTokProtoCodec.encode {
            writeBytes(1, wrapper)
            writeBytes(5, byteArrayOf(1, 2, 3))
            writeUint64(9, 1L)
        }
        return TikTokProtoCodec.encode {
            writeUint64(2, messageId)
            writeString(7, "msg")
            writeBytes(8, gzip(response))
        }
    }

    private fun gzip(bytes: ByteArray): ByteArray {
        val output = ByteArrayOutputStream()
        GZIPOutputStream(output).use { it.write(bytes) }
        return output.toByteArray()
    }
}
