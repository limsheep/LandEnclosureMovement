package com.landenclosure.app.data

import com.landenclosure.app.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import java.time.Instant

sealed interface AuthState {
    data object Loading : AuthState
    data object LoggedOut : AuthState
    data object LoggedIn : AuthState
}

/** 结算页展示所需的一次结算快照。 */
data class SettlementDisplay(
    val response: FinishResponse,
    val points: List<GeoPoint>,
    val sport: Sport,
    val startedAtMs: Long,
    val endedAtMs: Long
)

/**
 * 全局只读状态。页面 collect StateFlow，服务层写；与 HarmonyOS 版 AppStore 结构一致。
 */
class AppState(
    val settings: SettingsStore,
    val api: ApiClient,
    private val scope: CoroutineScope
) {
    val auth = MutableStateFlow<AuthState>(AuthState.Loading)
    val me = MutableStateFlow<MeResponse?>(null)
    val offline = MutableStateFlow(false)
    val selectedSport = MutableStateFlow(Sport.Run)
    val territories = MutableStateFlow<List<Territory>>(emptyList())
    val territoriesTruncated = MutableStateFlow(false)
    val territoriesLoading = MutableStateFlow(false)
    val unread = MutableStateFlow(0)
    val notice = MutableStateFlow<String?>(null)
    val lastSettlement = MutableStateFlow<SettlementDisplay?>(null)
    val homeTab = MutableStateFlow(0)

    private var territoryJob: Job? = null
    private var lastBbox: List<Double>? = null
    private var lastZoom: Int = 0

    suspend fun bootstrap() {
        settings.awaitLoaded()
        if (settings.token.isBlank()) {
            auth.value = AuthState.LoggedOut
            return
        }
        refreshMe(initial = true)
    }

    suspend fun loginWith(nickname: String?) {
        val response = api.devLogin(nickname)
        settings.setToken(response.token)
        refreshMe(initial = true)
    }

    suspend fun loginWithHuawei(
        idToken: String,
        authorizationCode: String?,
        codeVerifier: String? = null,
        nickname: String?,
        avatarUrl: String?
    ) {
        val response = api.loginHuawei(idToken, authorizationCode, codeVerifier, nickname, avatarUrl)
        settings.setToken(response.token)
        refreshMe(initial = true)
    }

    /** 网页授权回调页深链带回的自有 token：直接落到本地并拉一次资料。 */
    suspend fun adoptToken(token: String) {
        settings.setToken(token)
        refreshMe(initial = true)
    }

    suspend fun refreshMe(initial: Boolean = false) {
        try {
            val fresh = api.me()
            me.value = fresh
            settings.setCachedMe(api.jsonRef.encodeToString(MeResponse.serializer(), fresh))
            offline.value = false
            auth.value = AuthState.LoggedIn
            refreshUnread()
        } catch (error: ApiException) {
            if (error.code == "UNAUTHORIZED") {
                settings.setToken("")
                settings.setCachedMe(null)
                auth.value = AuthState.LoggedOut
                return
            }
            if (initial) {
                val cached = settings.cachedMe.value
                if (cached != null) {
                    me.value = runCatching {
                        api.jsonRef.decodeFromString(MeResponse.serializer(), cached)
                    }.getOrNull()
                    offline.value = true
                    auth.value = AuthState.LoggedIn
                    return
                }
            }
            throw error
        }
    }

    suspend fun rename(nickname: String) {
        val user = api.updateNickname(nickname.trim())
        me.value = me.value?.copy(user = user) ?: MeResponse(user = user)
        persistMe()
    }

    suspend fun changeAvatar(base64: String, mimeType: String) {
        val user = api.uploadAvatar(base64, mimeType)
        me.value = me.value?.copy(user = user) ?: MeResponse(user = user)
        persistMe()
    }

    /** 改名与换头像后把资料写回本地缓存，冷启动离线也能看到自己的新样子。 */
    private suspend fun persistMe() {
        val current = me.value ?: return
        settings.setCachedMe(api.jsonRef.encodeToString(MeResponse.serializer(), current))
    }

    fun refreshUnread() {
        scope.launch {
            try {
                val items = api.notifications(limit = 50)
                unread.value = items.count { !it.read }
            } catch (ignored: Exception) {
            }
        }
    }

    fun layer(sport: Sport): LayerSummary = me.value?.layers?.of(sport) ?: LayerSummary(sport = sport.wire)

    fun selectSport(sport: Sport) {
        if (selectedSport.value != sport) {
            selectedSport.value = sport
            territories.value = emptyList()
            territoriesTruncated.value = false
        }
    }

    /** 地图停下后拉取当前视野；同一视野内不重复请求。 */
    fun requestTerritories(bbox: List<Double>, zoom: Int, force: Boolean = false) {
        val rounded = bbox.map { (it * 10000).toInt() / 10000.0 }
        if (!force && rounded == lastBbox && zoom == lastZoom) return
        lastBbox = rounded
        lastZoom = zoom
        territoryJob?.cancel()
        territoryJob = scope.launch {
            delay(350)
            territoriesLoading.value = true
            try {
                val response = api.territories(selectedSport.value, rounded, zoom)
                territories.value = response.territories
                territoriesTruncated.value = response.truncated
            } catch (ignored: Exception) {
            } finally {
                territoriesLoading.value = false
            }
        }
    }

    fun clearTerritories() {
        territoryJob?.cancel()
        territories.value = emptyList()
        lastBbox = null
        lastZoom = 0
    }

    fun say(message: String) {
        notice.value = message
    }

    fun consumeNotice() {
        notice.value = null
    }

    fun rememberSettlement(display: SettlementDisplay) {
        lastSettlement.value = display
    }

    fun clearSettlement() {
        lastSettlement.value = null
    }

    suspend fun logout() {
        runCatching { api.logout() }
        settings.setToken("")
        settings.setCachedMe(null)
        me.value = null
        unread.value = 0
        territories.value = emptyList()
        lastSettlement.value = null
        auth.value = AuthState.LoggedOut
    }

    suspend fun deleteAccount() {
        api.deleteAccount()
        runCatching { api.logout() }
        settings.setToken("")
        settings.setCachedMe(null)
        me.value = null
        auth.value = AuthState.LoggedOut
    }

    fun serverLabel(): String {
        val base = settings.baseUrl
        return base.replace("https://", "").replace("http://", "").substringBefore('/')
    }

    fun versionLabel(): String = BuildConfig.VERSION_NAME
}

/** ISO 8601 UTC，与 API 约定一致。 */
fun instantIso(epochMs: Long): String = Instant.ofEpochMilli(epochMs).toString()
