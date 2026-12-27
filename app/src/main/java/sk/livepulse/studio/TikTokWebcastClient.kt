package sk.livepulse.studio

import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpCookie
import java.net.URLEncoder
import java.util.Locale
import java.util.TimeZone
import kotlin.random.Random

/**
 * Keyless direct TikTok LIVE resolver and WebSocket URL builder.
 *
 * Adapted from PirateTok/live-java (0BSD license, Copyright (C) 2026 Zmole Cristian) with
 * multi-route room discovery fallback and CDN rotation. No API keys, no signing server,
 * no connector backend, and no TikTok login required.
 */
object TikTokWebcastClient {
    private const val TAG = "LivePulseLive"

    private const val STATUS_USER_NOT_FOUND = 19881007L
    private const val STATUS_AGE_RESTRICTED = 4003110L
    private const val STATUS_PROFILE_PRIVATE = 10222L
    private const val STATUS_PROFILE_NOT_FOUND_1 = 10221L
    private const val STATUS_PROFILE_NOT_FOUND_2 = 10223L
    private const val LIVE_STATUS_ON_AIR = 2L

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
        isCancelled: () -> Boolean = { false }
    ): RoomResolution {
        val (lang, region) = systemLocale()
        val errors = mutableListOf<String>()

        if (!isCancelled()) {
            val apiResult = fetchViaApiLiveRoom(client, username, userAgent, lang, region)
            Log.d(TAG, "Route api-live/user/room for $username -> $apiResult")
            when (apiResult) {
                is RoomResolution.Online, RoomResolution.NotLive, RoomResolution.UserNotFound -> return apiResult
                is RoomResolution.TransientError -> errors.add("api-live:${apiResult.reason}")
            }
        }

        if (!isCancelled()) {
            val liveHtmlResult = fetchViaHtmlPage(
                client = client,
                url = "https://www.tiktok.com/@${urlEncode(username)}/live",
                routeName = "html-live",
                userAgent = userAgent,
                lang = lang,
                region = region
            )
            Log.d(TAG, "Route @user/live for $username -> $liveHtmlResult")
            when (liveHtmlResult) {
                is RoomResolution.Online -> return confirmIfNeeded(client, liveHtmlResult, userAgent, lang, region)
                RoomResolution.NotLive, RoomResolution.UserNotFound -> return liveHtmlResult
                is RoomResolution.TransientError -> errors.add("html-live:${liveHtmlResult.reason}")
            }
        }

        if (!isCancelled()) {
            val profileHtmlResult = fetchViaHtmlPage(
                client = client,
                url = "https://www.tiktok.com/@${urlEncode(username)}",
                routeName = "html-profile",
                userAgent = userAgent,
                lang = lang,
                region = region
            )
            Log.d(TAG, "Route @user for $username -> $profileHtmlResult")
            when (profileHtmlResult) {
                is RoomResolution.Online -> return confirmIfNeeded(client, profileHtmlResult, userAgent, lang, region)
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
        region: String
    ): RoomResolution {
        // html-live already checks explicit liveStatus when present; confirm html-profile candidates via room/info.
        if (candidate.route == "html-live") return candidate
        return when (checkRoomInfo(client, candidate.roomId, userAgent, lang, region, candidate.ttwid)) {
            RoomInfoCheck.NotLive -> RoomResolution.NotLive
            RoomInfoCheck.Online, RoomInfoCheck.Unknown -> candidate
        }
    }

    private fun fetchViaApiLiveRoom(
        client: OkHttpClient,
        username: String,
        userAgent: String,
        lang: String,
        region: String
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
        return try {
            client.newCall(req).execute().use { resp ->
                val ttwid = extractTtwidFromHeaders(resp.headers("Set-Cookie"))
                val body = resp.body?.string().orEmpty()
                if (resp.code == 403 || resp.code == 429) {
                    return RoomResolution.TransientError("http_${resp.code}")
                }
                if (!resp.isSuccessful && body.isBlank()) {
                    return RoomResolution.TransientError("http_${resp.code}")
                }
                parseApiLiveRoomJson(body, resp.code, ttwid)
            }
        } catch (ex: IOException) {
            RoomResolution.TransientError(ex.javaClass.simpleName)
        }
    }

    private fun fetchViaHtmlPage(
        client: OkHttpClient,
        url: String,
        routeName: String,
        userAgent: String,
        lang: String,
        region: String
    ): RoomResolution {
        val req = Request.Builder()
            .url(url)
            .header("User-Agent", userAgent)
            .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
            .header("Accept-Language", acceptLanguage(lang, region))
            .header("Referer", "https://www.tiktok.com/")
            .get()
            .build()
        return try {
            client.newCall(req).execute().use { resp ->
                val ttwid = extractTtwidFromHeaders(resp.headers("Set-Cookie"))
                val html = resp.body?.string().orEmpty()
                if (resp.code == 403 || resp.code == 429) {
                    return RoomResolution.TransientError("http_${resp.code}")
                }
                if (resp.code == 404) {
                    return RoomResolution.UserNotFound
                }
                parseSigiHtml(html, ttwid, routeName)
            }
        } catch (ex: IOException) {
            RoomResolution.TransientError(ex.javaClass.simpleName)
        }
    }

    private fun checkRoomInfo(
        client: OkHttpClient,
        roomId: String,
        userAgent: String,
        lang: String,
        region: String,
        ttwid: String?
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
        return try {
            client.newCall(builder.build()).execute().use { resp ->
                if (!resp.isSuccessful) return RoomInfoCheck.Unknown
                parseRoomInfoJson(resp.body?.string().orEmpty())
            }
        } catch (_: IOException) {
            RoomInfoCheck.Unknown
        }
    }

    fun fetchTtwid(
        client: OkHttpClient,
        userAgent: String,
        username: String = "",
        attempts: Int = TTWID_FETCH_ATTEMPTS,
        retryDelayMs: Long = TTWID_RETRY_DELAY_MS,
        isCancelled: () -> Boolean = { false }
    ): String? {
        val urls = buildList {
            add("https://www.tiktok.com/")
            if (username.isNotBlank()) {
                add("https://www.tiktok.com/@${urlEncode(username)}/live")
            }
        }
        val (lang, region) = systemLocale()
        for (attempt in 1..attempts.coerceAtLeast(1)) {
            if (isCancelled()) return null
            val target = urls[(attempt - 1) % urls.size]
            val req = Request.Builder()
                .url(target)
                .header("User-Agent", userAgent)
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Accept-Language", acceptLanguage(lang, region))
                .get()
                .build()
            try {
                client.newCall(req).execute().use { resp ->
                    val ttwid = extractTtwidFromHeaders(resp.headers("Set-Cookie"))
                    if (!ttwid.isNullOrBlank()) return ttwid
                    Log.d(TAG, "No ttwid cookie on attempt $attempt ($target, HTTP ${resp.code})")
                }
            } catch (ex: IOException) {
                Log.w(TAG, "ttwid fetch failed on attempt $attempt: ${ex.javaClass.simpleName}")
            }
            if (attempt < attempts && retryDelayMs > 0L && !isCancelled()) {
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
        val root = try {
            JSONObject(body)
        } catch (_: JSONException) {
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
        val roomId = user.optString("roomId", "").trim()
        if (roomId.isBlank() || roomId == "0") return RoomResolution.NotLive

        val liveStatus = liveRoom.optLong("status", -1L)
        val userStatus = user.optLong("status", -1L)
        if (liveStatus != LIVE_STATUS_ON_AIR && userStatus != LIVE_STATUS_ON_AIR) {
            return RoomResolution.NotLive
        }
        return RoomResolution.Online(
            roomId = roomId,
            anchorId = user.optString("id", "").trim(),
            ttwid = ttwid,
            route = "api-live/user/room"
        )
    }

    fun parseSigiHtml(
        html: String,
        ttwid: String? = null,
        routeName: String = "html"
    ): RoomResolution {
        val jsonBlob = extractSigiJson(html) ?: return RoomResolution.TransientError("missing_rehydration_json")
        val root = try {
            JSONObject(jsonBlob)
        } catch (_: JSONException) {
            return RoomResolution.TransientError("invalid_rehydration_json")
        }
        val scope = root.optJSONObject("__DEFAULT_SCOPE__")
            ?: return RoomResolution.TransientError("missing_default_scope")

        // Prefer live-detail when present (/@username/live).
        val liveDetail = scope.optJSONObject("webapp.live-detail")
        if (liveDetail != null) {
            val statusCode = liveDetail.optLong("statusCode", 0L)
            if (statusCode == STATUS_PROFILE_NOT_FOUND_1 || statusCode == STATUS_PROFILE_NOT_FOUND_2) {
                return RoomResolution.UserNotFound
            }
            val liveInfo = liveDetail.optJSONObject("liveRoomUserInfo")
            val userObj = liveInfo?.optJSONObject("user")
            val liveRoomObj = liveInfo?.optJSONObject("liveRoom")
            val roomId = (userObj?.optString("roomId", "").orEmpty())
                .ifBlank { liveRoomObj?.optString("roomId", "").orEmpty() }
                .trim()
            val status = liveRoomObj?.optLong("status", userObj?.optLong("status", -1L) ?: -1L) ?: -1L
            if (roomId.isBlank() || roomId == "0") return RoomResolution.NotLive
            if (status != -1L && status != LIVE_STATUS_ON_AIR) return RoomResolution.NotLive
            return RoomResolution.Online(
                roomId = roomId,
                anchorId = userObj?.optString("id", "").orEmpty().trim(),
                ttwid = ttwid,
                route = routeName
            )
        }

        val userDetail = scope.optJSONObject("webapp.user-detail")
            ?: return RoomResolution.TransientError("missing_user_detail")
        val statusCode = userDetail.optLong("statusCode", -1L)
        if (statusCode == STATUS_PROFILE_PRIVATE) return RoomResolution.NotLive
        if (statusCode == STATUS_PROFILE_NOT_FOUND_1 || statusCode == STATUS_PROFILE_NOT_FOUND_2) {
            return RoomResolution.UserNotFound
        }
        if (statusCode != 0L) return RoomResolution.TransientError("profile_status_$statusCode")
        val userInfo = userDetail.optJSONObject("userInfo")
            ?: return RoomResolution.TransientError("missing_user_info")
        val user = userInfo.optJSONObject("user")
            ?: return RoomResolution.TransientError("missing_user")
        val roomId = user.optString("roomId", "").trim()
        if (roomId.isBlank() || roomId == "0") return RoomResolution.NotLive
        return RoomResolution.Online(
            roomId = roomId,
            anchorId = user.optString("id", "").trim(),
            ttwid = ttwid,
            route = routeName
        )
    }

    internal fun parseRoomInfoJson(body: String): RoomInfoCheck {
        if (body.isBlank()) return RoomInfoCheck.Unknown
        val root = try {
            JSONObject(body)
        } catch (_: JSONException) {
            return RoomInfoCheck.Unknown
        }
        val statusCode = root.optLong("status_code", -1L)
        // Age-restricted rooms still stream events over WSS without login cookies.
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
        if (scriptEnd < 0) return null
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
            } catch (_: IllegalArgumentException) {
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
        val lastRtt = String.format(Locale.ROOT, "%.3f", lastRttMs)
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
            "heartbeat_duration" to heartbeatMs.toString(),
            "resp_content_type" to "protobuf",
            "did_rule" to "3"
        )
        return "wss://$cdnHost/webcast/im/ws_proxy/ws_reuse_supplement/?${encodeParams(params)}"
    }

    private fun encodeParams(params: Map<String, String>): String =
        params.entries.joinToString("&") { (k, v) -> "${urlEncode(k)}=${urlEncode(v)}" }

    private fun urlEncode(value: String): String = URLEncoder.encode(value, "UTF-8")
}
