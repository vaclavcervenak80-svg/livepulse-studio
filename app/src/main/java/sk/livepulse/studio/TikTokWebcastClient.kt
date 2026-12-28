package sk.livepulse.studio

import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpCookie
import java.net.URLEncoder
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicReference
import kotlin.random.Random

private const val HEADER_USER_AGENT = "User-Agent"
private const val HEADER_REFERER = "Referer"
private const val HEADER_ACCEPT_LANGUAGE = "Accept-Language"
private const val HEADER_ACCEPT = "Accept"
private const val HEADER_COOKIE = "Cookie"
private const val HEADER_SET_COOKIE = "Set-Cookie"
private const val TIKTOK_HOME_URL = "https://www.tiktok.com/"
private const val TIKTOK_USER_URL = "https://www.tiktok.com/@"
private const val TIKTOK_LIVE_SUFFIX = "/live"
private const val TIKTOK_HTML_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
private const val TIKTOK_JSON_ACCEPT = "application/json, text/plain, */*"
private const val ERROR_NETWORK = "network"
private const val ERROR_BODY_TOO_LARGE = "body_too_large"
private const val ERROR_RESPONSE = "response_error"
private const val ERROR_HTTP_PREFIX = "http_"
private const val ROUTE_HTML_LIVE = "html-live"
private const val ROUTE_HTML_PROFILE = "html-profile"

private const val PARAM_AID = "aid"
private const val VALUE_AID = "1988"
private const val PARAM_APP_NAME = "app_name"
private const val VALUE_APP_NAME = "tiktok_web"
private const val PARAM_DEVICE_PLATFORM = "device_platform"
private const val VALUE_WEB = "web"
private const val VALUE_WEB_PC = "web_pc"
private const val PARAM_APP_LANGUAGE = "app_language"
private const val PARAM_BROWSER_LANGUAGE = "browser_language"
private const val PARAM_BROWSER_NAME = "browser_name"
private const val VALUE_MOZILLA = "Mozilla"
private const val PARAM_BROWSER_ONLINE = "browser_online"
private const val VALUE_TRUE = "true"
private const val VALUE_ONE = "1"
private const val ROOM_ID_NONE = "0"
private const val PARAM_BROWSER_PLATFORM = "browser_platform"
private const val VALUE_LINUX_X86 = "Linux x86_64"
private const val PARAM_COOKIE_ENABLED = "cookie_enabled"
private const val PARAM_SCREEN_HEIGHT = "screen_height"
private const val VALUE_SCREEN_HEIGHT = "1080"
private const val PARAM_SCREEN_WIDTH = "screen_width"
private const val VALUE_SCREEN_WIDTH = "1920"
private const val PARAM_TZ_NAME = "tz_name"
private const val PARAM_WEBCAST_LANGUAGE = "webcast_language"
private const val PARAM_ROOM_ID = "room_id"
private const val COOKIE_TTWID = "ttwid"

private const val KEY_STATUS_CODE = "statusCode"
private const val KEY_DATA = "data"
private const val KEY_USER = "user"
private const val KEY_LIVE_ROOM = "liveRoom"
private const val KEY_ROOM_ID = "roomId"
private const val KEY_STATUS = "status"
private const val KEY_ID = "id"

/**
 * Tracks the currently running OkHttp call so it can be cancelled across threads.
 */
class CallTracker {
    @Volatile
    private var cancelled = false
    private val activeCall = AtomicReference<Call?>(null)

    /** Stores the active call and cancels it immediately when already cancelled. */
    fun track(call: Call) {
        activeCall.set(call)
        if (cancelled) {
            activeCall.getAndSet(null)?.cancel()
        }
    }

    /** Clears the tracked call when it matches the given call. */
    fun clear(call: Call) {
        activeCall.compareAndSet(call, null)
    }

    /** Marks the tracker cancelled and cancels any active call. */
    fun cancel() {
        cancelled = true
        activeCall.getAndSet(null)?.cancel()
    }

    /** Returns true when cancellation has been requested. */
    fun isCancelled(): Boolean = cancelled
}

/**
 * Keyless direct TikTok LIVE resolver and WebSocket URL builder.
 *
 * Adapted from PirateTok/live-java (0BSD license, Copyright (C) 2026 Zmole Cristian) with
 * multi-route room discovery fallback and CDN rotation. Direct username-only access
 * without stored credentials or an account login.
 */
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

    /** Ordered TikTok WebSocket CDN hosts used for rotation. */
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

    /**
     * Result of resolving a TikTok username to a live room.
     */
    sealed interface RoomResolution {
        /** Resolved an active LIVE room. */
        data class Online(
            val roomId: String,
            val anchorId: String = "",
            val ttwid: String? = null,
            val route: String = ""
        ) : RoomResolution

        /** The user exists but is not currently live. */
        data object NotLive : RoomResolution

        /** The TikTok user does not exist. */
        data object UserNotFound : RoomResolution

        /** A retryable network or resolver failure occurred. */
        data class TransientError(val reason: String) : RoomResolution
    }

    /**
     * Result of checking webcast room info for a candidate room.
     */
    internal sealed interface RoomInfoCheck {
        /** Room info confirms the room is live. */
        data object Online : RoomInfoCheck

        /** Room info confirms the room is offline. */
        data object NotLive : RoomInfoCheck

        /** Room info could not confirm either state. */
        data object Unknown : RoomInfoCheck
    }

    /** Returns a randomized desktop browser user agent. */
    fun randomUserAgent(): String = USER_AGENTS[Random.nextInt(USER_AGENTS.size)]

    /** Returns the current system language and region with safe defaults. */
    fun systemLocale(): Pair<String, String> {
        val loc = Locale.getDefault()
        val lang = loc.language?.takeIf { it.length >= 2 }?.lowercase(Locale.ROOT) ?: "sk"
        val region = loc.country?.takeIf { it.length >= 2 }?.uppercase(Locale.ROOT) ?: "SK"
        return lang to region
    }

    /** Returns the current IANA timezone or the Bratislava fallback. */
    fun systemTimezone(): String =
        TimeZone.getDefault().id?.takeIf { it.isNotBlank() } ?: "Europe/Bratislava"

    /** Builds an Accept-Language header value from language and region. */
    fun acceptLanguage(lang: String, region: String): String = "$lang-$region,$lang;q=0.9"

    private fun browserLanguage(lang: String, region: String): String = "$lang-$region"

    private fun livePageUrl(username: String): String =
        "$TIKTOK_USER_URL${urlEncode(username)}$TIKTOK_LIVE_SUFFIX"

    private fun profilePageUrl(username: String): String = "$TIKTOK_USER_URL${urlEncode(username)}"

    private fun httpError(code: Int): String = "$ERROR_HTTP_PREFIX$code"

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
                url = livePageUrl(username),
                routeName = ROUTE_HTML_LIVE,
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
                url = profilePageUrl(username),
                routeName = ROUTE_HTML_PROFILE,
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
        if (candidate.route == ROUTE_HTML_LIVE) return candidate
        return when (checkRoomInfo(client, candidate.roomId, userAgent, lang, region, candidate.ttwid, callTracker)) {
            RoomInfoCheck.NotLive -> RoomResolution.NotLive
            RoomInfoCheck.Online, RoomInfoCheck.Unknown -> candidate
        }
    }

    private fun <T> withResponse(
        client: OkHttpClient,
        request: Request,
        callTracker: CallTracker?,
        fallback: T,
        block: (Response) -> T
    ): T {
        val call = client.newCall(request)
        callTracker?.track(call)
        return try {
            if (callTracker?.isCancelled() == true) {
                call.cancel()
                fallback
            } else {
                val response = call.execute()
                try {
                    block(response)
                } finally {
                    runCatching { response.close() }
                }
            }
        } catch (_: Exception) {
            fallback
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
            PARAM_AID to VALUE_AID,
            PARAM_APP_NAME to VALUE_APP_NAME,
            PARAM_DEVICE_PLATFORM to VALUE_WEB_PC,
            PARAM_APP_LANGUAGE to lang,
            PARAM_BROWSER_LANGUAGE to browserLanguage(lang, region),
            "region" to region,
            "user_is_login" to "false",
            "sourceType" to "54",
            "staleTime" to "600000",
            "uniqueId" to username
        )
        val url = "https://www.tiktok.com/api-live/user/room?${encodeParams(params)}"
        val req = Request.Builder()
            .url(url)
            .header(HEADER_USER_AGENT, userAgent)
            .header(HEADER_REFERER, TIKTOK_HOME_URL)
            .header(HEADER_ACCEPT, TIKTOK_JSON_ACCEPT)
            .header(HEADER_ACCEPT_LANGUAGE, acceptLanguage(lang, region))
            .get()
            .build()
        return withResponse(
            client,
            req,
            callTracker,
            RoomResolution.TransientError(ERROR_NETWORK)
        ) { resp ->
            try {
                val ttwid = extractTtwidFromHeaders(resp.headers(HEADER_SET_COOKIE))
                if (resp.code == 403 || resp.code == 429) {
                    return@withResponse RoomResolution.TransientError(httpError(resp.code))
                }
                val body = readLimitedBody(resp, MAX_JSON_BODY_BYTES)
                    ?: return@withResponse RoomResolution.TransientError(ERROR_BODY_TOO_LARGE)
                if (!resp.isSuccessful && body.isBlank()) {
                    return@withResponse RoomResolution.TransientError(httpError(resp.code))
                }
                parseApiLiveRoomJson(body, resp.code, ttwid)
            } catch (_: Exception) {
                RoomResolution.TransientError(ERROR_RESPONSE)
            }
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
            .header(HEADER_USER_AGENT, userAgent)
            .header(HEADER_ACCEPT, TIKTOK_HTML_ACCEPT)
            .header(HEADER_ACCEPT_LANGUAGE, acceptLanguage(lang, region))
            .header(HEADER_REFERER, TIKTOK_HOME_URL)
            .get()
            .build()
        return withResponse(
            client,
            req,
            callTracker,
            RoomResolution.TransientError(ERROR_NETWORK)
        ) { resp ->
            try {
                val ttwid = extractTtwidFromHeaders(resp.headers(HEADER_SET_COOKIE))
                if (resp.code == 403 || resp.code == 429) {
                    return@withResponse RoomResolution.TransientError(httpError(resp.code))
                }
                if (resp.code == 404) {
                    return@withResponse RoomResolution.UserNotFound
                }
                val html = readLimitedBody(resp, MAX_HTML_BODY_BYTES)
                    ?: return@withResponse RoomResolution.TransientError(ERROR_BODY_TOO_LARGE)
                parseSigiHtml(html, ttwid, routeName)
            } catch (_: Exception) {
                RoomResolution.TransientError(ERROR_RESPONSE)
            }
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
            PARAM_AID to VALUE_AID,
            PARAM_APP_NAME to VALUE_APP_NAME,
            PARAM_DEVICE_PLATFORM to VALUE_WEB_PC,
            PARAM_APP_LANGUAGE to lang,
            PARAM_BROWSER_LANGUAGE to browserLanguage(lang, region),
            PARAM_BROWSER_NAME to VALUE_MOZILLA,
            PARAM_BROWSER_ONLINE to VALUE_TRUE,
            PARAM_BROWSER_PLATFORM to VALUE_LINUX_X86,
            PARAM_COOKIE_ENABLED to VALUE_TRUE,
            PARAM_SCREEN_HEIGHT to VALUE_SCREEN_HEIGHT,
            PARAM_SCREEN_WIDTH to VALUE_SCREEN_WIDTH,
            PARAM_TZ_NAME to systemTimezone(),
            PARAM_WEBCAST_LANGUAGE to lang,
            PARAM_ROOM_ID to roomId
        )
        val url = "https://webcast.tiktok.com/webcast/room/info/?${encodeParams(params)}"
        val builder = Request.Builder()
            .url(url)
            .header(HEADER_USER_AGENT, userAgent)
            .header(HEADER_REFERER, TIKTOK_HOME_URL)
            .header(HEADER_ACCEPT_LANGUAGE, acceptLanguage(lang, region))
            .get()
        if (!ttwid.isNullOrBlank()) {
            builder.header(HEADER_COOKIE, "$COOKIE_TTWID=$ttwid")
        }
        return withResponse(
            client,
            builder.build(),
            callTracker,
            RoomInfoCheck.Unknown
        ) { resp ->
            try {
                if (!resp.isSuccessful) return@withResponse RoomInfoCheck.Unknown
                val body = readLimitedBody(resp, MAX_JSON_BODY_BYTES)
                    ?: return@withResponse RoomInfoCheck.Unknown
                parseRoomInfoJson(body)
            } catch (_: Exception) {
                RoomInfoCheck.Unknown
            }
        }
    }

    /**
     * Fetches a TikTok `ttwid` cookie using rotating home and live URLs.
     */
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
            add(TIKTOK_HOME_URL)
            if (username.isNotBlank()) {
                add(livePageUrl(username))
            }
        }
        val (lang, region) = systemLocale()
        val totalAttempts = attempts.coerceAtLeast(1)
        for (attempt in 1..totalAttempts) {
            if (isCancelled() || callTracker?.isCancelled() == true) return null
            val target = urls[(attempt - 1) % urls.size]
            val req = Request.Builder()
                .url(target)
                .header(HEADER_USER_AGENT, userAgent)
                .header(HEADER_ACCEPT, TIKTOK_HTML_ACCEPT)
                .header(HEADER_ACCEPT_LANGUAGE, acceptLanguage(lang, region))
                .get()
                .build()
            val ttwid = withResponse<String?>(client, req, callTracker, null) { resp ->
                extractTtwidFromHeaders(resp.headers(HEADER_SET_COOKIE))
            }
            if (!ttwid.isNullOrBlank()) return ttwid
            val cancelledForRetry = isCancelled() || callTracker?.isCancelled() == true
            if (shouldWaitBeforeRetry(attempt, totalAttempts, retryDelayMs, cancelledForRetry)) {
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

    private fun shouldWaitBeforeRetry(
        attempt: Int,
        totalAttempts: Int,
        retryDelayMs: Long,
        cancelled: Boolean
    ): Boolean {
        if (cancelled) return false
        if (retryDelayMs <= 0L) return false
        return attempt < totalAttempts
    }

    /**
     * Parses the public API live-room JSON response into a room resolution.
     */
    fun parseApiLiveRoomJson(body: String, httpStatus: Int, ttwid: String? = null): RoomResolution {
        if (body.isBlank()) return RoomResolution.TransientError("empty_http_$httpStatus")
        if (body.length > MAX_JSON_BODY_BYTES) return RoomResolution.TransientError(ERROR_BODY_TOO_LARGE)
        val root = try {
            JSONObject(body)
        } catch (_: Exception) {
            return RoomResolution.TransientError("non_json_http_$httpStatus")
        }
        val statusCode = root.optLong(KEY_STATUS_CODE, Long.MIN_VALUE)
        if (statusCode == STATUS_USER_NOT_FOUND) return RoomResolution.UserNotFound
        if (statusCode != 0L) {
            return if (statusCode == Long.MIN_VALUE) {
                RoomResolution.TransientError("missing_status_code")
            } else {
                RoomResolution.TransientError("api_status_$statusCode")
            }
        }
        val data = root.optJSONObject(KEY_DATA) ?: return RoomResolution.TransientError("missing_data")
        val user = data.optJSONObject(KEY_USER) ?: JSONObject()
        val liveRoom = data.optJSONObject(KEY_LIVE_ROOM) ?: JSONObject()
        val roomId = safeText(user, KEY_ROOM_ID)
        if (roomId.isBlank() || roomId == ROOM_ID_NONE) return RoomResolution.NotLive

        val liveStatus = liveRoom.optLong(KEY_STATUS, -1L)
        val userStatus = user.optLong(KEY_STATUS, -1L)
        if (liveStatus != LIVE_STATUS_ON_AIR && userStatus != LIVE_STATUS_ON_AIR) {
            return RoomResolution.NotLive
        }
        return RoomResolution.Online(
            roomId = roomId,
            anchorId = safeText(user, KEY_ID),
            ttwid = ttwid,
            route = "api-live/user/room"
        )
    }

    /**
     * Parses TikTok page HTML rehydration JSON for live or profile room data.
     */
    fun parseSigiHtml(
        html: String,
        ttwid: String? = null,
        routeName: String = "html"
    ): RoomResolution {
        if (html.isBlank()) return RoomResolution.TransientError("empty_html")
        if (html.length > MAX_HTML_BODY_BYTES) return RoomResolution.TransientError(ERROR_BODY_TOO_LARGE)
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
            val statusCode = liveDetail.optLong(KEY_STATUS_CODE, 0L)
            if (statusCode == STATUS_PROFILE_NOT_FOUND_1 || statusCode == STATUS_PROFILE_NOT_FOUND_2 ||
                statusCode == STATUS_USER_NOT_FOUND) {
                return RoomResolution.UserNotFound
            }
            val liveInfo = liveDetail.optJSONObject("liveRoomUserInfo")
            val userObj = liveInfo?.optJSONObject(KEY_USER)
            val liveRoomObj = liveInfo?.optJSONObject(KEY_LIVE_ROOM)
            val roomId = safeText(userObj, KEY_ROOM_ID).ifBlank { safeText(liveRoomObj, KEY_ROOM_ID) }
            val status = liveRoomObj?.optLong(KEY_STATUS, userObj?.optLong(KEY_STATUS, -1L) ?: -1L) ?: -1L
            if (roomId.isBlank() || roomId == ROOM_ID_NONE) return RoomResolution.NotLive
            if (status != -1L && status != LIVE_STATUS_ON_AIR) return RoomResolution.NotLive
            return RoomResolution.Online(
                roomId = roomId,
                anchorId = safeText(userObj, KEY_ID),
                ttwid = ttwid,
                route = routeName
            )
        }

        val userDetail = scope.optJSONObject("webapp.user-detail")
            ?: return RoomResolution.TransientError("missing_user_detail")
        val statusCode = userDetail.optLong(KEY_STATUS_CODE, -1L)
        if (statusCode == STATUS_PROFILE_PRIVATE) return RoomResolution.NotLive
        if (statusCode == STATUS_PROFILE_NOT_FOUND_1 || statusCode == STATUS_PROFILE_NOT_FOUND_2 ||
            statusCode == STATUS_USER_NOT_FOUND) {
            return RoomResolution.UserNotFound
        }
        if (statusCode != 0L) return RoomResolution.TransientError("profile_status_$statusCode")
        val userInfo = userDetail.optJSONObject("userInfo")
            ?: return RoomResolution.TransientError("missing_user_info")
        val user = userInfo.optJSONObject(KEY_USER)
            ?: return RoomResolution.TransientError("missing_user")
        val roomId = safeText(user, KEY_ROOM_ID)
        if (roomId.isBlank() || roomId == ROOM_ID_NONE) return RoomResolution.NotLive
        return RoomResolution.Online(
            roomId = roomId,
            anchorId = safeText(user, KEY_ID),
            ttwid = ttwid,
            route = routeName
        )
    }

    /**
     * Parses webcast room-info JSON into an online, offline or unknown result.
     */
    internal fun parseRoomInfoJson(body: String): RoomInfoCheck {
        if (body.isBlank() || body.length > MAX_JSON_BODY_BYTES) return RoomInfoCheck.Unknown
        val root = try {
            JSONObject(body)
        } catch (_: Exception) {
            return RoomInfoCheck.Unknown
        }
        val statusCode = root.optLong("status_code", root.optLong(KEY_STATUS_CODE, -1L))
        if (statusCode == STATUS_AGE_RESTRICTED) return RoomInfoCheck.Online
        if (statusCode != 0L) return RoomInfoCheck.Unknown
        val data = root.optJSONObject(KEY_DATA) ?: return RoomInfoCheck.Unknown
        val roomStatus = data.optLong(KEY_STATUS, -1L)
        return when (roomStatus) {
            LIVE_STATUS_ON_AIR -> RoomInfoCheck.Online
            4L -> RoomInfoCheck.NotLive
            else -> RoomInfoCheck.Unknown
        }
    }

    /**
     * Extracts the rehydration JSON payload from a TikTok HTML page.
     */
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

    /**
     * Extracts a non-blank `ttwid` cookie value from Set-Cookie headers.
     */
    fun extractTtwidFromHeaders(setCookieHeaders: List<String>): String? {
        for (header in setCookieHeaders) {
            try {
                for (cookie in HttpCookie.parse(header)) {
                    if (cookie.name == COOKIE_TTWID && !cookie.value.isNullOrBlank()) {
                        return cookie.value
                    }
                }
            } catch (_: Exception) {
                val match = Regex("(?:^|;\\s*)$COOKIE_TTWID=([^;\\s]+)").find(header)
                if (match != null) return match.groupValues[1]
            }
        }
        return null
    }

    /**
     * Builds the TikTok WebSocket URL for a room and CDN host.
     */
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
            PARAM_DEVICE_PLATFORM to VALUE_WEB,
            PARAM_COOKIE_ENABLED to VALUE_TRUE,
            PARAM_SCREEN_WIDTH to VALUE_SCREEN_WIDTH,
            PARAM_SCREEN_HEIGHT to VALUE_SCREEN_HEIGHT,
            PARAM_BROWSER_LANGUAGE to browserLanguage(language, region),
            PARAM_BROWSER_PLATFORM to VALUE_LINUX_X86,
            PARAM_BROWSER_NAME to VALUE_MOZILLA,
            "browser_version" to "5.0 (X11)",
            PARAM_BROWSER_ONLINE to VALUE_TRUE,
            PARAM_TZ_NAME to timezone,
            PARAM_APP_NAME to VALUE_APP_NAME,
            "sup_ws_ds_opt" to VALUE_ONE,
            "update_version_code" to "2.0.0",
            "compress" to if (compress) "gzip" else "",
            PARAM_WEBCAST_LANGUAGE to language,
            "ws_direct" to VALUE_ONE,
            PARAM_AID to VALUE_AID,
            "live_id" to "12",
            PARAM_APP_LANGUAGE to language,
            "client_enter" to VALUE_ONE,
            PARAM_ROOM_ID to roomId,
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
            val complete = body.byteStream().use { input ->
                copyLimitedStream(input, out, ByteArray(READ_BUFFER_BYTES), maxBytes)
            }
            if (complete) out.toString(Charsets.UTF_8.name()) else null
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

private fun copyLimitedStream(
    input: InputStream,
    out: ByteArrayOutputStream,
    buffer: ByteArray,
    maxBytes: Int
): Boolean {
    var total = 0
    while (true) {
        val read = input.read(buffer)
        if (read < 0) return true
        if (read == 0) continue
        total += read
        if (total > maxBytes) return false
        out.write(buffer, 0, read)
    }
}
