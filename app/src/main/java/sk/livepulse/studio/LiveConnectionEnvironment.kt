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

internal interface LiveConnectionScheduler {
    fun post(block: () -> Unit)
    fun postDelayed(token: Any, delayMs: Long, block: () -> Unit)
    fun cancel(token: Any)
    fun nowMs(): Long
}

internal interface LiveConnectionWorker {
    fun execute(task: () -> Unit): Boolean
    fun shutdownNow()
}

internal class LiveNetworkRegistration(private val unregisterAction: () -> Unit) {
    private var unregistered = false

    fun unregister() {
        if (unregistered) return
        unregistered = true
        runCatching { unregisterAction() }
    }
}

internal interface LiveConnectionEnvironment {
    val scheduler: LiveConnectionScheduler
    fun isOnMainThread(): Boolean
    fun createTransport(): LiveConnectionTransport
    fun createWorker(): LiveConnectionWorker
    fun registerNetwork(onAvailable: () -> Unit): LiveNetworkRegistration
}

internal data class LiveSocketRequest(
    val url: String,
    val ttwid: String,
    val userAgent: String,
    val acceptLanguage: String
)

internal interface LiveSocket {
    fun send(payload: ByteArray): Boolean
    fun close(code: Int, reason: String?)
    fun cancel()
}

internal interface LiveSocketCallbacks {
    fun onOpen()
    fun onMessage(bytes: ByteArray)
    fun onTextMessage()
    fun onClosed()
    fun onFailure(deviceBlocked: Boolean)
}

internal interface LiveConnectionTransport {
    fun resolveRoom(
        username: String,
        userAgent: String,
        isCancelled: () -> Boolean,
        callTracker: CallTracker
    ): TikTokWebcastClient.RoomResolution

    fun fetchTtwid(
        userAgent: String,
        username: String,
        isCancelled: () -> Boolean,
        callTracker: CallTracker
    ): String?

    fun openWebSocket(request: LiveSocketRequest, callbacks: LiveSocketCallbacks): LiveSocket?
    fun close()
}

internal class AndroidLiveConnectionEnvironment(context: Context) : LiveConnectionEnvironment {
    private val appContext = context.applicationContext ?: context
    private val handler = Handler(Looper.getMainLooper())

    override val scheduler: LiveConnectionScheduler = object : LiveConnectionScheduler {
        override fun post(block: () -> Unit) {
            handler.post { runCatching { block() } }
        }

        override fun postDelayed(token: Any, delayMs: Long, block: () -> Unit) {
            val due = SystemClock.uptimeMillis() + delayMs.coerceAtLeast(0L)
            handler.postAtTime({ runCatching { block() } }, token, due)
        }

        override fun cancel(token: Any) {
            handler.removeCallbacksAndMessages(token)
        }

        override fun nowMs(): Long = SystemClock.elapsedRealtime()
    }

    override fun isOnMainThread(): Boolean = Looper.myLooper() == Looper.getMainLooper()

    override fun createTransport(): LiveConnectionTransport = OkHttpLiveConnectionTransport()

    override fun createWorker(): LiveConnectionWorker = object : LiveConnectionWorker {
        private val executor = Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "livepulse-connect").apply { isDaemon = true }
        }

        override fun execute(task: () -> Unit): Boolean = try {
            executor.execute(task)
            true
        } catch (_: Exception) {
            false
        }

        override fun shutdownNow() {
            runCatching { executor.shutdownNow() }
        }
    }

    override fun registerNetwork(onAvailable: () -> Unit): LiveNetworkRegistration {
        val manager = try {
            appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        } catch (_: Exception) {
            null
        } ?: return LiveNetworkRegistration {}
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                onAvailable()
            }
        }
        return try {
            manager.registerDefaultNetworkCallback(callback)
            LiveNetworkRegistration { manager.unregisterNetworkCallback(callback) }
        } catch (_: Exception) {
            LiveNetworkRegistration {}
        }
    }
}

internal class OkHttpLiveConnectionTransport : LiveConnectionTransport {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    override fun resolveRoom(
        username: String,
        userAgent: String,
        isCancelled: () -> Boolean,
        callTracker: CallTracker
    ): TikTokWebcastClient.RoomResolution = TikTokWebcastClient.resolveRoom(
        client = client,
        username = username,
        userAgent = userAgent,
        isCancelled = isCancelled,
        callTracker = callTracker
    )

    override fun fetchTtwid(
        userAgent: String,
        username: String,
        isCancelled: () -> Boolean,
        callTracker: CallTracker
    ): String? = TikTokWebcastClient.fetchTtwid(
        client = client,
        userAgent = userAgent,
        username = username,
        isCancelled = isCancelled,
        callTracker = callTracker
    )

    override fun openWebSocket(request: LiveSocketRequest, callbacks: LiveSocketCallbacks): LiveSocket? {
        val httpRequest = Request.Builder()
            .url(request.url)
            .header("Cookie", "ttwid=${request.ttwid}")
            .header("User-Agent", request.userAgent)
            .header("Origin", "https://www.tiktok.com")
            .header("Referer", "https://www.tiktok.com/")
            .header("Accept-Language", request.acceptLanguage)
            .header("Cache-Control", "no-cache")
            .build()
        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                callbacks.onOpen()
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                callbacks.onMessage(bytes.toByteArray())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                callbacks.onTextMessage()
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                runCatching { webSocket.close(1000, null) }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                callbacks.onClosed()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                val handshakeMessage = try {
                    response?.header("Handshake-Msg").orEmpty()
                } finally {
                    runCatching { response?.close() }
                }
                callbacks.onFailure(handshakeMessage.equals("DEVICE_BLOCKED", ignoreCase = true))
            }
        }
        return try {
            val webSocket = client.newWebSocket(httpRequest, listener)
            object : LiveSocket {
                override fun send(payload: ByteArray): Boolean = try {
                    webSocket.send(payload.toByteString())
                } catch (_: Exception) {
                    false
                }

                override fun close(code: Int, reason: String?) {
                    runCatching { webSocket.close(code, reason) }
                }

                override fun cancel() {
                    runCatching { webSocket.cancel() }
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    override fun close() {
        runCatching { client.dispatcher.cancelAll() }
        runCatching { client.dispatcher.executorService.shutdown() }
        runCatching { client.connectionPool.evictAll() }
        runCatching { client.cache?.close() }
    }
}
