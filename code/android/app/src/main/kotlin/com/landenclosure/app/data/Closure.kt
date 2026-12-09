package com.landenclosure.app.data

import kotlin.math.abs
import kotlin.math.max

/** 运动层规范常量。与服务端 config 保持一致，任何阈值都从这里取。 */
data class SportConfig(
    val sport: Sport,
    val closeThresholdM: Double,
    val minPerimeterM: Double,
    val minAreaM2: Double,
    val maxAreaM2: Double,
    val speedBandMinKmh: Double,
    val speedBandMaxKmh: Double,
    val overSpeedKmh: Double,
    val minLoopPathM: Double,
    val usePace: Boolean
)

fun sportConfig(sport: Sport): SportConfig = when (sport) {
    Sport.Ride -> SportConfig(
        sport = sport,
        closeThresholdM = 40.0,
        minPerimeterM = 1000.0,
        minAreaM2 = 8000.0,
        maxAreaM2 = 20_000_000.0,
        speedBandMinKmh = 8.0,
        speedBandMaxKmh = 50.0,
        overSpeedKmh = 70.0,
        minLoopPathM = 800.0,
        usePace = false
    )
    Sport.Walk -> SportConfig(
        sport = sport,
        closeThresholdM = 35.0,
        minPerimeterM = 150.0,
        minAreaM2 = 500.0,
        maxAreaM2 = 1_000_000.0,
        speedBandMinKmh = 2.0,
        speedBandMaxKmh = 8.0,
        overSpeedKmh = 12.0,
        minLoopPathM = 150.0,
        usePace = true
    )
    Sport.Run -> SportConfig(
        sport = sport,
        closeThresholdM = 30.0,
        minPerimeterM = 400.0,
        minAreaM2 = 2000.0,
        maxAreaM2 = 2_000_000.0,
        speedBandMinKmh = 6.0,
        speedBandMaxKmh = 25.0,
        overSpeedKmh = 35.0,
        minLoopPathM = 320.0,
        usePace = true
    )
}

object TrackPolicy {
    const val MAX_ACCURACY_M = 40.0
    const val THINNING_M = 4.0
    const val SAMPLE_INTERVAL_MS = 1000L
    const val GAP_TIME_MS = 45_000L
    const val GAP_DISTANCE_M = 80.0
    const val MIN_DURATION_S = 60L
    const val MAX_DURATION_S = 8 * 3600L
    const val MAX_POINTS = 20000
    const val MOVING_SPEED_MS = 0.5 / 3.6
    const val UPLOAD_BATCH_POINTS = 20
    const val UPLOAD_BATCH_MS = 10_000L
    const val MAX_POINT_SPEED_MS = 40.0
    const val SPIKE_WINDOW_MS = 15_000L
}

data class ClosureHint(
    val withinThreshold: Boolean = false,
    val canClose: Boolean = false,
    val needCloserM: Double = -1.0,
    val nearestEarlierM: Double = -1.0,
    val previewAreaM2: Double = 0.0,
    val closeButSmall: Boolean = false
)

/**
 * 客户端收口预览：只处理当前连续段，找阈值内、且已走够最短环长的更早轨迹点。
 * 真正的裁决仍由服务端完成；这里只用于「收口」提示与预计面积。
 */
class ClosureDetector(private val sport: Sport) {
    private val config = sportConfig(sport)

    fun evaluate(points: List<LocalPoint>): ClosureHint {
        if (points.size < 4) return ClosureHint(needCloserM = -1.0)
        val last = points.last()
        val lastIndex = points.size - 1
        val segment = last.segment

        // 反向累计路径长度，最多回看 3000 点，避免 2 万点时卡顿。
        val minIndex = max(0, lastIndex - 3000)
        var path = 0.0
        var bestIndex = -1
        var nearest = -1.0
        var nearestEligible = -1.0
        var candidateIndex = -1
        var index = lastIndex - 1
        while (index >= minIndex) {
            val current = points[index]
            val next = points[index + 1]
            if (current.segment != segment) break
            path += Geo.distance(current.lat, current.lng, next.lat, next.lng)
            val gap = Geo.distance(current.lat, current.lng, last.lat, last.lng)
            if (nearest < 0 || gap < nearest) nearest = gap
            if (path >= config.minLoopPathM) {
                if (nearestEligible < 0 || gap < nearestEligible) {
                    nearestEligible = gap
                    bestIndex = index
                }
                if (gap <= config.closeThresholdM && candidateIndex < 0) {
                    candidateIndex = index
                }
            }
            index -= 1
        }

        if (candidateIndex >= 0) {
            val ring = ArrayList<GeoPoint>(lastIndex - candidateIndex + 2)
            for (i in candidateIndex..lastIndex) {
                ring.add(GeoPoint(points[i].lat, points[i].lng))
            }
            var perimeter = 0.0
            for (i in 1 until ring.size) {
                perimeter += Geo.distance(ring[i - 1].lat, ring[i - 1].lng, ring[i].lat, ring[i].lng)
            }
            val area = Geo.ringArea(ring)
            val eligible = perimeter >= config.minPerimeterM && area >= config.minAreaM2
            return ClosureHint(
                withinThreshold = true,
                canClose = eligible,
                needCloserM = 0.0,
                nearestEarlierM = nearestEligible,
                previewAreaM2 = area,
                closeButSmall = !eligible
            )
        }

        val need = if (nearestEligible >= 0) max(0.0, nearestEligible - config.closeThresholdM) else -1.0
        return ClosureHint(
            withinThreshold = false,
            canClose = false,
            needCloserM = need,
            nearestEarlierM = nearestEligible,
            previewAreaM2 = 0.0,
            closeButSmall = false
        )
    }

    /** 距离显示取整：小于 1 m 时提示「回到起点附近」。 */
    fun gapText(hint: ClosureHint): String {
        if (hint.canClose) return "可以收口"
        val need = hint.needCloserM
        if (need < 0) return "继续画圈"
        return if (need <= 1.0) "再靠近 1 米" else "再靠近 ${need.toInt()} 米"
    }

    fun areaWithinTolerance(area: Double): Boolean = abs(area) >= config.minAreaM2
}
