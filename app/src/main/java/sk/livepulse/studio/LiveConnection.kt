package sk.livepulse.studio

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit

data class LiveConfig(
    val connectorUrl: String = "",
    val username: String = ""
)

class LiveConnection(
    context: Context,
    private val emit: (PulseEvent) -> Unit,
    private val stateChanged: (LiveConnectionState, String?) -> Unit
) {
    private val appContext = context.applicationContext
    private val handler = Handler(Looper.getMainLooper())
    private val deduplicator = MessageDeduplicator()
    private val eventQueue = ArrayDeque<PulseEvent>(500)
    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()
    private var socket: WebSocket? = null
    private var stopped = true
    private var username = ""
    private var connectorUrl = ""
    private var apiKey = ""
    private var attempt = 0
    private var networkRegistered = false
    private val heartbeat = object : Runnable {
        override fun run() {
            socket?.send("""{"type":"ping","client":"LivePulse Studio"}""")
            handler.postDelayed(this, 20_000)
        }
    }
    private val reconnect = Runnable { if (!stopped) openSocket() }
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            if (!stopped && socket == null) scheduleReconnect(0)
        }
    }

    fun connect(username: String, connectorUrl: String, apiKey: String) {
        this.username = username.trim().trimStart('@')
        this.connectorUrl = connectorUrl.trim()
        this.apiKey = apiKey.trim()
        if (this.username.isBlank()) {
            stateChanged(LiveConnectionState.ERROR, "Zadaj TikTok @username.")
            return
        }
        if (this.connectorUrl.isBlank()) {
            stateChanged(LiveConnectionState.ERROR,
                "Nie je nastavený bezpečný konektorový endpoint. Naživo sa pripojíš až po jeho konfigurácii.")
            return
        }
        stopped = false
        deduplicator.accept("reset")
        registerNetwork()
        openSocket()
    }

    fun stop() {
        stopped = true
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(heartbeat)
        socket?.close(1000, "LivePulse zastavený")
        socket = null
        unregisterNetwork()
        eventQueue.clear()
        stateChanged(LiveConnectionState.OFFLINE, null)
    }

    private fun openSocket() {
        if (stopped) return
        handler.removeCallbacks(reconnect)
        handler.removeCallbacks(heartbeat)
        socket?.cancel()
        stateChanged(if (attempt > 0) LiveConnectionState.RECONNECTING else LiveConnectionState.CONNECTING,
            if (attempt > 0) "Obnovujem pripojenie (pokus ${attempt + 1})." else null)
        val wsUrl = toWebSocketUrl(connectorUrl, username)
        val builder = Request.Builder().url(wsUrl)
            .header("Origin", "https://www.tiktok.com")
            .header("User-Agent", "LivePulseStudio/1.1.0")
        if (apiKey.isNotBlank()) builder.header("Authorization", "Bearer $apiKey")
        socket = client.newWebSocket(builder.build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                attempt = 0
                socket = webSocket
                handler.post { stateChanged(LiveConnectionState.CONNECTED, null) }
                handler.post(heartbeat)
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (text.contains("\"type\":\"pong\"", ignoreCase = true) ||
                    text.contains("\"status\":\"pong\"", ignoreCase = true)) return
                val error = LiveEventParser.parseError(text)
                if (error != null) {
                    handler.post {
                        stateChanged(LiveConnectionState.ERROR, error.label)
                        scheduleReconnect(attempt)
                    }
                    return
                }
                val event = LiveEventParser.parse(text) ?: return
                if (!deduplicator.accept(event.messageId)) return
                handler.post {
                    if (eventQueue.size >= 500) eventQueue.removeFirst()
                    eventQueue.addLast(event)
                    emit(event)
                }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                socket = null
                handler.removeCallbacks(heartbeat)
                if (!stopped) scheduleReconnect(attempt)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                socket = null
                handler.removeCallbacks(heartbeat)
                if (!stopped) {
                    val code = response?.code
                    val error = if (code == 429) LiveErrorCode.RATE_LIMIT
                    else if (code == 401 || code == 403) LiveErrorCode.SIGNATURE
                    else LiveErrorCode.NETWORK
                    handler.post {
                        stateChanged(LiveConnectionState.RECONNECTING, error.label)
                        scheduleReconnect(attempt)
                    }
                }
            }
        })
    }

    private fun scheduleReconnect(previousAttempt: Int) {
        if (stopped) return
        attempt = previousAttempt + 1
        val delay = ReconnectPolicy.delayMs(previousAttempt)
        handler.removeCallbacks(reconnect)
        handler.postDelayed(reconnect, delay)
    }

    private fun toWebSocketUrl(base: String, username: String): String {
        val normalized = base.trim().replace(Regex("^http://"), "ws://").replace(Regex("^https://"), "wss://")
        val separator = if (normalized.contains("?")) "&" else "?"
        return if (normalized.contains("/stream") || normalized.endsWith("/ws")) {
            "$normalized${separator}username=$username"
        } else {
            "${normalized.trimEnd('/')}/ws?username=$username"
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
}
