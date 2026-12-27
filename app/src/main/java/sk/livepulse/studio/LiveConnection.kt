package sk.livepulse.studio

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import android.util.Log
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

data class LiveConfig(
    val connectorUrl: String = "",
    val username: String = ""
)

class LiveConnection(
    context: Context,
    private val emit: (PulseEvent) -> Unit,
    private val stateChanged: (LiveConnectionState, String?) -> Unit
) {
    private val tag = "LivePulseLive"
    private val appContext = context.applicationContext
    private val handler = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "livepulse-connect").apply { isDaemon = true }
    }
    private val deduplicator = MessageDeduplicator()
    private val eventQueue = ArrayDeque<PulseEvent>(500)
    private val generation = AtomicInteger(0)

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    @Volatile private var stopped = true
    private var socket: WebSocket? = null
    private var username = ""
    private var currentRoomId = ""
    private var currentTtwid: String? = null
    private var currentUserAgent = TikTokWebcastClient.randomUserAgent()
    private var cdnIndex = 0
    private var compress = true
    private var attempt = 0
    private var socketOpenedAtMs = 0L
    private var lastDataMs = 0L
    private var lastHeartbeatMs = 0L
    private var networkRegistered = false

    private val watchdog = object : Runnable {
        override fun run() {
            if (stopped) return
            val activeSocket = socket ?: return
            val now = System.currentTimeMillis()
            if (now - lastDataMs > TikTokWebcastClient.STALE_TIMEOUT_MS) {
                Log.w(tag, "Watchdog: no data for ${now - lastDataMs}ms, reconnecting")
                activeSocket.close(1000, "stale")
                return
            }
            if (now - lastHeartbeatMs >= TikTokWebcastClient.HEARTBEAT_INTERVAL_MS && currentRoomId.isNotBlank()) {
                sendBinary(activeSocket, TikTokProtoCodec.buildHeartbeat(currentRoomId), "heartbeat")
                lastHeartbeatMs = now
            }
            handler.postDelayed(this, TikTokWebcastClient.WATCHDOG_TICK_MS)
        }
    }

    private val reconnect = Runnable {
        if (!stopped) beginConnectAttempt(generation.get())
    }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            handler.post {
                if (!stopped && socket == null) {
                    Log.d(tag, "Network available, reconnecting immediately")
                    handler.removeCallbacks(reconnect)
                    beginConnectAttempt(generation.get())
                }
            }
        }
    }

    fun connect(rawUsername: String) {
        val parsed = TikTokUsernameParser.parse(rawUsername)
        if (parsed == null) {
            stateChanged(LiveConnectionState.ERROR, LiveStatusFormatter.invalidUsername())
            return
        }
        val gen = generation.incrementAndGet()
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        socket?.cancel()
        socket = null

        username = parsed
        currentRoomId = ""
        currentTtwid = null
        currentUserAgent = TikTokWebcastClient.randomUserAgent()
        cdnIndex = 0
        compress = true
        attempt = 0
        stopped = false
        deduplicator.accept("reset:$gen")
        registerNetwork()

        stateChanged(LiveConnectionState.CONNECTING, LiveStatusFormatter.connecting())
        beginConnectAttempt(gen)
    }

    fun stop() {
        generation.incrementAndGet()
        stopped = true
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        socket?.close(1000, "stopped")
        socket = null
        currentRoomId = ""
        unregisterNetwork()
        eventQueue.clear()
        stateChanged(LiveConnectionState.OFFLINE, LiveStatusFormatter.offline())
    }

    private fun isActive(gen: Int): Boolean = !stopped && generation.get() == gen

    private fun beginConnectAttempt(gen: Int) {
        if (!isActive(gen)) return
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        socket?.cancel()
        socket = null

        val targetUser = username
        val initialStatus = if (attempt == 0) {
            LiveConnectionState.CONNECTING to LiveStatusFormatter.connecting()
        } else {
            LiveConnectionState.RECONNECTING to LiveStatusFormatter.reconnecting()
        }
        stateChanged(initialStatus.first, initialStatus.second)

        val knownRoomId = currentRoomId
        val knownTtwid = currentTtwid
        val ua = currentUserAgent
        val host = TikTokWebcastClient.CDN_HOSTS[cdnIndex % TikTokWebcastClient.CDN_HOSTS.size]
        val useCompress = compress

        worker.execute {
            if (!isActive(gen)) return@execute

            var roomId = knownRoomId
            var ttwid = knownTtwid

            if (roomId.isBlank()) {
                when (val resolution = TikTokWebcastClient.resolveRoom(client, targetUser, ua) { !isActive(gen) }) {
                    is TikTokWebcastClient.RoomResolution.Online -> {
                        roomId = resolution.roomId
                        if (ttwid.isNullOrBlank()) ttwid = resolution.ttwid
                        Log.i(tag, "Resolved @$targetUser -> roomId=$roomId via ${resolution.route}")
                    }
                    TikTokWebcastClient.RoomResolution.NotLive,
                    TikTokWebcastClient.RoomResolution.UserNotFound -> {
                        Log.i(tag, "User @$targetUser is not live ($resolution)")
                        handler.post {
                            if (!isActive(gen)) return@post
                            stopForNotLive(gen)
                        }
                        return@execute
                    }
                    is TikTokWebcastClient.RoomResolution.TransientError -> {
                        Log.w(tag, "Room resolve failed for @$targetUser: ${resolution.reason}")
                        handler.post {
                            if (!isActive(gen)) return@post
                            rotateTransport(clearRoom = true, clearTtwid = false)
                            scheduleReconnect(gen, fastRetry = false)
                        }
                        return@execute
                    }
                }
            }

            if (!isActive(gen)) return@execute

            if (ttwid.isNullOrBlank()) {
                ttwid = TikTokWebcastClient.fetchTtwid(
                    client = client,
                    userAgent = ua,
                    username = targetUser,
                    isCancelled = { !isActive(gen) }
                )
            }

            if (!isActive(gen)) return@execute

            if (ttwid.isNullOrBlank()) {
                Log.w(tag, "Unable to obtain anonymous session cookie for @$targetUser")
                handler.post {
                    if (!isActive(gen)) return@post
                    rotateTransport(clearRoom = false, clearTtwid = true)
                    scheduleReconnect(gen, fastRetry = false)
                }
                return@execute
            }

            val resolvedRoomId = roomId
            val resolvedTtwid = ttwid
            handler.post {
                if (!isActive(gen)) return@post
                currentRoomId = resolvedRoomId
                currentTtwid = resolvedTtwid
                openWebSocket(gen, targetUser, resolvedRoomId, resolvedTtwid, ua, host, useCompress)
            }
        }
    }

    private fun openWebSocket(
        gen: Int,
        targetUser: String,
        roomId: String,
        ttwid: String,
        userAgent: String,
        cdnHost: String,
        useCompress: Boolean
    ) {
        if (!isActive(gen)) return
        val (lang, region) = TikTokWebcastClient.systemLocale()
        val wssUrl = TikTokWebcastClient.buildWssUrl(
            cdnHost = cdnHost,
            roomId = roomId,
            language = lang,
            region = region,
            compress = useCompress,
            heartbeatMs = TikTokWebcastClient.HEARTBEAT_INTERVAL_MS
        )
        Log.d(tag, "Opening WSS host=$cdnHost roomId=$roomId compress=$useCompress attempt=${attempt + 1}")
        val request = Request.Builder()
            .url(wssUrl)
            .header("Cookie", "ttwid=$ttwid")
            .header("User-Agent", userAgent)
            .header("Origin", "https://www.tiktok.com")
            .header("Referer", "https://www.tiktok.com/")
            .header("Accept-Language", TikTokWebcastClient.acceptLanguage(lang, region))
            .header("Cache-Control", "no-cache")
            .build()

        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (!isActive(gen)) {
                    webSocket.close(1000, "stopped")
                    return
                }
                val now = System.currentTimeMillis()
                socket = webSocket
                socketOpenedAtMs = now
                lastDataMs = now
                lastHeartbeatMs = now
                sendBinary(webSocket, TikTokProtoCodec.buildHeartbeat(roomId), "open-heartbeat")
                sendBinary(webSocket, TikTokProtoCodec.buildEnterRoom(roomId), "enter-room")
                handler.post {
                    if (!isActive(gen)) return@post
                    handler.removeCallbacks(watchdog)
                    handler.postDelayed(watchdog, TikTokWebcastClient.WATCHDOG_TICK_MS)
                    stateChanged(LiveConnectionState.CONNECTED, LiveStatusFormatter.connected(targetUser))
                }
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (!isActive(gen)) return
                lastDataMs = System.currentTimeMillis()
                val decoded = try {
                    TikTokProtoCodec.decodeServerFrame(bytes.toByteArray())
                } catch (ex: Exception) {
                    Log.w(tag, "Failed to decode frame: ${ex.javaClass.simpleName}: ${ex.message}")
                    return
                }
                decoded.ackFrame?.let { sendBinary(webSocket, it, "ack") }
                for (item in decoded.messages) {
                    when (item) {
                        TikTokProtoCodec.DecodedMessage.LiveEnded -> {
                            Log.i(tag, "Received LIVE_ENDED for @$targetUser")
                            handler.post {
                                if (!isActive(gen)) return@post
                                stopForNotLive(gen)
                            }
                            return
                        }
                        is TikTokProtoCodec.DecodedMessage.Event -> {
                            val event = item.event
                            if (!deduplicator.accept(event.messageId)) continue
                            handler.post {
                                if (!isActive(gen)) return@post
                                if (eventQueue.size >= 500) eventQueue.removeFirst()
                                eventQueue.addLast(event)
                                emit(event)
                            }
                        }
                    }
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (!isActive(gen)) return
                lastDataMs = System.currentTimeMillis()
                Log.d(tag, "Ignoring unexpected text frame (${text.length} chars)")
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                Log.d(tag, "WSS closing code=$code reason=$reason")
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                Log.d(tag, "WSS closed code=$code reason=$reason")
                handler.post {
                    if (!isActive(gen) || socket !== webSocket) return@post
                    socket = null
                    handler.removeCallbacks(watchdog)
                    val healthy = isHealthySession()
                    if (healthy) {
                        attempt = 0
                    } else {
                        rotateTransport(clearRoom = attempt >= 2, clearTtwid = false)
                    }
                    scheduleReconnect(gen, fastRetry = false)
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                val handshakeMsg = response?.header("Handshake-Msg").orEmpty()
                val deviceBlocked = handshakeMsg.equals("DEVICE_BLOCKED", ignoreCase = true)
                Log.w(
                    tag,
                    "WSS failure http=${response?.code} handshakeMsg=$handshakeMsg error=${t.javaClass.simpleName}: ${t.message}"
                )
                handler.post {
                    if (!isActive(gen) || socket !== webSocket) return@post
                    socket = null
                    handler.removeCallbacks(watchdog)
                    val healthy = isHealthySession()
                    if (healthy) {
                        attempt = 0
                    }
                    rotateTransport(
                        clearRoom = !healthy && attempt >= 2,
                        clearTtwid = deviceBlocked || !healthy
                    )
                    scheduleReconnect(gen, fastRetry = deviceBlocked)
                }
            }
        })
    }

    private fun isHealthySession(): Boolean =
        socketOpenedAtMs > 0L && (System.currentTimeMillis() - socketOpenedAtMs) >= HEALTHY_SESSION_MS

    private fun rotateTransport(clearRoom: Boolean, clearTtwid: Boolean) {
        cdnIndex = (cdnIndex + 1) % TikTokWebcastClient.CDN_HOSTS.size
        currentUserAgent = TikTokWebcastClient.randomUserAgent()
        if (clearTtwid) currentTtwid = null
        if (clearRoom) currentRoomId = ""
        if (attempt >= 1) compress = !compress
    }

    private fun stopForNotLive(gen: Int) {
        if (!isActive(gen)) return
        generation.incrementAndGet()
        stopped = true
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(watchdog)
        socket?.close(1000, "not live")
        socket = null
        currentRoomId = ""
        unregisterNetwork()
        stateChanged(LiveConnectionState.OFFLINE, LiveStatusFormatter.notLive())
    }

    private fun scheduleReconnect(gen: Int, fastRetry: Boolean) {
        if (!isActive(gen)) return
        val delay = if (fastRetry) {
            2_000L
        } else {
            ReconnectPolicy.delayMs(attempt).coerceAtMost(30_500L)
        }
        attempt += 1
        stateChanged(LiveConnectionState.RECONNECTING, LiveStatusFormatter.reconnecting())
        handler.removeCallbacks(reconnect)
        handler.postDelayed(reconnect, delay)
        Log.d(tag, "Scheduled reconnect attempt=$attempt in ${delay}ms (next host=${TikTokWebcastClient.CDN_HOSTS[cdnIndex]})")
    }

    private fun sendBinary(webSocket: WebSocket, payload: ByteArray, context: String) {
        if (payload.isEmpty()) return
        val ok = webSocket.send(payload.toByteString())
        if (!ok) {
            Log.d(tag, "sendBinary($context) queued=false")
        }
    }

    private fun registerNetwork() {
        if (networkRegistered) return
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        cm.registerDefaultNetworkCallback(networkCallback)
        networkRegistered = true
    }

    private fun unregisterNetwork() {
        if (!networkRegistered) return
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        try {
            cm.unregisterNetworkCallback(networkCallback)
        } catch (_: IllegalArgumentException) {
        }
        networkRegistered = false
    }

    companion object {
        private const val HEALTHY_SESSION_MS = 30_000L
    }
}
