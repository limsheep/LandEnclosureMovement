package com.landenclosure.app.data

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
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
    val timeMs: Long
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
        val candidates = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .mapNotNull { provider ->
                runCatching { lm.getLastKnownLocation(provider) }.getOrNull()
            }
        val nowMs = System.currentTimeMillis()
        val best = candidates
            .map { it to (nowMs - it.time) }
            .filter { (location, ageMs) ->
                ageMs in 0..120_000 && (!location.hasAccuracy() || location.accuracy <= 100f)
            }
            .minByOrNull { (location, ageMs) ->
                val acc = if (location.hasAccuracy()) location.accuracy.toDouble() else 80.0
                acc + ageMs / 1000.0 * 1.5
            }
            ?.first
            ?: return null
        return best.toFix()
    }

    fun updates(): Flow<Fix> = callbackFlow {
        val lm = manager
        if (lm == null || !hasPermission()) {
            awaitClose { }
            return@callbackFlow
        }
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .filter { provider ->
                runCatching { lm.isProviderEnabled(provider) }.getOrDefault(false)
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
        val listener = LocationListener { location -> trySend(location.toFix()) }
        for (provider in providers) {
            try {
                lm.requestLocationUpdates(provider, 1000L, 1.0f, listener, Looper.getMainLooper())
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
        timeMs = time
    )
}
