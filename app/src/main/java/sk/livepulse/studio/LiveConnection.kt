package sk.livepulse.studio

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

private const val REASON_STOPPED = "stopped"
private const val REASON_NOT_LIVE = "not live"

private sealed interface AttemptOutcome {
    data class Online(val roomId: String, val ttwid: String) : AttemptOutcome
    data object Cancelled : AttemptOutcome
    data object NotLive : AttemptOutcome
    data object TransientError : AttemptOutcome
    data object MissingTtwid : AttemptOutcome
    data object Error : AttemptOutcome
}

private data class AttemptPlan(
    val gen: Int,
    val username: String,
    val userAgent: String,
    val host: String,
    val compress: Boolean
)

/**
 * Maintains the direct TikTok LIVE WebSocket connection with reconnects and watchdog handling.
 */
class LiveConnection(
    context: Context,
    private val emit: (PulseEvent) -> Unit,
    private val stateChanged: (LiveConnectionState, String?) -> Unit
) {
    private val appContext = context.applicationContext ?: context
    private val handler = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "livepulse-connect").apply { isDaemon = true }
    }
    private val deduplicator = MessageDeduplicator()
    private val generation = AtomicInteger(0)

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    @Volatile
    private var stopped = true
    @Volatile
    private var socket: WebSocket? = null
    private var username = ""
    private var currentRoomId = ""
    private var currentTtwid: String? = null
    private var currentUserAgent = TikTokWebcastClient.randomUserAgent()
    private var cdnIndex = 0
    private var compress = true
    private var attempt = 0
    private var attemptRunning = false
    private var socketOpenedAtMs = 0L
    @Volatile
    private var lastDataMs = 0L
    private var lastHeartbeatMs = 0L
    private var networkRegistered = false
    private var currentTracker: CallTracker? = null

    private val watchdog: Runnable = object : Runnable {
        override fun run() {
            if (stopped) return
            val activeSocket = socket ?: return
            val now = nowMs()
            when (
                LiveSessionPolicy.watchdogAction(
                    nowMs = now,
                    lastDataMs = lastDataMs,
                    lastHeartbeatMs = lastHeartbeatMs,
                    staleTimeoutMs = TikTokWebcastClient.STALE_TIMEOUT_MS,
                    heartbeatIntervalMs = TikTokWebcastClient.HEARTBEAT_INTERVAL_MS
                )
            ) {
                WatchdogAction.RECONNECT -> {
                    handler.removeCallbacks(this)
                    socket = null
                    runCatching { activeSocket.cancel() }
                    rotateTransport(clearRoom = attempt >= 2, clearTtwid = false)
                    scheduleReconnect(generation.get(), fastRetry = true)
                }
                WatchdogAction.HEARTBEAT -> {
                    if (currentRoomId.isNotBlank()) {
                        sendBinary(activeSocket, TikTokProtoCodec.buildHeartbeat(currentRoomId))
                        lastHeartbeatMs = now
                    }
                    handler.postDelayed(this, TikTokWebcastClient.WATCHDOG_TICK_MS)
                }
                WatchdogAction.NONE -> handler.postDelayed(this, TikTokWebcastClient.WATCHDOG_TICK_MS)
            }
        }
    }

    private val reconnect = Runnable {
        if (!stopped) beginConnectAttempt(generation.get())
    }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            handler.post {
                if (!stopped && socket == null && !attemptRunning) {
                    handler.removeCallbacks(reconnect)
                    beginConnectAttempt(generation.get())
                }
            }
        }
    }

    /**
     * Requests a LIVE connection for the given TikTok username.
     */
    fun connect(rawUsername: String) {
        runOnMain { connectOnMain(rawUsername) }
    }

    /**
     * Stops the active LIVE connection and notifies the offline state.
     */
    fun stop() {
        runOnMain { stopOnMain() }
    }

    /**
     * Stops the connection and releases the worker and HTTP client resources.
     */
    fun close() {
        runOnMain {
            stopOnMain()
            runCatching { worker.shutdownNow() }
            runCatching { client.dispatcher.executorService.shutdown() }
            runCatching { client.connectionPool.evictAll() }
            runCatching { client.cache?.close() }
        }
    }

    /**
     * Returns true while the connection is active or reconnecting.
     */
    fun isActive(): Boolean = !stopped

    private fun runOnMain(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            handler.post {
                runCatching { block() }
            }
        }
    }

    private fun connectOnMain(rawUsername: String) {
        val parsed = TikTokUsernameParser.parse(rawUsername)
        if (parsed == null) {
            notifyState(LiveConnectionState.ERROR, LiveStatusFormatter.invalidUsername())
            return
        }
        val gen = generation.incrementAndGet()
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        currentTracker?.cancel()
        currentTracker = null
        terminateSocket("reconnect")
        attemptRunning = false

        username = parsed
        currentRoomId = ""
        currentTtwid = null
        currentUserAgent = TikTokWebcastClient.randomUserAgent()
        cdnIndex = 0
        compress = true
        attempt = 0
        stopped = false
        socketOpenedAtMs = 0L
        lastDataMs = 0L
        lastHeartbeatMs = 0L
        deduplicator.accept("reset:$gen")
        registerNetwork()

        notifyState(LiveConnectionState.CONNECTING, LiveStatusFormatter.connecting())
        beginConnectAttempt(gen)
    }

    private fun stopOnMain() {
        generation.incrementAndGet()
        shutdownConnection(REASON_STOPPED, LiveStatusFormatter.offline())
    }

    private fun shutdownConnection(reason: String, status: String) {
        stopped = true
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        currentTracker?.cancel()
        currentTracker = null
        terminateSocket(reason)
        attemptRunning = false
        currentRoomId = ""
        lastDataMs = 0L
        lastHeartbeatMs = 0L
        unregisterNetwork()
        notifyState(LiveConnectionState.OFFLINE, status)
    }

    private fun terminateSocket(reason: String) {
        val oldSocket = socket ?: return
        socket = null
        runCatching { oldSocket.close(1000, reason) }
        runCatching { oldSocket.cancel() }
    }

    private fun isActive(gen: Int): Boolean = !stopped && generation.get() == gen

    private fun isAttemptCancelled(gen: Int, tracker: CallTracker): Boolean =
        !isActive(gen) || tracker.isCancelled()

    private fun beginConnectAttempt(gen: Int) {
        if (!isActive(gen) || attemptRunning) return
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        terminateSocket("reconnecting")
        attemptRunning = true

        val targetUser = username
        val initialStatus = if (attempt == 0) {
            LiveConnectionState.CONNECTING to LiveStatusFormatter.connecting()
        } else {
            LiveConnectionState.RECONNECTING to LiveStatusFormatter.reconnecting()
        }
        notifyState(initialStatus.first, initialStatus.second)

        val plan = AttemptPlan(
            gen = gen,
            username = targetUser,
            userAgent = currentUserAgent,
            host = TikTokWebcastClient.CDN_HOSTS[cdnIndex % TikTokWebcastClient.CDN_HOSTS.size],
            compress = compress
        )
        val knownRoomId = currentRoomId
        val knownTtwid = currentTtwid
        val tracker = CallTracker()
        currentTracker?.cancel()
        currentTracker = tracker

        val task = Runnable {
            val outcome = try {
                resolveConnectionAttempt(plan, tracker, knownRoomId, knownTtwid)
            } catch (_: Exception) {
                AttemptOutcome.Error
            }
            handler.post {
                handleAttemptOutcome(plan, tracker, outcome)
            }
        }
        try {
            worker.execute(task)
        } catch (_: Exception) {
            attemptRunning = false
            currentTracker = null
        }
    }

    private fun resolveConnectionAttempt(
        plan: AttemptPlan,
        tracker: CallTracker,
        knownRoomId: String,
        knownTtwid: String?
    ): AttemptOutcome {
        val gen = plan.gen
        if (isAttemptCancelled(gen, tracker)) return AttemptOutcome.Cancelled
        var roomId = knownRoomId
        var ttwid = knownTtwid

        if (roomId.isBlank()) {
            val resolution = TikTokWebcastClient.resolveRoom(
                client = client,
                username = plan.username,
                userAgent = plan.userAgent,
                isCancelled = { isAttemptCancelled(gen, tracker) },
                callTracker = tracker
            )
            when (resolution) {
                is TikTokWebcastClient.RoomResolution.Online -> {
                    roomId = resolution.roomId
                    if (ttwid.isNullOrBlank()) ttwid = resolution.ttwid
                }
                TikTokWebcastClient.RoomResolution.NotLive,
                TikTokWebcastClient.RoomResolution.UserNotFound -> return AttemptOutcome.NotLive
                is TikTokWebcastClient.RoomResolution.TransientError -> return AttemptOutcome.TransientError
            }
        }

        if (isAttemptCancelled(gen, tracker)) return AttemptOutcome.Cancelled

        if (ttwid.isNullOrBlank()) {
            ttwid = TikTokWebcastClient.fetchTtwid(
                client = client,
                userAgent = plan.userAgent,
                username = plan.username,
                isCancelled = { isAttemptCancelled(gen, tracker) },
                callTracker = tracker
            )
        }

        if (isAttemptCancelled(gen, tracker)) return AttemptOutcome.Cancelled
        if (ttwid.isNullOrBlank()) return AttemptOutcome.MissingTtwid
        return AttemptOutcome.Online(roomId, ttwid)
    }

    private fun handleAttemptOutcome(
        plan: AttemptPlan,
        tracker: CallTracker,
        outcome: AttemptOutcome
    ) {
        val gen = plan.gen
        if (outcome is AttemptOutcome.Cancelled) {
            finishAttempt(gen, tracker)
            return
        }
        if (!isActive(gen) || currentTracker !== tracker) return
        when (outcome) {
            AttemptOutcome.NotLive -> {
                finishAttempt(gen, tracker)
                stopForNotLiveOnMain(gen)
            }
            AttemptOutcome.TransientError, AttemptOutcome.Error -> {
                finishAttempt(gen, tracker)
                rotateTransport(clearRoom = true, clearTtwid = false)
                scheduleReconnect(gen, fastRetry = false)
            }
            AttemptOutcome.MissingTtwid -> {
                finishAttempt(gen, tracker)
                rotateTransport(clearRoom = false, clearTtwid = true)
                scheduleReconnect(gen, fastRetry = false)
            }
            is AttemptOutcome.Online -> {
                finishAttempt(gen, tracker)
                currentRoomId = outcome.roomId
                currentTtwid = outcome.ttwid
                openWebSocket(plan, outcome)
            }
            AttemptOutcome.Cancelled -> finishAttempt(gen, tracker)
        }
    }

    private fun finishAttempt(gen: Int, tracker: CallTracker) {
        if (generation.get() != gen || currentTracker !== tracker) return
        currentTracker = null
        attemptRunning = false
    }

    private fun openWebSocket(plan: AttemptPlan, online: AttemptOutcome.Online) {
        val gen = plan.gen
        if (!isActive(gen)) return
        val roomId = online.roomId
        val ttwid = online.ttwid
        val (lang, region) = TikTokWebcastClient.systemLocale()
        val wssUrl = TikTokWebcastClient.buildWssUrl(
            cdnHost = plan.host,
            roomId = roomId,
            language = lang,
            region = region,
            compress = plan.compress,
            heartbeatMs = TikTokWebcastClient.HEARTBEAT_INTERVAL_MS
        )
        val request = Request.Builder()
            .url(wssUrl)
            .header("Cookie", "ttwid=$ttwid")
            .header("User-Agent", plan.userAgent)
            .header("Origin", "https://www.tiktok.com")
            .header("Referer", "https://www.tiktok.com/")
            .header("Accept-Language", TikTokWebcastClient.acceptLanguage(lang, region))
            .header("Cache-Control", "no-cache")
            .build()

        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                handler.post {
                    if (isActive(gen) && socket === webSocket) {
                        val now = nowMs()
                        socketOpenedAtMs = now
                        lastDataMs = now
                        lastHeartbeatMs = now
                        sendBinary(webSocket, TikTokProtoCodec.buildHeartbeat(roomId))
                        sendBinary(webSocket, TikTokProtoCodec.buildEnterRoom(roomId))
                        handler.removeCallbacks(watchdog)
                        handler.postDelayed(watchdog, TikTokWebcastClient.WATCHDOG_TICK_MS)
                        notifyState(
                            LiveConnectionState.CONNECTED,
                            LiveStatusFormatter.connected(plan.username)
                        )
                    } else {
                        runCatching { webSocket.close(1000, REASON_STOPPED) }
                    }
                }
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (!isActive(gen) || socket !== webSocket) return
                lastDataMs = nowMs()
                val decoded = try {
                    TikTokProtoCodec.decodeServerFrame(bytes.toByteArray())
                } catch (_: Exception) {
                    return
                }
                decoded.ackFrame?.let { sendBinary(webSocket, it) }
                for (item in decoded.messages) {
                    when (item) {
                        TikTokProtoCodec.DecodedMessage.LiveEnded -> {
                            handler.post {
                                if (isActive(gen) && socket === webSocket) stopForNotLiveOnMain(gen)
                            }
                            return
                        }
                        is TikTokProtoCodec.DecodedMessage.Event -> {
                            val event = item.event
                            if (!deduplicator.accept(event.messageId)) continue
                            handler.post {
                                if (isActive(gen) && socket === webSocket) emitSafely(event)
                            }
                        }
                    }
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (isActive(gen) && socket === webSocket) {
                    lastDataMs = nowMs()
                }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                runCatching { webSocket.close(1000, null) }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                handleSocketTerminated(gen, webSocket, deviceBlocked = false, failure = false)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                val handshakeMsg = response?.header("Handshake-Msg").orEmpty()
                val deviceBlocked = handshakeMsg.equals("DEVICE_BLOCKED", ignoreCase = true)
                handleSocketTerminated(gen, webSocket, deviceBlocked = deviceBlocked, failure = true)
            }
        }
        socket = try {
            client.newWebSocket(request, listener)
        } catch (_: Exception) {
            null
        }
        if (socket == null) {
            handleSocketCreationFailure(gen)
        }
    }

    private fun handleSocketTerminated(
        gen: Int,
        webSocket: WebSocket,
        deviceBlocked: Boolean,
        failure: Boolean
    ) {
        handler.post {
            if (isActive(gen) && socket === webSocket) {
                socket = null
                handler.removeCallbacks(watchdog)
                attemptRunning = false
                val healthy = LiveSessionPolicy.isHealthySession(socketOpenedAtMs, nowMs())
                if (healthy) {
                    attempt = 0
                }
                rotateTransport(
                    clearRoom = !healthy && attempt >= 2,
                    clearTtwid = if (failure) deviceBlocked || !healthy else false
                )
                scheduleReconnect(gen, fastRetry = failure && deviceBlocked)
            }
        }
    }

    private fun handleSocketCreationFailure(gen: Int) {
        if (!isActive(gen)) return
        attemptRunning = false
        rotateTransport(clearRoom = false, clearTtwid = true)
        scheduleReconnect(gen, fastRetry = false)
    }

    private fun rotateTransport(clearRoom: Boolean, clearTtwid: Boolean) {
        cdnIndex = LiveSessionPolicy.nextCdnIndex(cdnIndex, TikTokWebcastClient.CDN_HOSTS.size)
        currentUserAgent = TikTokWebcastClient.randomUserAgent()
        if (clearTtwid) currentTtwid = null
        if (clearRoom) currentRoomId = ""
        if (LiveSessionPolicy.shouldFlipCompress(attempt)) compress = !compress
    }

    private fun stopForNotLiveOnMain(gen: Int) {
        if (!isActive(gen)) return
        generation.incrementAndGet()
        shutdownConnection(REASON_NOT_LIVE, LiveStatusFormatter.notLive())
    }

    private fun scheduleReconnect(gen: Int, fastRetry: Boolean) {
        if (!isActive(gen)) return
        val delay = if (fastRetry) {
            FAST_RETRY_MS
        } else {
            ReconnectPolicy.delayMs(attempt)
        }
        attempt += 1
        notifyState(LiveConnectionState.RECONNECTING, LiveStatusFormatter.reconnecting())
        handler.removeCallbacks(reconnect)
        handler.postDelayed(reconnect, delay)
    }

    private fun sendBinary(webSocket: WebSocket, payload: ByteArray) {
        if (payload.isEmpty()) return
        try {
            webSocket.send(payload.toByteString())
        } catch (_: Exception) {
            // The WebSocket failure callback schedules a reconnect.
        }
    }

    private fun registerNetwork() {
        if (networkRegistered) return
        try {
            val manager = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return
            manager.registerDefaultNetworkCallback(networkCallback)
            networkRegistered = true
        } catch (_: Exception) {
            networkRegistered = false
        }
    }

    private fun unregisterNetwork() {
        if (!networkRegistered) return
        try {
            val manager = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            manager?.unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
            // Callback may already be unregistered.
        }
        networkRegistered = false
    }

    private fun notifyState(state: LiveConnectionState, message: String?) {
        try {
            stateChanged(state, message)
        } catch (_: Exception) {
            // Listener errors must not break the connection lifecycle.
        }
    }

    private fun emitSafely(event: PulseEvent) {
        try {
            emit(event)
        } catch (_: Exception) {
            // Listener errors must not break event delivery.
        }
    }

    private fun nowMs(): Long = SystemClock.elapsedRealtime()

    /**
     * Connection timing constants.
     */
    companion object {
        private const val FAST_RETRY_MS = 2_000L
    }
}
