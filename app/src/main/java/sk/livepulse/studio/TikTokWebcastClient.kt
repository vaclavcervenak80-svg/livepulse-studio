package sk.livepulse.studio

import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpCookie
import java.net.URLEncoder
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicReference
import kotlin.random.Random

/**
 * Keyless direct TikTok LIVE resolver and WebSocket URL builder.
 *
 * Adapted from PirateTok/live-java (0BSD license, Copyright (C) 2026 Zmole Cristian) with
 * multi-route room discovery fallback and CDN rotation. Direct username-only access
 * without stored credentials or an account login.
 */
class CallTracker {
    @Volatile
    private var cancelled = false
    private val activeCall = AtomicReference<Call?>(null)

    fun track(call: Call) {
        activeCall.set(call)
        if (cancelled) {
            activeCall.getAndSet(null)?.cancel()
        }
    }

    fun clear(call: Call) {
        activeCall.compareAndSet(call, null)
    }

    fun cancel() {
        cancelled = true
        activeCall.getAndSet(null)?.cancel()
    }

    fun isCancelled(): Boolean = cancelled
}

object TikTokWebcastClient {
    private const val STATUS_USER_NOT_FOUND = 19881007L
    private const val STATUS_AGE_RESTRICTED = 4003110L
    private const val STATUS_PROFILE_PRIVATE = 10222L
    private const val STATUS_PROFILE_NOT_FOUND_1 = 10221L
    private const val STATUS_PROFILE_NOT_FOUND_2 = 10223L
    private const val LIVE_STATUS_ON_AIR = 2L
    private const val MAX_JSON_BODY_BYTES = 512 * 1024
    private const val MAX_HTML_BODY_BYTES = 2 * 1024 * 1024
    private const val READ_BUFFER_BYTES = 8192

    private const val SIGI_MARKER = "id=\"__UNIVERSAL_DATA_FOR_REHYDRATION__\""
    const val TTWID_FETCH_ATTEMPTS = 8
    const val TTWID_RETRY_DELAY_MS = 750L
    const val HEARTBEAT_INTERVAL_MS = 10_000L
    const val STALE_TIMEOUT_MS = 60_000L
    const val WATCHDOG_TICK_MS = 5_000L

    val CDN_HOSTS = listOf(
        "webcast-ws.eu.tiktok.com",
        "webcast-ws.tiktok.com",
        "webcast-ws.us.tiktok.com"
    )

    private val USER_AGENTS = listOf(
        "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:138.0) Gecko/20100101 Firefox/138.0",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:139.0) Gecko/20100101 Firefox/139.0",
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )

    sealed interface RoomResolution {
        data class Online(
            val roomId: String,
            val anchorId: String = "",
            val ttwid: String? = null,
            val route: String = ""
        ) : RoomResolution

        data object NotLive : RoomResolution
        data object UserNotFound : RoomResolution
        data class TransientError(val reason: String) : RoomResolution
    }

    internal sealed interface RoomInfoCheck {
        data object Online : RoomInfoCheck
        data object NotLive : RoomInfoCheck
        data object Unknown : RoomInfoCheck
    }

    fun randomUserAgent(): String = USER_AGENTS[Random.nextInt(USER_AGENTS.size)]

    fun systemLocale(): Pair<String, String> {
        val loc = Locale.getDefault()
        val lang = loc.language?.takeIf { it.length >= 2 }?.lowercase(Locale.ROOT) ?: "sk"
        val region = loc.country?.takeIf { it.length >= 2 }?.uppercase(Locale.ROOT) ?: "SK"
        return lang to region
    }

    fun systemTimezone(): String =
        TimeZone.getDefault().id?.takeIf { it.isNotBlank() } ?: "Europe/Bratislava"

    fun acceptLanguage(lang: String, region: String): String = "$lang-$region,$lang;q=0.9"

    /**
     * Resolves a TikTok username to an active live room ID trying multiple keyless routes:
     * 1. Public JSON API (`/api-live/user/room`)
     * 2. Live page HTML rehydration JSON (`/@username/live`)
     * 3. Profile page HTML rehydration JSON (`/@username`) + optional `webcast/room/info` check
     */
    fun resolveRoom(
        client: OkHttpClient,
        username: String,
        userAgent: String,
        isCancelled: () -> Boolean = { false },
        callTracker: CallTracker? = null
    ): RoomResolution {
        val (lang, region) = systemLocale()
        val errors = mutableListOf<String>()
        val cancelled = { isCancelled() || callTracker?.isCancelled() == true }

        if (!cancelled()) {
            val apiResult = fetchViaApiLiveRoom(client, username, userAgent, lang, region, callTracker)
            when (apiResult) {
                is RoomResolution.Online, RoomResolution.NotLive, RoomResolution.UserNotFound -> return apiResult
                is RoomResolution.TransientError -> errors.add("api-live:${apiResult.reason}")
            }
        }

        if (!cancelled()) {
            val liveHtmlResult = fetchViaHtmlPage(
                client = client,
                url = "https://www.tiktok.com/@${urlEncode(username)}/live",
                routeName = "html-live",
                userAgent = userAgent,
                lang = lang,
                region = region,
                callTracker = callTracker
            )
            when (liveHtmlResult) {
                is RoomResolution.Online -> return confirmIfNeeded(client, liveHtmlResult, userAgent, lang, region, callTracker)
                RoomResolution.NotLive, RoomResolution.UserNotFound -> return liveHtmlResult
                is RoomResolution.TransientError -> errors.add("html-live:${liveHtmlResult.reason}")
            }
        }

        if (!cancelled()) {
            val profileHtmlResult = fetchViaHtmlPage(
                client = client,
                url = "https://www.tiktok.com/@${urlEncode(username)}",
                routeName = "html-profile",
                userAgent = userAgent,
                lang = lang,
                region = region,
                callTracker = callTracker
            )
            when (profileHtmlResult) {
                is RoomResolution.Online -> return confirmIfNeeded(client, profileHtmlResult, userAgent, lang, region, callTracker)
                RoomResolution.NotLive, RoomResolution.UserNotFound -> return profileHtmlResult
                is RoomResolution.TransientError -> errors.add("html-profile:${profileHtmlResult.reason}")
            }
        }

        return RoomResolution.TransientError(errors.joinToString("; ").ifBlank { "cancelled" })
    }

    private fun confirmIfNeeded(
        client: OkHttpClient,
        candidate: RoomResolution.Online,
        userAgent: String,
        lang: String,
        region: String,
        callTracker: CallTracker?
    ): RoomResolution {
        if (candidate.route == "html-live") return candidate
        return when (checkRoomInfo(client, candidate.roomId, userAgent, lang, region, candidate.ttwid, callTracker)) {
            RoomInfoCheck.NotLive -> RoomResolution.NotLive
            RoomInfoCheck.Online, RoomInfoCheck.Unknown -> candidate
        }
    }

    private fun executeRequest(
        client: OkHttpClient,
        request: Request,
        callTracker: CallTracker?
    ): Response? {
        val call = client.newCall(request)
        callTracker?.track(call)
        return try {
            if (callTracker?.isCancelled() == true) {
                call.cancel()
                null
            } else {
                call.execute()
            }
        } catch (_: Exception) {
            null
        } finally {
            callTracker?.clear(call)
        }
    }

    private fun fetchViaApiLiveRoom(
        client: OkHttpClient,
        username: String,
        userAgent: String,
        lang: String,
        region: String,
        callTracker: CallTracker?
    ): RoomResolution {
        val params = linkedMapOf(
            "aid" to "1988",
            "app_name" to "tiktok_web",
            "device_platform" to "web_pc",
            "app_language" to lang,
            "browser_language" to "$lang-$region",
            "region" to region,
            "user_is_login" to "false",
            "sourceType" to "54",
            "staleTime" to "600000",
            "uniqueId" to username
        )
        val url = "https://www.tiktok.com/api-live/user/room?${encodeParams(params)}"
        val req = Request.Builder()
            .url(url)
            .header("User-Agent", userAgent)
            .header("Referer", "https://www.tiktok.com/")
            .header("Accept", "application/json, text/plain, */*")
            .header("Accept-Language", acceptLanguage(lang, region))
            .get()
            .build()
        val response = executeRequest(client, req, callTracker) ?: return RoomResolution.TransientError("network")
        return try {
            response.use { resp ->
                val ttwid = extractTtwidFromHeaders(resp.headers("Set-Cookie"))
                if (resp.code == 403 || resp.code == 429) {
                    return RoomResolution.TransientError("http_${resp.code}")
                }
                val body = readLimitedBody(resp, MAX_JSON_BODY_BYTES)
                    ?: return RoomResolution.TransientError("body_too_large")
                if (!resp.isSuccessful && body.isBlank()) {
                    return RoomResolution.TransientError("http_${resp.code}")
                }
                parseApiLiveRoomJson(body, resp.code, ttwid)
            }
        } catch (_: Exception) {
            RoomResolution.TransientError("response_error")
        }
    }

    private fun fetchViaHtmlPage(
        client: OkHttpClient,
        url: String,
        routeName: String,
        userAgent: String,
        lang: String,
        region: String,
        callTracker: CallTracker?
    ): RoomResolution {
        val req = Request.Builder()
            .url(url)
            .header("User-Agent", userAgent)
            .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
            .header("Accept-Language", acceptLanguage(lang, region))
            .header("Referer", "https://www.tiktok.com/")
            .get()
            .build()
        val response = executeRequest(client, req, callTracker) ?: return RoomResolution.TransientError("network")
        return try {
            response.use { resp ->
                val ttwid = extractTtwidFromHeaders(resp.headers("Set-Cookie"))
                if (resp.code == 403 || resp.code == 429) {
                    return RoomResolution.TransientError("http_${resp.code}")
                }
                if (resp.code == 404) {
                    return RoomResolution.UserNotFound
                }
                val html = readLimitedBody(resp, MAX_HTML_BODY_BYTES)
                    ?: return RoomResolution.TransientError("body_too_large")
                parseSigiHtml(html, ttwid, routeName)
            }
        } catch (_: Exception) {
            RoomResolution.TransientError("response_error")
        }
    }

    private fun checkRoomInfo(
        client: OkHttpClient,
        roomId: String,
        userAgent: String,
        lang: String,
        region: String,
        ttwid: String?,
        callTracker: CallTracker?
    ): RoomInfoCheck {
        val params = linkedMapOf(
            "aid" to "1988",
            "app_name" to "tiktok_web",
            "device_platform" to "web_pc",
            "app_language" to lang,
            "browser_language" to "$lang-$region",
            "browser_name" to "Mozilla",
            "browser_online" to "true",
            "browser_platform" to "Linux x86_64",
            "cookie_enabled" to "true",
            "screen_height" to "1080",
            "screen_width" to "1920",
            "tz_name" to systemTimezone(),
            "webcast_language" to lang,
            "room_id" to roomId
        )
        val url = "https://webcast.tiktok.com/webcast/room/info/?${encodeParams(params)}"
        val builder = Request.Builder()
            .url(url)
            .header("User-Agent", userAgent)
            .header("Referer", "https://www.tiktok.com/")
            .header("Accept-Language", acceptLanguage(lang, region))
            .get()
        if (!ttwid.isNullOrBlank()) {
            builder.header("Cookie", "ttwid=$ttwid")
        }
        val response = executeRequest(client, builder.build(), callTracker) ?: return RoomInfoCheck.Unknown
        return try {
            response.use { resp ->
                if (!resp.isSuccessful) return RoomInfoCheck.Unknown
                val body = readLimitedBody(resp, MAX_JSON_BODY_BYTES) ?: return RoomInfoCheck.Unknown
                parseRoomInfoJson(body)
            }
        } catch (_: Exception) {
            RoomInfoCheck.Unknown
        }
    }

    fun fetchTtwid(
        client: OkHttpClient,
        userAgent: String,
        username: String = "",
        attempts: Int = TTWID_FETCH_ATTEMPTS,
        retryDelayMs: Long = TTWID_RETRY_DELAY_MS,
        isCancelled: () -> Boolean = { false },
        callTracker: CallTracker? = null
    ): String? {
        val urls = buildList {
            add("https://www.tiktok.com/")
            if (username.isNotBlank()) {
                add("https://www.tiktok.com/@${urlEncode(username)}/live")
            }
        }
        val (lang, region) = systemLocale()
        val totalAttempts = attempts.coerceAtLeast(1)
        for (attempt in 1..totalAttempts) {
            if (isCancelled() || callTracker?.isCancelled() == true) return null
            val target = urls[(attempt - 1) % urls.size]
            val req = Request.Builder()
                .url(target)
                .header("User-Agent", userAgent)
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Accept-Language", acceptLanguage(lang, region))
                .get()
                .build()
            val response = executeRequest(client, req, callTracker)
            if (response != null) {
                response.use { resp ->
                    val ttwid = extractTtwidFromHeaders(resp.headers("Set-Cookie"))
                    if (!ttwid.isNullOrBlank()) return ttwid
                }
            }
            if (attempt < totalAttempts && retryDelayMs > 0L && !isCancelled() && callTracker?.isCancelled() != true) {
                try {
                    Thread.sleep(retryDelayMs)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    return null
                }
            }
        }
        return null
    }

    fun parseApiLiveRoomJson(body: String, httpStatus: Int, ttwid: String? = null): RoomResolution {
        if (body.isBlank()) return RoomResolution.TransientError("empty_http_$httpStatus")
        if (body.length > MAX_JSON_BODY_BYTES) return RoomResolution.TransientError("body_too_large")
        val root = try {
            JSONObject(body)
        } catch (_: Exception) {
            return RoomResolution.TransientError("non_json_http_$httpStatus")
        }
        val statusCode = root.optLong("statusCode", Long.MIN_VALUE)
        if (statusCode == STATUS_USER_NOT_FOUND) return RoomResolution.UserNotFound
        if (statusCode != 0L) {
            return if (statusCode == Long.MIN_VALUE) {
                RoomResolution.TransientError("missing_status_code")
            } else {
                RoomResolution.TransientError("api_status_$statusCode")
            }
        }
        val data = root.optJSONObject("data") ?: return RoomResolution.TransientError("missing_data")
        val user = data.optJSONObject("user") ?: JSONObject()
        val liveRoom = data.optJSONObject("liveRoom") ?: JSONObject()
        val roomId = safeText(user, "roomId")
        if (roomId.isBlank() || roomId == "0") return RoomResolution.NotLive

        val liveStatus = liveRoom.optLong("status", -1L)
        val userStatus = user.optLong("status", -1L)
        if (liveStatus != LIVE_STATUS_ON_AIR && userStatus != LIVE_STATUS_ON_AIR) {
            return RoomResolution.NotLive
        }
        return RoomResolution.Online(
            roomId = roomId,
            anchorId = safeText(user, "id"),
            ttwid = ttwid,
            route = "api-live/user/room"
        )
    }

    fun parseSigiHtml(
        html: String,
        ttwid: String? = null,
        routeName: String = "html"
    ): RoomResolution {
        if (html.isBlank()) return RoomResolution.TransientError("empty_html")
        if (html.length > MAX_HTML_BODY_BYTES) return RoomResolution.TransientError("body_too_large")
        val jsonBlob = extractSigiJson(html) ?: return RoomResolution.TransientError("missing_rehydration_json")
        val root = try {
            JSONObject(jsonBlob)
        } catch (_: Exception) {
            return RoomResolution.TransientError("invalid_rehydration_json")
        }
        val scope = root.optJSONObject("__DEFAULT_SCOPE__")
            ?: return RoomResolution.TransientError("missing_default_scope")

        val liveDetail = scope.optJSONObject("webapp.live-detail")
        if (liveDetail != null) {
            val statusCode = liveDetail.optLong("statusCode", 0L)
            if (statusCode == STATUS_PROFILE_NOT_FOUND_1 || statusCode == STATUS_PROFILE_NOT_FOUND_2 ||
                statusCode == STATUS_USER_NOT_FOUND) {
                return RoomResolution.UserNotFound
            }
            if (statusCode != 0L) return RoomResolution.TransientError("live_status_$statusCode")
            val liveInfo = liveDetail.optJSONObject("liveRoomUserInfo")
                ?: return RoomResolution.TransientError("missing_live_info")
            val userObj = liveInfo.optJSONObject("user")
            val liveRoomObj = liveInfo.optJSONObject("liveRoom")
            val roomId = safeText(userObj, "roomId").ifBlank { safeText(liveRoomObj, "roomId") }
            val status = liveRoomObj?.optLong("status", userObj?.optLong("status", -1L) ?: -1L) ?: -1L
            if (roomId.isBlank() || roomId == "0") return RoomResolution.NotLive
            if (status != -1L && status != LIVE_STATUS_ON_AIR) return RoomResolution.NotLive
            return RoomResolution.Online(
                roomId = roomId,
                anchorId = safeText(userObj, "id"),
                ttwid = ttwid,
                route = routeName
            )
        }

        val userDetail = scope.optJSONObject("webapp.user-detail")
            ?: return RoomResolution.TransientError("missing_user_detail")
        val statusCode = userDetail.optLong("statusCode", -1L)
        if (statusCode == STATUS_PROFILE_PRIVATE) return RoomResolution.NotLive
        if (statusCode == STATUS_PROFILE_NOT_FOUND_1 || statusCode == STATUS_PROFILE_NOT_FOUND_2 ||
            statusCode == STATUS_USER_NOT_FOUND) {
            return RoomResolution.UserNotFound
        }
        if (statusCode != 0L) return RoomResolution.TransientError("profile_status_$statusCode")
        val userInfo = userDetail.optJSONObject("userInfo")
            ?: return RoomResolution.TransientError("missing_user_info")
        val user = userInfo.optJSONObject("user")
            ?: return RoomResolution.TransientError("missing_user")
        val roomId = safeText(user, "roomId")
        if (roomId.isBlank() || roomId == "0") return RoomResolution.NotLive
        return RoomResolution.Online(
            roomId = roomId,
            anchorId = safeText(user, "id"),
            ttwid = ttwid,
            route = routeName
        )
    }

    internal fun parseRoomInfoJson(body: String): RoomInfoCheck {
        if (body.isBlank() || body.length > MAX_JSON_BODY_BYTES) return RoomInfoCheck.Unknown
        val root = try {
            JSONObject(body)
        } catch (_: Exception) {
            return RoomInfoCheck.Unknown
        }
        val statusCode = root.optLong("status_code", root.optLong("statusCode", -1L))
        if (statusCode == STATUS_AGE_RESTRICTED) return RoomInfoCheck.Online
        if (statusCode != 0L) return RoomInfoCheck.Unknown
        val data = root.optJSONObject("data") ?: return RoomInfoCheck.Unknown
        val roomStatus = data.optLong("status", -1L)
        return when (roomStatus) {
            LIVE_STATUS_ON_AIR -> RoomInfoCheck.Online
            4L -> RoomInfoCheck.NotLive
            else -> RoomInfoCheck.Unknown
        }
    }

    fun extractSigiJson(html: String): String? {
        val markerPos = html.indexOf(SIGI_MARKER)
        if (markerPos < 0) return null
        val gtPos = html.indexOf('>', markerPos)
        if (gtPos < 0) return null
        val jsonStart = gtPos + 1
        val scriptEnd = html.indexOf("</script>", jsonStart)
        if (scriptEnd < 0 || scriptEnd <= jsonStart) return null
        return html.substring(jsonStart, scriptEnd).takeIf { it.isNotBlank() }
    }

    fun extractTtwidFromHeaders(setCookieHeaders: List<String>): String? {
        for (header in setCookieHeaders) {
            try {
                for (cookie in HttpCookie.parse(header)) {
                    if (cookie.name == "ttwid" && !cookie.value.isNullOrBlank()) {
                        return cookie.value
                    }
                }
            } catch (_: Exception) {
                val match = Regex("(?:^|;\\s*)ttwid=([^;\\s]+)").find(header)
                if (match != null) return match.groupValues[1]
            }
        }
        return null
    }

    fun buildWssUrl(
        cdnHost: String,
        roomId: String,
        language: String = systemLocale().first,
        region: String = systemLocale().second,
        timezone: String = systemTimezone(),
        compress: Boolean = true,
        heartbeatMs: Long = HEARTBEAT_INTERVAL_MS,
        lastRttMs: Double = 100.0 + Random.nextDouble() * 100.0
    ): String {
        val safeRtt = if (lastRttMs.isFinite() && lastRttMs >= 0.0) lastRttMs else 100.0
        val lastRtt = String.format(Locale.ROOT, "%.3f", safeRtt)
        val safeHeartbeat = heartbeatMs.coerceIn(1000L, 120_000L)
        val params = linkedMapOf(
            "version_code" to "180800",
            "device_platform" to "web",
            "cookie_enabled" to "true",
            "screen_width" to "1920",
            "screen_height" to "1080",
            "browser_language" to "$language-$region",
            "browser_platform" to "Linux x86_64",
            "browser_name" to "Mozilla",
            "browser_version" to "5.0 (X11)",
            "browser_online" to "true",
            "tz_name" to timezone,
            "app_name" to "tiktok_web",
            "sup_ws_ds_opt" to "1",
            "update_version_code" to "2.0.0",
            "compress" to if (compress) "gzip" else "",
            "webcast_language" to language,
            "ws_direct" to "1",
            "aid" to "1988",
            "live_id" to "12",
            "app_language" to language,
            "client_enter" to "1",
            "room_id" to roomId,
            "identity" to "audience",
            "history_comment_count" to "6",
            "last_rtt" to lastRtt,
            "heartbeat_duration" to safeHeartbeat.toString(),
            "resp_content_type" to "protobuf",
            "did_rule" to "3"
        )
        return "wss://$cdnHost/webcast/im/ws_proxy/ws_reuse_supplement/?${encodeParams(params)}"
    }

    private fun readLimitedBody(response: Response, maxBytes: Int): String? {
        val body = response.body ?: return ""
        return try {
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(READ_BUFFER_BYTES)
            var total = 0
            body.byteStream().use { input ->
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    if (read == 0) continue
                    total += read
                    if (total > maxBytes) return null
                    out.write(buffer, 0, read)
                }
            }
            out.toString(Charsets.UTF_8.name())
        } catch (_: Exception) {
            null
        }
    }

    private fun safeText(obj: JSONObject?, key: String): String {
        if (obj == null) return ""
        val value = obj.opt(key)
        val text = when (value) {
            is String -> value
            is Number -> value.toString()
            else -> null
        }
        if (text.isNullOrBlank() || text.equals("null", ignoreCase = true)) return ""
        return text.trim()
    }

    private fun encodeParams(params: Map<String, String>): String =
        params.entries.joinToString("&") { (k, v) -> "${urlEncode(k)}=${urlEncode(v)}" }

    private fun urlEncode(value: String): String = try {
        URLEncoder.encode(value, "UTF-8")
    } catch (_: Exception) {
        ""
    }
}
