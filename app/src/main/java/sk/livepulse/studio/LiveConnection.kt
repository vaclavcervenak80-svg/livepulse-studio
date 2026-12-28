package sk.livepulse.studio

import android.content.Context

private const val REASON_STOPPED = "stopped"
private const val REASON_RECONNECTING = "reconnecting"
private const val REASON_STALE = "stale"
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
    val username: String,
    val userAgent: String,
    val host: String,
    val compress: Boolean
)

private class ConnectionRuntime(
    val username: String,
    val transport: LiveConnectionTransport,
    val worker: LiveConnectionWorker,
    val reconnectToken: Any = Any(),
    val watchdogToken: Any = Any()
) {
    val deduplicator = MessageDeduplicator()
    @Volatile
    var socket: LiveSocket? = null
    @Volatile
    var socketToken: Any? = null
    var currentTracker: CallTracker? = null
    var userAgent = TikTokWebcastClient.randomUserAgent()
    var roomId = ""
    var ttwid: String? = null
    var cdnIndex = 0
    var compress = true
    var attempt = 0
    var attemptRunning = false
    var socketOpenedAtMs = 0L
    @Volatile
    var lastDataMs = 0L
    var lastHeartbeatMs = 0L
    @Volatile
    var stopped = false
    @Volatile
    var disposed = false
    var networkRegistration: LiveNetworkRegistration? = null
}

/**
 * Maintains the direct TikTok LIVE WebSocket connection with reconnects and watchdog handling.
 *
 * Every user-initiated connect creates a fresh transport (HTTP client), worker, deduplicator and
 * cookie/room state. Disconnect cancels in-flight calls, closes the socket, unregisters network
 * monitoring and releases all resources before the next connection is allowed to start.
 */
class LiveConnection internal constructor(
    private val environment: LiveConnectionEnvironment,
    private val emit: (PulseEvent) -> Unit,
    private val stateChanged: (LiveConnectionState, String?) -> Unit
) {
    constructor(
        context: Context,
        emit: (PulseEvent) -> Unit,
        stateChanged: (LiveConnectionState, String?) -> Unit
    ) : this(AndroidLiveConnectionEnvironment(context), emit, stateChanged)

    private val scheduler = environment.scheduler
    @Volatile
    private var runtime: ConnectionRuntime? = null

    /**
     * Requests a completely fresh LIVE connection for the given TikTok username.
     */
    fun connect(rawUsername: String) {
        runOnMain { connectOnMain(rawUsername) }
    }

    /**
     * Stops the active LIVE connection, releases its resources and notifies the offline state.
     */
    fun stop() {
        runOnMain { stopOnMain() }
    }

    /**
     * Stops the connection and releases all per-connection resources.
     */
    fun close() {
        runOnMain { stopOnMain() }
    }

    /**
     * Returns true while the connection is active or reconnecting.
     */
    fun isActive(): Boolean {
        val active = runtime ?: return false
        return !active.disposed && !active.stopped
    }

    private fun runOnMain(block: () -> Unit) {
        if (environment.isOnMainThread()) {
            runCatching { block() }
        } else {
            scheduler.post { runCatching { block() } }
        }
    }

    private fun connectOnMain(rawUsername: String) {
        val parsed = TikTokUsernameParser.parse(rawUsername)
        if (parsed == null) {
            disposeRuntime(runtime, REASON_STOPPED)
            notifyState(LiveConnectionState.ERROR, LiveStatusFormatter.invalidUsername())
            return
        }
        disposeRuntime(runtime, REASON_STOPPED)
        val fresh = ConnectionRuntime(
            username = parsed,
            transport = environment.createTransport(),
            worker = environment.createWorker()
        )
        runtime = fresh
        registerNetwork(fresh)
        notifyState(LiveConnectionState.CONNECTING, LiveStatusFormatter.connecting())
        beginConnectAttempt(fresh)
    }

    private fun stopOnMain() {
        disposeRuntime(runtime, REASON_STOPPED)
        notifyState(LiveConnectionState.OFFLINE, LiveStatusFormatter.offline())
    }

    private fun disposeRuntime(target: ConnectionRuntime?, reason: String) {
        if (target == null) return
        if (runtime === target) runtime = null
        target.stopped = true
        target.disposed = true
        scheduler.cancel(target.reconnectToken)
        scheduler.cancel(target.watchdogToken)
        target.currentTracker?.cancel()
        target.currentTracker = null
        val oldSocket = target.socket
        target.socket = null
        target.socketToken = null
        if (oldSocket != null) {
            oldSocket.close(1000, reason)
            oldSocket.cancel()
        }
        target.attemptRunning = false
        target.roomId = ""
        target.ttwid = null
        target.lastDataMs = 0L
        target.lastHeartbeatMs = 0L
        target.socketOpenedAtMs = 0L
        unregisterNetwork(target)
        runCatching { target.transport.close() }
        runCatching { target.worker.shutdownNow() }
    }

    private fun isActive(target: ConnectionRuntime): Boolean =
        runtime === target && !target.disposed && !target.stopped

    private fun isAttemptCancelled(target: ConnectionRuntime, tracker: CallTracker): Boolean =
        !isActive(target) || tracker.isCancelled()

    private fun beginConnectAttempt(target: ConnectionRuntime) {
        if (!isActive(target) || target.attemptRunning) return
        scheduler.cancel(target.reconnectToken)
        scheduler.cancel(target.watchdogToken)
        val oldSocket = target.socket
        target.socket = null
        target.socketToken = null
        if (oldSocket != null) {
            oldSocket.close(1000, REASON_RECONNECTING)
            oldSocket.cancel()
        }
        target.socketOpenedAtMs = 0L
        target.attemptRunning = true

        val initialStatus = if (target.attempt == 0) {
            LiveConnectionState.CONNECTING to LiveStatusFormatter.connecting()
        } else {
            LiveConnectionState.RECONNECTING to LiveStatusFormatter.reconnecting()
        }
        notifyState(initialStatus.first, initialStatus.second)

        val plan = AttemptPlan(
            username = target.username,
            userAgent = target.userAgent,
            host = TikTokWebcastClient.CDN_HOSTS[target.cdnIndex % TikTokWebcastClient.CDN_HOSTS.size],
            compress = target.compress
        )
        val knownRoomId = target.roomId
        val knownTtwid = target.ttwid
        val tracker = CallTracker()
        target.currentTracker?.cancel()
        target.currentTracker = tracker

        val task = {
            val outcome = try {
                resolveConnectionAttempt(target, plan, tracker, knownRoomId, knownTtwid)
            } catch (_: Exception) {
                AttemptOutcome.Error
            }
            scheduler.post { handleAttemptOutcome(target, plan, tracker, outcome) }
        }
        val accepted = try {
            target.worker.execute(task)
        } catch (_: Exception) {
            false
        }
        if (!accepted && isActive(target) && target.currentTracker === tracker) {
            target.currentTracker = null
            target.attemptRunning = false
            rotateTransport(target, clearRoom = true, clearTtwid = false)
            scheduleReconnect(target, fastRetry = false)
        }
    }

    private fun resolveConnectionAttempt(
        target: ConnectionRuntime,
        plan: AttemptPlan,
        tracker: CallTracker,
        knownRoomId: String,
        knownTtwid: String?
    ): AttemptOutcome {
        if (isAttemptCancelled(target, tracker)) return AttemptOutcome.Cancelled
        var roomId = knownRoomId
        var ttwid = knownTtwid

        if (roomId.isBlank()) {
            val resolution = target.transport.resolveRoom(
                username = plan.username,
                userAgent = plan.userAgent,
                isCancelled = { isAttemptCancelled(target, tracker) },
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

        if (isAttemptCancelled(target, tracker)) return AttemptOutcome.Cancelled

        if (ttwid.isNullOrBlank()) {
            ttwid = target.transport.fetchTtwid(
                userAgent = plan.userAgent,
                username = plan.username,
                isCancelled = { isAttemptCancelled(target, tracker) },
                callTracker = tracker
            )
        }

        if (isAttemptCancelled(target, tracker)) return AttemptOutcome.Cancelled
        if (ttwid.isNullOrBlank()) return AttemptOutcome.MissingTtwid
        return AttemptOutcome.Online(roomId, ttwid)
    }

    private fun handleAttemptOutcome(
        target: ConnectionRuntime,
        plan: AttemptPlan,
        tracker: CallTracker,
        outcome: AttemptOutcome
    ) {
        if (outcome is AttemptOutcome.Cancelled) {
            finishAttempt(target, tracker)
            return
        }
        if (!isActive(target) || target.currentTracker !== tracker) return
        when (outcome) {
            AttemptOutcome.NotLive -> {
                finishAttempt(target, tracker)
                stopForNotLiveOnMain(target)
            }
            AttemptOutcome.TransientError, AttemptOutcome.Error -> {
                finishAttempt(target, tracker)
                rotateTransport(target, clearRoom = true, clearTtwid = false)
                scheduleReconnect(target, fastRetry = false)
            }
            AttemptOutcome.MissingTtwid -> {
                finishAttempt(target, tracker)
                rotateTransport(target, clearRoom = false, clearTtwid = true)
                scheduleReconnect(target, fastRetry = false)
            }
            is AttemptOutcome.Online -> {
                finishAttempt(target, tracker)
                target.roomId = outcome.roomId
                target.ttwid = outcome.ttwid
                openWebSocket(target, plan, outcome)
            }
            AttemptOutcome.Cancelled -> finishAttempt(target, tracker)
        }
    }

    private fun finishAttempt(target: ConnectionRuntime, tracker: CallTracker) {
        if (target.currentTracker !== tracker) return
        target.currentTracker = null
        target.attemptRunning = false
    }

    private fun openWebSocket(
        target: ConnectionRuntime,
        plan: AttemptPlan,
        online: AttemptOutcome.Online
    ) {
        if (!isActive(target)) return
        target.socketOpenedAtMs = 0L
        val (lang, region) = TikTokWebcastClient.systemLocale()
        val wssUrl = TikTokWebcastClient.buildWssUrl(
            cdnHost = plan.host,
            roomId = online.roomId,
            language = lang,
            region = region,
            compress = plan.compress,
            heartbeatMs = TikTokWebcastClient.HEARTBEAT_INTERVAL_MS
        )
        val request = LiveSocketRequest(
            url = wssUrl,
            ttwid = online.ttwid,
            userAgent = plan.userAgent,
            acceptLanguage = TikTokWebcastClient.acceptLanguage(lang, region)
        )
        val token = Any()
        val callbacks = object : LiveSocketCallbacks {
            override fun onOpen() {
                scheduler.post { handleSocketOpen(target, token, online.roomId, plan.username) }
            }

            override fun onMessage(bytes: ByteArray) {
                handleSocketMessage(target, token, bytes)
            }

            override fun onTextMessage() {
                if (isActive(target) && target.socketToken === token) {
                    target.lastDataMs = scheduler.nowMs()
                }
            }

            override fun onClosed() {
                handleSocketTerminated(
                    target,
                    token,
                    deviceBlocked = false,
                    failure = false
                )
            }

            override fun onFailure(deviceBlocked: Boolean) {
                handleSocketTerminated(
                    target,
                    token,
                    deviceBlocked = deviceBlocked,
                    failure = true
                )
            }
        }
        target.socketToken = token
        val created = try {
            target.transport.openWebSocket(request, callbacks)
        } catch (_: Exception) {
            null
        }
        if (!isActive(target) || target.socketToken !== token) {
            created?.close(1000, REASON_STOPPED)
            created?.cancel()
            return
        }
        if (created == null) {
            target.socketToken = null
            handleSocketCreationFailure(target)
            return
        }
        target.socket = created
    }

    private fun handleSocketOpen(
        target: ConnectionRuntime,
        token: Any,
        roomId: String,
        username: String
    ) {
        if (!isActive(target) || target.socketToken !== token) return
        val activeSocket = target.socket ?: return
        val now = scheduler.nowMs()
        target.socketOpenedAtMs = now
        target.lastDataMs = now
        target.lastHeartbeatMs = now
        sendBinary(activeSocket, TikTokProtoCodec.buildHeartbeat(roomId))
        sendBinary(activeSocket, TikTokProtoCodec.buildEnterRoom(roomId))
        scheduleWatchdog(target)
        notifyState(LiveConnectionState.CONNECTED, LiveStatusFormatter.connected(username))
    }

    private fun handleSocketMessage(target: ConnectionRuntime, token: Any, bytes: ByteArray) {
        if (!isActive(target) || target.socketToken !== token) return
        val activeSocket = target.socket ?: return
        target.lastDataMs = scheduler.nowMs()
        val decoded = try {
            TikTokProtoCodec.decodeServerFrame(bytes)
        } catch (_: Exception) {
            return
        }
        decoded.ackFrame?.let { sendBinary(activeSocket, it) }
        for (item in decoded.messages) {
            when (item) {
                TikTokProtoCodec.DecodedMessage.LiveEnded -> {
                    scheduler.post {
                        if (isActive(target) && target.socketToken === token) stopForNotLiveOnMain(target)
                    }
                    return
                }
                is TikTokProtoCodec.DecodedMessage.Event -> {
                    val event = item.event
                    if (!target.deduplicator.accept(event.messageId)) continue
                    scheduler.post {
                        if (isActive(target) && target.socketToken === token) emitSafely(event)
                    }
                }
            }
        }
    }

    private fun handleSocketTerminated(
        target: ConnectionRuntime,
        token: Any,
        deviceBlocked: Boolean,
        failure: Boolean
    ) {
        scheduler.post {
            if (!isActive(target) || target.socketToken !== token) return@post
            target.socket = null
            target.socketToken = null
            scheduler.cancel(target.watchdogToken)
            target.attemptRunning = false
            val healthy = LiveSessionPolicy.isHealthySession(target.socketOpenedAtMs, scheduler.nowMs())
            if (healthy) {
                target.attempt = 0
            }
            rotateTransport(
                target,
                clearRoom = !healthy && target.attempt >= 2,
                clearTtwid = if (failure) deviceBlocked || !healthy else false
            )
            scheduleReconnect(target, fastRetry = failure && deviceBlocked)
        }
    }

    private fun handleSocketCreationFailure(target: ConnectionRuntime) {
        if (!isActive(target)) return
        target.attemptRunning = false
        target.socketOpenedAtMs = 0L
        rotateTransport(target, clearRoom = false, clearTtwid = true)
        scheduleReconnect(target, fastRetry = false)
    }

    private fun rotateTransport(target: ConnectionRuntime, clearRoom: Boolean, clearTtwid: Boolean) {
        target.cdnIndex = LiveSessionPolicy.nextCdnIndex(
            target.cdnIndex,
            TikTokWebcastClient.CDN_HOSTS.size
        )
        target.userAgent = TikTokWebcastClient.randomUserAgent()
        if (clearTtwid) target.ttwid = null
        if (clearRoom) target.roomId = ""
        if (LiveSessionPolicy.shouldFlipCompress(target.attempt)) target.compress = !target.compress
    }

    private fun stopForNotLiveOnMain(target: ConnectionRuntime) {
        if (!isActive(target)) return
        disposeRuntime(target, REASON_NOT_LIVE)
        notifyState(LiveConnectionState.OFFLINE, LiveStatusFormatter.notLive())
    }

    private fun scheduleReconnect(target: ConnectionRuntime, fastRetry: Boolean) {
        if (!isActive(target)) return
        val delay = if (fastRetry) {
            FAST_RETRY_MS
        } else {
            ReconnectPolicy.delayMs(target.attempt)
        }
        target.attempt += 1
        notifyState(LiveConnectionState.RECONNECTING, LiveStatusFormatter.reconnecting())
        scheduler.cancel(target.reconnectToken)
        scheduler.postDelayed(target.reconnectToken, delay) { beginConnectAttempt(target) }
    }

    private fun scheduleWatchdog(target: ConnectionRuntime) {
        scheduler.cancel(target.watchdogToken)
        scheduler.postDelayed(target.watchdogToken, TikTokWebcastClient.WATCHDOG_TICK_MS) {
            runWatchdog(target)
        }
    }

    private fun runWatchdog(target: ConnectionRuntime) {
        if (!isActive(target)) return
        val activeSocket = target.socket ?: return
        val now = scheduler.nowMs()
        when (
            LiveSessionPolicy.watchdogAction(
                nowMs = now,
                lastDataMs = target.lastDataMs,
                lastHeartbeatMs = target.lastHeartbeatMs,
                staleTimeoutMs = TikTokWebcastClient.STALE_TIMEOUT_MS,
                heartbeatIntervalMs = TikTokWebcastClient.HEARTBEAT_INTERVAL_MS
            )
        ) {
            WatchdogAction.RECONNECT -> {
                scheduler.cancel(target.watchdogToken)
                target.socket = null
                target.socketToken = null
                activeSocket.close(1000, REASON_STALE)
                activeSocket.cancel()
                rotateTransport(target, clearRoom = target.attempt >= 2, clearTtwid = false)
                scheduleReconnect(target, fastRetry = true)
            }
            WatchdogAction.HEARTBEAT -> {
                if (target.roomId.isNotBlank()) {
                    sendBinary(activeSocket, TikTokProtoCodec.buildHeartbeat(target.roomId))
                    target.lastHeartbeatMs = now
                }
                scheduleWatchdog(target)
            }
            WatchdogAction.NONE -> scheduleWatchdog(target)
        }
    }

    private fun sendBinary(webSocket: LiveSocket, payload: ByteArray) {
        if (payload.isEmpty()) return
        runCatching { webSocket.send(payload) }
    }

    private fun registerNetwork(target: ConnectionRuntime) {
        if (target.networkRegistration != null) return
        target.networkRegistration = environment.registerNetwork {
            scheduler.post {
                if (isActive(target) && target.socket == null && !target.attemptRunning) {
                    scheduler.cancel(target.reconnectToken)
                    beginConnectAttempt(target)
                }
            }
        }
    }

    private fun unregisterNetwork(target: ConnectionRuntime) {
        val registration = target.networkRegistration ?: return
        target.networkRegistration = null
        registration.unregister()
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

    /**
     * Connection timing constants.
     */
    companion object {
        private const val FAST_RETRY_MS = 2_000L
    }
}
