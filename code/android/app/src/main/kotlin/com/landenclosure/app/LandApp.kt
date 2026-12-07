package com.landenclosure.app

import android.app.Application
import com.landenclosure.app.data.ApiClient
import com.landenclosure.app.data.AppState
import com.landenclosure.app.data.LocationEngine
import com.landenclosure.app.data.SettingsStore
import com.landenclosure.app.data.WorkoutEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class LandApp : Application() {

    lateinit var settings: SettingsStore
        private set
    lateinit var api: ApiClient
        private set
    lateinit var appScope: CoroutineScope
        private set
    lateinit var appState: AppState
        private set
    lateinit var location: LocationEngine
        private set
    lateinit var workout: WorkoutEngine
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        appScope = scope
        settings = SettingsStore(this, scope)
        api = ApiClient(settings)
        location = LocationEngine(this)
        appState = AppState(settings, api, scope)
        workout = WorkoutEngine(this, scope, settings, api, location, appState)
        com.landenclosure.app.ui.map.TileStore.init(this)
        // 华为账号：有 agconnect-services.json 或构建参数时在此初始化 AGConnect。
        com.landenclosure.app.data.HuaweiSignIn.init(this)
        scope.launch {
            settings.awaitLoaded()
            // 线上一时连不上时不能让启动协程崩掉：退到登录页并提示。
            runCatching { appState.bootstrap() }
                .onFailure {
                    if (appState.auth.value is com.landenclosure.app.data.AuthState.Loading) {
                        appState.auth.value = com.landenclosure.app.data.AuthState.LoggedOut
                    }
                    appState.say("暂时连不上服务器，请检查网络或服务器地址")
                }
            runCatching { workout.restore() }
        }
    }

    companion object {
        lateinit var instance: LandApp
            private set
    }
}
