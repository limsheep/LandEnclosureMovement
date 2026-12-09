package com.landenclosure.app.data

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Looper
import androidx.core.content.ContextCompat
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.distinctUntilChangedBy

data class Fix(
    val lat: Double,
    val lng: Double,
    val altitude: Double?,
    val accuracy: Double,
    val speed: Double,
    val bearing: Double,
    val timeMs: Long,
    val provider: String = "",
    val isMock: Boolean = false
) {
    fun geo(): GeoPoint = GeoPoint(lat, lng)
}

/**
 * 定位源。使用系统 LocationManager，避免依赖 Google Play 服务；GPS 关闭时回落到网络定位。
 * 权限不足时返回空流，由界面引导申请。
 */
class LocationEngine(private val context: Context) {

    private val manager: LocationManager? =
        context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    fun hasPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
        return fine == PackageManager.PERMISSION_GRANTED || coarse == PackageManager.PERMISSION_GRANTED
    }

    fun lastKnown(): Fix? {
        if (!hasPermission()) return null
        val lm = manager ?: return null
        val gpsEnabled = runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
        val provider = if (gpsEnabled) LocationManager.GPS_PROVIDER else LocationManager.NETWORK_PROVIDER
        val best = runCatching { lm.getLastKnownLocation(provider) }.getOrNull() ?: return null
        val nowMs = System.currentTimeMillis()
        val ageMs = nowMs - best.time
        if (ageMs !in 0..120_000) return null
        if (best.hasAccuracy() && best.accuracy > 100f) return null
        return best.toFix()
    }

    fun updates(): Flow<Fix> = callbackFlow {
        val lm = manager
        if (lm == null || !hasPermission()) {
            awaitClose { }
            return@callbackFlow
        }
        // 小米等机型同时订阅 GPS + 网络定位时，网络点会跳几百米，和 GPS 点混在一起
        // 就是最典型的「GPS 漂移」。有 GPS 时只订阅 GPS，GPS 关闭才回落到网络。
        val gpsEnabled = runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
        val providers = if (gpsEnabled) {
            listOf(LocationManager.GPS_PROVIDER)
        } else {
            listOf(LocationManager.NETWORK_PROVIDER).filter { provider ->
                runCatching { lm.isProviderEnabled(provider) }.getOrDefault(false)
            }
        }
        if (providers.isEmpty()) {
            awaitClose { }
            return@callbackFlow
        }
        val cached = lastKnown()
        val nowMs = System.currentTimeMillis()
        if (cached != null && nowMs - cached.timeMs <= 15_000 && cached.accuracy <= 30.0) {
            trySend(cached)
        }
        val listener = LocationListener { location ->
            val fix = location.toFix()
            // 模拟定位、精度过差的网络点不进入轨迹。
            if (!fix.isMock && !(fix.provider == LocationManager.NETWORK_PROVIDER && fix.accuracy > 30.0)) {
                trySend(fix)
            }
        }
        for (provider in providers) {
            try {
                lm.requestLocationUpdates(provider, 1000L, 0f, listener, Looper.getMainLooper())
            } catch (ignored: Exception) {
            }
        }
        awaitClose {
            runCatching { lm.removeUpdates(listener) }
        }
    }.distinctUntilChangedBy { it.timeMs }

    private fun Location.toFix(): Fix = Fix(
        lat = latitude,
        lng = longitude,
        altitude = if (hasAltitude()) altitude else null,
        accuracy = if (hasAccuracy()) accuracy.toDouble() else 50.0,
        speed = if (hasSpeed()) speed.toDouble() else 0.0,
        bearing = if (hasBearing()) bearing.toDouble() else 0.0,
        timeMs = time,
        provider = provider ?: "",
        isMock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR2) isFromMockProvider else false
    )
}
