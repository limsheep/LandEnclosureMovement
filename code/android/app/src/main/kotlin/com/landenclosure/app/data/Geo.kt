package com.landenclosure.app.data

import kotlin.math.abs
import kotlin.math.asinh
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/** 球面/墨卡托几何工具。所有输入输出使用 WGS84 经纬度，地图瓦片使用 Web Mercator。 */
object Geo {
    const val EARTH_RADIUS_M = 6371008.8
    const val TILE_SIZE = 256.0

    fun distance(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLng = Math.toRadians(lng2 - lng1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLng / 2) * sin(dLng / 2)
        return 2 * EARTH_RADIUS_M * atan2(sqrt(a), sqrt(1 - a))
    }

    fun pathDistance(points: List<GeoPoint>): Double {
        var total = 0.0
        for (index in 1 until points.size) {
            total += distance(points[index - 1].lat, points[index - 1].lng, points[index].lat, points[index].lng)
        }
        return total
    }

    /** 球面四边形近似面积（平方米）。环需闭合或由调用方补上闭合边。 */
    fun ringArea(ring: List<GeoPoint>): Double {
        if (ring.size < 3) return 0.0
        val meanLat = ring.sumOf { it.lat } / ring.size
        val metersPerDegLat = 111132.92 - 559.82 * cos(2 * Math.toRadians(meanLat))
        val metersPerDegLng = 111412.84 * cos(Math.toRadians(meanLat)) - 93.5 * cos(3 * Math.toRadians(meanLat))
        var sum = 0.0
        for (index in ring.indices) {
            val a = ring[index]
            val b = ring[(index + 1) % ring.size]
            sum += (a.lng * metersPerDegLng) * (b.lat * metersPerDegLat) -
                (b.lng * metersPerDegLng) * (a.lat * metersPerDegLat)
        }
        return abs(sum) / 2.0
    }

    fun centroid(ring: List<GeoPoint>): GeoPoint? {
        if (ring.isEmpty()) return null
        return GeoPoint(ring.sumOf { it.lat } / ring.size, ring.sumOf { it.lng } / ring.size)
    }

    data class BoundingBox(val minLat: Double, val minLng: Double, val maxLat: Double, val maxLng: Double) {
        fun toList(): List<Double> = listOf(minLng, minLat, maxLng, maxLat)
        fun center(): GeoPoint = GeoPoint((minLat + maxLat) / 2, (minLng + maxLng) / 2)
        fun contains(point: GeoPoint): Boolean =
            point.lat in minLat..maxLat && point.lng in minLng..maxLng

        fun expand(factor: Double): BoundingBox {
            val latPad = max((maxLat - minLat) * factor, 0.002)
            val lngPad = max((maxLng - minLng) * factor, 0.002)
            return BoundingBox(minLat - latPad, minLng - lngPad, maxLat + latPad, maxLng + lngPad)
        }
    }

    fun bboxOf(points: List<GeoPoint>): BoundingBox? {
        if (points.isEmpty()) return null
        var minLat = Double.MAX_VALUE
        var minLng = Double.MAX_VALUE
        var maxLat = -Double.MAX_VALUE
        var maxLng = -Double.MAX_VALUE
        for (point in points) {
            minLat = min(minLat, point.lat)
            maxLat = max(maxLat, point.lat)
            minLng = min(minLng, point.lng)
            maxLng = max(maxLng, point.lng)
        }
        return BoundingBox(minLat, minLng, maxLat, maxLng)
    }

    fun bboxOfPolygons(polygons: List<List<List<GeoPoint>>>): BoundingBox? {
        val all = polygons.flatten().flatten()
        return bboxOf(all)
    }

    fun clampLat(lat: Double): Double = lat.coerceIn(-85.05112878, 85.05112878)

    /** 经度 → [0,1] 墨卡托归一化 X。 */
    fun normalizedX(lng: Double): Double = (lng + 180.0) / 360.0

    /** 纬度 → [0,1] 墨卡托归一化 Y（顶部为 0）。 */
    fun normalizedY(lat: Double): Double {
        val rad = Math.toRadians(clampLat(lat))
        return 0.5 - ln(tan(rad) + 1.0 / cos(rad)) / (2 * Math.PI)
    }

    fun lngFromNormalizedX(x: Double): Double = x * 360.0 - 180.0

    fun latFromNormalizedY(y: Double): Double {
        val n = Math.PI * (1 - 2 * y)
        return Math.toDegrees(atan(sinh(n)))
    }

    private fun sinh(value: Double): Double = (Math.exp(value) - Math.exp(-value)) / 2

    fun metersPerPixel(lat: Double, zoom: Double): Double =
        156543.03392 * cos(Math.toRadians(lat)) / Math.pow(2.0, zoom)

    fun zoomForMeters(meters: Double, lat: Double, widthPx: Double): Double {
        val perPx = meters / max(widthPx, 1.0)
        return ln(156543.03392 * cos(Math.toRadians(lat)) / perPx) / ln(2.0)
    }
}

/** 角度归一化，用于数字滚动/罗盘。 */
fun normalizeHeading(degrees: Double): Double {
    var value = degrees % 360.0
    if (value < 0) value += 360.0
    return value
}

/**
 * 将米制距离格式化为「米 / 公里」。
 * 与 HarmonyOS `Format.distance` 完全一致：不足 1 km 取整米，否则两位小数公里。
 */
fun formatDistance(meters: Double): String = when {
    meters < 1000 -> "${Math.round(meters)} m"
    else -> String.format("%.2f km", meters / 1000)
}

/**
 * 面积格式化为「平方米 / 平方公里」。
 * 与 HarmonyOS `Format.area` 完全一致：先四舍五入到整平方米（不截断），
 * 小于 10,000 m² 用带千分位的整数平方米，否则用两位小数平方公里。
 */
fun formatArea(areaM2: Double): String {
    val value = Math.round(areaM2.coerceAtLeast(0.0))
    if (value < 10000) {
        return "${thousands(value)} m²"
    }
    return String.format("%.2f km²", value / 1_000_000.0)
}

private fun thousands(value: Long): String = String.format(java.util.Locale.US, "%,d", value)

fun formatDuration(seconds: Double): String {
    val total = seconds.toLong().coerceAtLeast(0)
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val secs = total % 60
    return if (hours > 0) String.format("%d:%02d:%02d", hours, minutes, secs)
    else String.format("%02d:%02d", minutes, secs)
}

fun formatPace(secondsPerKm: Double?): String {
    if (secondsPerKm == null || secondsPerKm <= 0 || secondsPerKm > 3600) return "—"
    val total = secondsPerKm.toInt()
    return String.format("%d'%02d\"", total / 60, total % 60)
}

fun formatSpeed(kmh: Double?): String {
    if (kmh == null || kmh <= 0) return "—"
    return String.format("%.1f km/h", kmh)
}
