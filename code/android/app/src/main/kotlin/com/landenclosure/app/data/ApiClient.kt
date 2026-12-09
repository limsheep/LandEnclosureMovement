package com.landenclosure.app.data

import com.landenclosure.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(
    message: String,
    val code: String,
    val status: Int
) : IOException(message)

/**
 * `/v1` 传输层。所有请求带 Bearer 令牌；错误统一抛 [ApiException]，页面按 code 展示中文引导。
 */
class ApiClient(private val settings: SettingsStore) {

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        encodeDefaults = true
        isLenient = true
    }

    private val mediaJson = "application/json; charset=utf-8".toMediaType()

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val slowClient = client.newBuilder()
        .readTimeout(45, TimeUnit.SECONDS)
        .build()

    val jsonRef: Json get() = json

    private suspend fun call(
        method: String,
        path: String,
        body: String? = null,
        auth: Boolean = true,
        slow: Boolean = false
    ): String = withContext(Dispatchers.IO) {
        val url = settings.baseUrl.trimEnd('/') + path
        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("User-Agent", "LandEnclosureAndroid/${BuildConfig.VERSION_NAME}")
            .header("X-Client", "android")
        if (auth && settings.token.isNotBlank()) {
            builder.header("Authorization", "Bearer ${settings.token}")
        }
        val requestBody = body?.toRequestBody(mediaJson)
        builder.method(method, requestBody)
        val response = try {
            (if (slow) slowClient else client).newCall(builder.build()).execute()
        } catch (error: IOException) {
            throw ApiException("网络连接失败，请检查网络后重试", "NETWORK", 0)
        }
        response.use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                throw parseError(res.code, text)
            }
            text
        }
    }

    private fun parseError(status: Int, text: String): ApiException {
        return try {
            val root = json.parseToJsonElement(text).jsonObject
            val error = root["error"]?.jsonObject
            val code = error?.get("code")?.jsonPrimitive?.content ?: "HTTP_$status"
            val message = error?.get("message")?.jsonPrimitive?.content ?: "请求失败（$status）"
            ApiException(message, code, status)
        } catch (ignored: Exception) {
            ApiException("请求失败（$status）", "HTTP_$status", status)
        }
    }

    private inline fun <reified T> decode(text: String): T = json.decodeFromString(text)

    // ---- 认证 ----
    suspend fun devLogin(nickname: String?): AuthResponse {
        val payload = buildJsonObject { nickname?.let { put("nickname", it) } }
        return decode(call("POST", "/auth/dev", payload.toString(), auth = false))
    }

    /**
     * 华为账号登录：把 Account Kit 拿到的 idToken（和授权码）交给服务端校验。
     * 服务端配了 HUAWEI_CLIENT_SECRET 时会用 code 换 id_token；没配时直接验 idToken。
     */
    suspend fun loginHuawei(
        idToken: String,
        authorizationCode: String?,
        codeVerifier: String? = null,
        nickname: String?,
        avatarUrl: String?
    ): AuthResponse {
        val payload = buildJsonObject {
            put("code", authorizationCode ?: "")
            codeVerifier?.takeIf { it.isNotBlank() }?.let { put("codeVerifier", it) }
            put("idToken", idToken)
            nickname?.takeIf { it.isNotBlank() }?.let { put("nickname", it) }
            avatarUrl?.takeIf { it.isNotBlank() }?.let { put("avatarUrl", it) }
        }
        return decode(call("POST", "/auth/huawei", payload.toString(), auth = false))
    }

    suspend fun logout() {
        call("POST", "/auth/logout")
    }

    // ---- 我的 ----
    suspend fun me(): MeResponse = decode(call("GET", "/me"))

    suspend fun updateNickname(nickname: String): User {
        val payload = buildJsonObject { put("nickname", nickname) }
        return decode<User>(decode<JsonObject>(call("POST", "/me/nickname", payload.toString()))["user"].toString())
    }

    suspend fun uploadAvatar(base64: String, mimeType: String): User {
        val payload = buildJsonObject {
            put("data", base64)
            put("mimeType", mimeType)
        }
        return decode<User>(decode<JsonObject>(call("POST", "/me/avatar", payload.toString(), slow = true))["user"].toString())
    }

    suspend fun deleteAccount() {
        call("DELETE", "/me")
    }

    // ---- 运动 ----
    suspend fun createSession(sport: Sport): SessionSummary {
        val payload = buildJsonObject { put("sport", sport.wire) }
        return decode<SessionCreateResponse>(call("POST", "/sessions", payload.toString())).session
    }

    suspend fun listSessions(
        limit: Int = 20,
        before: String? = null,
        sport: Sport? = null
    ): SessionListResponse {
        val query = buildString {
            append("/sessions?limit=$limit")
            sport?.let { append("&sport=${it.wire}") }
            before?.let { append("&before=${java.net.URLEncoder.encode(it, "UTF-8")}") }
        }
        return decode(call("GET", query))
    }

    suspend fun sessionDetail(id: String): SessionDetailResponse =
        decode(call("GET", "/sessions/$id"))

    suspend fun appendPoints(sessionId: String, startSeq: Int, points: List<TrackPoint>): Int {
        val payload = buildJsonObject {
            put("startSeq", startSeq)
            put("points", json.encodeToJsonElement(points))
        }
        val response = decode<JsonObject>(call("POST", "/sessions/$sessionId/points", payload.toString()))
        return response["nextSeq"]?.jsonPrimitive?.content?.toIntOrNull() ?: (startSeq + points.size)
    }

    suspend fun pause(sessionId: String) {
        call("POST", "/sessions/$sessionId/pause")
    }

    suspend fun resume(sessionId: String) {
        call("POST", "/sessions/$sessionId/resume")
    }

    suspend fun finish(sessionId: String, endedAt: String, points: List<TrackPoint>): FinishResponse {
        val payload = buildJsonObject {
            put("endedAt", endedAt)
            put("points", json.encodeToJsonElement(points))
        }
        return decode(call("POST", "/sessions/$sessionId/finish", payload.toString(), slow = true))
    }

    suspend fun deleteSession(id: String) {
        call("DELETE", "/sessions/$id")
    }

    // ---- 领地 ----
    suspend fun territories(sport: Sport, bbox: List<Double>?, zoom: Int): TerritoryListResponse {
        val builder = StringBuilder("/territories?sport=${sport.wire}&zoom=$zoom")
        bbox?.let { builder.append("&bbox=${it.joinToString(",")}") }
        return decode(call("GET", builder.toString()))
    }

    suspend fun territory(id: String): Territory =
        decode<TerritoryEnvelope>(call("GET", "/territories/$id")).territory

    suspend fun rename(id: String, name: String): Territory {
        val payload = buildJsonObject { put("name", name) }
        return decode<TerritoryEnvelope>(call("POST", "/territories/$id/name", payload.toString())).territory
    }

    suspend fun setEmblem(id: String, emblem: String): Territory {
        val payload = buildJsonObject { put("emblem", emblem) }
        return decode<TerritoryEnvelope>(call("POST", "/territories/$id/emblem", payload.toString())).territory
    }

    suspend fun abandon(id: String) {
        call("DELETE", "/territories/$id")
    }

    // ---- 账本 / 榜单 / 通知 ----
    suspend fun ledger(sport: Sport, limit: Int = 50): List<LedgerEntry> {
        val root = decode<JsonObject>(call("GET", "/ledger?sport=${sport.wire}&limit=$limit"))
        return json.decodeFromString(root["entries"].toString())
    }

    suspend fun leaderboard(sport: Sport, scope: String): LeaderboardResponse =
        decode(call("GET", "/leaderboard?sport=${sport.wire}&scope=$scope"))

    suspend fun notifications(limit: Int = 50): List<NotificationItem> {
        val root = decode<JsonObject>(call("GET", "/notifications?limit=$limit"))
        return json.decodeFromString(root["notifications"].toString())
    }

    suspend fun readAllNotifications() {
        call("POST", "/notifications/read-all")
    }

    suspend fun readNotification(id: String) {
        call("POST", "/notifications/$id/read")
    }

    // ---- 赛季 / 护照 / 悬赏 ----
    suspend fun passport(): PassportResponse = decode(call("GET", "/me/passport"))

    suspend fun season(sport: Sport): SeasonResponse = decode(call("GET", "/me/season?sport=${sport.wire}"))

    suspend fun bounties(sport: Sport): BountyResponse = decode(call("GET", "/me/bounties?sport=${sport.wire}"))

    suspend fun claimSeasonReward(sport: Sport, threshold: Int) {
        val payload = buildJsonObject {
            put("sport", sport.wire)
            put("threshold", threshold)
        }
        call("POST", "/me/season/reward", payload.toString())
    }

    suspend fun seasonLeaderboard(sport: Sport, scope: String): LeaderboardResponse =
        decode(call("GET", "/season/leaderboard?sport=${sport.wire}&scope=$scope"))

    suspend fun opponents(sport: Sport, bbox: List<Double>): OpponentResponse =
        decode(call("GET", "/opponents?sport=${sport.wire}&bbox=${bbox.joinToString(",")}"))

    suspend fun changes(sport: Sport, days: Int = 7): ChangeResponse =
        decode(call("GET", "/changes?sport=${sport.wire}&days=$days"))

    // ---- 反馈 / 版本 ----
    suspend fun feedback(): List<FeedbackItem> {
        val root = decode<JsonObject>(call("GET", "/me/feedback"))
        return json.decodeFromString(root["items"].toString())
    }

    suspend fun feedbackDetail(id: String): FeedbackItem {
        val root = decode<JsonObject>(call("GET", "/me/feedback/$id"))
        return json.decodeFromString(root["feedback"].toString())
    }

    suspend fun submitFeedback(
        type: String,
        category: String,
        content: String,
        images: List<FeedbackImagePayload> = emptyList(),
        logText: String? = null
    ): FeedbackItem {
        val payload = buildJsonObject {
            put("type", type)
            put("category", category)
            put("content", content)
            put("platform", "android")
            put("appVersion", BuildConfig.VERSION_NAME)
            put("versionCode", BuildConfig.VERSION_CODE)
            put("osVersion", "Android ${android.os.Build.VERSION.RELEASE}")
            put("deviceModel", "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}")
            if (!logText.isNullOrBlank()) {
                put("logText", logText.take(65536))
            }
            if (images.isNotEmpty()) {
                put("images", buildJsonArray {
                    images.forEach { image ->
                        add(buildJsonObject {
                            put("mimeType", image.mimeType)
                            put("data", image.data)
                        })
                    }
                })
            }
        }
        val root = decode<JsonObject>(call("POST", "/feedback", payload.toString()))
        return json.decodeFromString(root["feedback"].toString())
    }

    suspend fun version(): VersionInfo = decode(call("GET", "/version", auth = false))

    suspend fun health(): Boolean = runCatching { call("GET", "/health", auth = false) }.isSuccess
}
