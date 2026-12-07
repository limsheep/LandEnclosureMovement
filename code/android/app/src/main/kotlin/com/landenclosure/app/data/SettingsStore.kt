package com.landenclosure.app.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.landenclosure.app.BuildConfig
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

private val Context.settingsDataStore by preferencesDataStore(name = "land_settings")

enum class ThemeStyle(val label: String) {
    // 2.4 起只保留液态玻璃；旧安装里存下的 clay / system 会回落成 Glass。
    Glass("玻璃")
}

enum class ThemeMode(val label: String) {
    System("跟随系统"),
    Light("浅色"),
    Dark("深色")
}

/** 本机设置与登录令牌。API 与地图线程只读 volatile 字段，避免协程等待。 */
class SettingsStore(private val context: Context, scope: CoroutineScope) {

    private val data = context.settingsDataStore
    private val ready = CompletableDeferred<Unit>()

    @Volatile var token: String = ""
        private set
    @Volatile var baseUrl: String = BuildConfig.API_BASE
        private set

    val onboardingDone = MutableStateFlow(false)
    val themeStyle = MutableStateFlow(ThemeStyle.Glass)
    val themeMode = MutableStateFlow(ThemeMode.System)
    val mapLabels = MutableStateFlow(true)
    val haptics = MutableStateFlow(true)
    val reducedMotion = MutableStateFlow(false)
    val showChanges = MutableStateFlow(false)
    val cachedMe = MutableStateFlow<String?>(null)

    private val scopeRef = scope

    init {
        scope.launch {
            data.data.collect { prefs ->
                token = prefs[TOKEN] ?: ""
                baseUrl = prefs[BASE_URL]?.takeIf { it.isNotBlank() } ?: BuildConfig.API_BASE
                onboardingDone.value = prefs[ONBOARDING] ?: false
                themeStyle.value = prefs[THEME_STYLE]?.let { runCatching { ThemeStyle.valueOf(it) }.getOrNull() }
                    ?: ThemeStyle.Glass
                themeMode.value = prefs[THEME_MODE]?.let { runCatching { ThemeMode.valueOf(it) }.getOrNull() }
                    ?: ThemeMode.System
                mapLabels.value = prefs[MAP_LABELS] ?: true
                haptics.value = prefs[HAPTICS] ?: true
                reducedMotion.value = prefs[REDUCED_MOTION] ?: false
                showChanges.value = prefs[SHOW_CHANGES] ?: false
                cachedMe.value = prefs[CACHED_ME]
                ready.complete(Unit)
            }
        }
    }

    suspend fun awaitLoaded() {
        // 极端情况下 DataStore 读取失败也不能让启动画面卡死。
        withTimeoutOrNull(5_000) { ready.await() }
    }

    suspend fun setToken(value: String) {
        data.edit { it[TOKEN] = value }
    }

    suspend fun setBaseUrl(value: String) {
        data.edit { it[BASE_URL] = value.trimEnd('/') }
        baseUrl = value.trimEnd('/')
    }

    suspend fun setOnboardingDone(value: Boolean) {
        data.edit { it[ONBOARDING] = value }
    }

    suspend fun setThemeStyle(value: ThemeStyle) {
        data.edit { it[THEME_STYLE] = value.name }
    }

    suspend fun setThemeMode(value: ThemeMode) {
        data.edit { it[THEME_MODE] = value.name }
    }

    suspend fun setMapLabels(value: Boolean) {
        data.edit { it[MAP_LABELS] = value }
    }

    suspend fun setHaptics(value: Boolean) {
        data.edit { it[HAPTICS] = value }
    }

    suspend fun setReducedMotion(value: Boolean) {
        data.edit { it[REDUCED_MOTION] = value }
    }

    suspend fun setShowChanges(value: Boolean) {
        data.edit { it[SHOW_CHANGES] = value }
    }

    suspend fun setCachedMe(value: String?) {
        data.edit { prefs ->
            if (value == null) prefs.remove(CACHED_ME) else prefs[CACHED_ME] = value
        }
    }

    suspend fun clearSession() {
        data.edit {
            it.remove(TOKEN)
            it.remove(CACHED_ME)
        }
    }

    /** 读一次当前偏好，用于非 Compose 场景（例如主题初始化）。 */
    suspend fun snapshot(): Map<String, Any?> = data.data.first().let { prefs ->
        mapOf(
            "token" to prefs[TOKEN],
            "baseUrl" to prefs[BASE_URL],
            "onboarding" to prefs[ONBOARDING],
            "themeStyle" to prefs[THEME_STYLE],
            "themeMode" to prefs[THEME_MODE]
        )
    }

    companion object {
        private val TOKEN = stringPreferencesKey("auth.token")
        private val BASE_URL = stringPreferencesKey("api.baseUrl")
        private val ONBOARDING = booleanPreferencesKey("onboarding.done")
        private val THEME_STYLE = stringPreferencesKey("theme.style")
        private val THEME_MODE = stringPreferencesKey("theme.mode")
        private val MAP_LABELS = booleanPreferencesKey("map.labels")
        private val HAPTICS = booleanPreferencesKey("ui.haptics")
        private val REDUCED_MOTION = booleanPreferencesKey("ui.reducedMotion")
        private val SHOW_CHANGES = booleanPreferencesKey("map.changes")
        private val CACHED_ME = stringPreferencesKey("cache.me")
    }
}
