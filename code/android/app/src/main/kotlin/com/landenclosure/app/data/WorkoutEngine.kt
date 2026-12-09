package com.landenclosure.app.data

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import java.io.File
import kotlin.math.max

@Serializable
data class LocalPoint(
    val seq: Int,
    val lat: Double,
    val lng: Double,
    val altitude: Double? = null,
    val accuracy: Double = 0.0,
    val speed: Double = 0.0,
    val tMs: Long = 0,
    val segment: Int = 0
) {
    fun geo(): GeoPoint = GeoPoint(lat, lng)

    fun toWire(): TrackPoint = TrackPoint(
        seq = seq,
        lat = lat,
        lng = lng,
        altitude = altitude,
        accuracy = accuracy,
        speed = speed,
        t = instantIso(tMs)
    )
}

@Serializable
data class PersistedWorkout(
    val serverId: String,
    val sport: String,
    val startedAtMs: Long,
    val status: String = "recording",
    val pausedAtMs: Long? = null,
    val pausedTotalMs: Long = 0,
    val points: List<LocalPoint> = emptyList(),
    val uploadedSeq: Int = 0,
    val distanceM: Double = 0.0,
    val movingMs: Long = 0,
    val segment: Int = 0,
    val lastFixMs: Long = 0
)

/** 进行中运动的界面快照。由 WorkoutEngine 写入，页面只读。 */
data class ActiveWorkout(
    val serverId: String,
    val sport: Sport,
    val startedAtMs: Long,
    val status: String,
    val distanceM: Double,
    val elapsedS: Long,
    val movingS: Long,
    val pointCount: Int,
    val previewAreaM2: Double,
    val canClose: Boolean,
    val needCloserM: Double,
    val closeButSmall: Boolean,
    val signalWeak: Boolean,
    val pendingUpload: Int,
    val syncError: String?,
    val lastPoint: GeoPoint?,
    val paused: Boolean
)

class WorkoutEngine(
    private val context: Context,
    private val scope: CoroutineScope,
    private val settings: SettingsStore,
    private val api: ApiClient,
    private val location: LocationEngine,
    private val appState: AppState
) {
    private val _active = MutableStateFlow<ActiveWorkout?>(null)
    val active: StateFlow<ActiveWorkout?> = _active

    private val _points = MutableStateFlow<List<LocalPoint>>(emptyList())
    val points: StateFlow<List<LocalPoint>> = _points

    private val file = File(context.filesDir, "workout_active.json")
    private val json = api.jsonRef
    private val uploadMutex = Mutex()

    private var persisted: PersistedWorkout? = null
    private var detector: ClosureDetector? = null
    private var trackJob: Job? = null
    private var tickerJob: Job? = null
    private var lastUploadMs = 0L
    private var lastSignalMs = 0L
    private var lastLiveFix: Fix? = null

    /** 冷启动恢复：有落盘的运动就回到「暂停」态，等用户决定继续。 */
    suspend fun restore() {
        if (!file.exists()) return
        val stored = withContext(Dispatchers.IO) {
            runCatching { json.decodeFromString<PersistedWorkout>(file.readText()) }.getOrNull()
        } ?: return
        persisted = stored.copy(status = "paused", pausedAtMs = System.currentTimeMillis())
        detector = ClosureDetector(Sport.from(stored.sport))
        _points.value = stored.points
        publish()
        persist()
    }

    suspend fun start(sport: Sport): ActiveWorkout {
        if (persisted != null) throw ApiException("还有一次运动没有结束", "SESSION_ACTIVE", 409)
        val session = api.createSession(sport)
        val now = System.currentTimeMillis()
        persisted = PersistedWorkout(
            serverId = session.id,
            sport = sport.wire,
            startedAtMs = now,
            status = "recording",
            lastFixMs = now
        )
        detector = ClosureDetector(sport)
        _points.value = emptyList()
        lastUploadMs = 0
        lastSignalMs = now
        persist()
        publish()
        startForeground()
        startTracking()
        startTicker()
        return _active.value ?: throw IllegalStateException("workout not started")
    }

    suspend fun resume() {
        val stored = persisted ?: return
        if (stored.status == "recording") return
        runCatching { api.resume(stored.serverId) }
        val now = System.currentTimeMillis()
        val pausedDelta = stored.pausedAtMs?.let { max(0, now - it) } ?: 0
        persisted = stored.copy(
            status = "recording",
            pausedAtMs = null,
            pausedTotalMs = stored.pausedTotalMs + pausedDelta,
            lastFixMs = now
        )
        lastSignalMs = now
        persist()
        publish()
        startTracking()
        startTicker()
    }

    suspend fun pause() {
        val stored = persisted ?: return
        if (stored.status != "recording") return
        runCatching { api.pause(stored.serverId) }
        persisted = stored.copy(status = "paused", pausedAtMs = System.currentTimeMillis())
        trackJob?.cancel()
        trackJob = null
        tickerJob?.cancel()
        tickerJob = null
        persist()
        publish()
    }

    /** 结束并结算。成功返回结算展示数据；失败保留进行中运动，便于重试。 */
    suspend fun finish(): SettlementDisplay {
        val stored = persisted ?: throw IllegalStateException("没有进行中的运动")
        tickerJob?.cancel()
        trackJob?.cancel()
        trackJob = null
        tickerJob = null
        val endedAt = System.currentTimeMillis()
        val wire = stored.points.map { it.toWire() }
        val response = try {
            api.finish(stored.serverId, instantIso(endedAt), wire)
        } catch (error: Exception) {
            persisted = stored.copy(status = "paused", pausedAtMs = System.currentTimeMillis())
            publish()
            throw error
        }
        val display = SettlementDisplay(
            response = response,
            points = stored.points.map { it.geo() },
            sport = Sport.from(stored.sport),
            startedAtMs = stored.startedAtMs,
            endedAtMs = endedAt
        )
        appState.rememberSettlement(display)
        clearLocal()
        stopForeground()
        appState.refreshMe()
        appState.refreshUnread()
        return display
    }

    suspend fun discard() {
        val stored = persisted ?: return
        runCatching { api.deleteSession(stored.serverId) }
        clearLocal()
        stopForeground()
    }

    fun liveFix(): Fix? = lastLiveFix

    private fun clearLocal() {
        persisted = null
        detector = null
        _points.value = emptyList()
        _active.value = null
        lastLiveFix = null
        scope.launch(Dispatchers.IO) { runCatching { file.delete() } }
    }

    private fun startTracking() {
        if (trackJob != null) return
        if (!location.hasPermission()) {
            appState.say("需要定位权限才能记录轨迹")
            return
        }
        trackJob = scope.launch {
            location.updates().collect { fix -> onFix(fix) }
        }
    }

    private suspend fun onFix(fix: Fix) {
        lastLiveFix = fix
        lastSignalMs = System.currentTimeMillis()
        val stored = persisted ?: return
        if (stored.status != "recording") return
        if (fix.accuracy > TrackPolicy.MAX_ACCURACY_M) return
        if (fix.speed > 60) return

        val points = _points.value
        val last = points.lastOrNull()
        if (last == null) {
            // 起点必须是新鲜的高精度点，避免把缓存里的旧位置当成起跑点。
            val ageMs = System.currentTimeMillis() - fix.timeMs
            if (fix.accuracy > 30.0 || ageMs !in -60_000..10_000) return
        }
        if (last != null) {
            val gapM = Geo.distance(last.lat, last.lng, fix.lat, fix.lng)
            val gapMs = max(0, fix.timeMs - last.tMs)
            // GPS 漂移：短时间内跳到几十米外，按异常点丢弃，不能切段，
            // 否则一次 200m 漂移会把整条闭环切成两段，结算被判未闭合/面积过小。
            if (gapMs in 1..TrackPolicy.SPIKE_WINDOW_MS &&
                gapM / (gapMs / 1000.0) > TrackPolicy.MAX_POINT_SPEED_MS
            ) {
                return
            }
            val newSegment = gapMs > TrackPolicy.GAP_TIME_MS || gapM > TrackPolicy.GAP_DISTANCE_M
            if (!newSegment && gapM < TrackPolicy.THINNING_M) {
                return
            }
            if (points.size >= TrackPolicy.MAX_POINTS) return
            val segment = if (newSegment) stored.segment + 1 else stored.segment
            val point = LocalPoint(
                seq = points.size,
                lat = fix.lat,
                lng = fix.lng,
                altitude = fix.altitude,
                accuracy = fix.accuracy,
                speed = fix.speed,
                tMs = fix.timeMs,
                segment = segment
            )
            _points.value = points + point
            val added = if (newSegment) 0.0 else gapM
            persisted = stored.copy(
                points = _points.value,
                distanceM = stored.distanceM + added,
                movingMs = stored.movingMs + if (fix.speed >= TrackPolicy.MOVING_SPEED_MS && gapMs in 1..5000) gapMs else 0,
                segment = segment,
                lastFixMs = fix.timeMs
            )
        } else {
            val point = LocalPoint(
                seq = 0,
                lat = fix.lat,
                lng = fix.lng,
                altitude = fix.altitude,
                accuracy = fix.accuracy,
                speed = 0.0,
                tMs = fix.timeMs,
                segment = 0
            )
            _points.value = listOf(point)
            persisted = stored.copy(points = _points.value, lastFixMs = fix.timeMs)
        }
        persist()
        publish()
        maybeUpload()
    }

    private fun startTicker() {
        if (tickerJob != null) return
        tickerJob = scope.launch {
            while (true) {
                delay(1000)
                val stored = persisted ?: break
                publish()
                if (stored.status == "recording") {
                    maybeUpload()
                }
            }
        }
    }

    private fun publish() {
        val stored = persisted ?: run {
            _active.value = null
            return
        }
        val now = System.currentTimeMillis()
        val pausedSince = if (stored.status == "paused") stored.pausedAtMs else null
        val elapsedMs = (pausedSince ?: now) - stored.startedAtMs - stored.pausedTotalMs
        val hint = detector?.evaluate(_points.value) ?: ClosureHint()
        _active.value = ActiveWorkout(
            serverId = stored.serverId,
            sport = Sport.from(stored.sport),
            startedAtMs = stored.startedAtMs,
            status = stored.status,
            distanceM = stored.distanceM,
            elapsedS = max(0, elapsedMs / 1000),
            movingS = stored.movingMs / 1000,
            pointCount = _points.value.size,
            previewAreaM2 = hint.previewAreaM2,
            canClose = hint.canClose,
            needCloserM = hint.needCloserM,
            closeButSmall = hint.closeButSmall,
            signalWeak = stored.status == "recording" && now - lastSignalMs > 20_000,
            pendingUpload = (_points.value.size - stored.uploadedSeq).coerceAtLeast(0),
            syncError = null,
            lastPoint = _points.value.lastOrNull()?.geo() ?: lastLiveFix?.geo(),
            paused = stored.status == "paused"
        )
    }

    private suspend fun maybeUpload() {
        val stored = persisted ?: return
        val pending = _points.value.size - stored.uploadedSeq
        if (pending <= 0) return
        val now = System.currentTimeMillis()
        if (pending < TrackPolicy.UPLOAD_BATCH_POINTS && now - lastUploadMs < TrackPolicy.UPLOAD_BATCH_MS) return
        if (uploadMutex.isLocked) return
        uploadMutex.withLock {
            var current = persisted ?: return
            var all = _points.value
            var start = current.uploadedSeq
            while (start < all.size) {
                val end = minOf(start + TrackPolicy.UPLOAD_BATCH_POINTS, all.size)
                val batch = all.subList(start, end).map { it.toWire() }
                try {
                    val nextSeq = api.appendPoints(current.serverId, start, batch)
                    lastUploadMs = System.currentTimeMillis()
                    current = current.copy(uploadedSeq = max(nextSeq, end))
                    persisted = current
                    start = current.uploadedSeq
                    all = _points.value
                    if (all.size - start < TrackPolicy.UPLOAD_BATCH_POINTS) break
                } catch (error: Exception) {
                    _active.value = _active.value?.copy(syncError = "轨迹同步中，恢复网络后自动补传")
                    break
                }
            }
        }
    }

    private fun persist() {
        val snapshot = persisted ?: return
        scope.launch(Dispatchers.IO) {
            runCatching {
                val temp = File(file.parentFile, "workout_active.tmp")
                temp.writeText(json.encodeToString(snapshot))
                if (file.exists()) file.delete()
                temp.renameTo(file)
            }
        }
    }

    private fun startForeground() {
        val intent = Intent(context, WorkoutService::class.java)
        ContextCompat.startForegroundService(context, intent)
    }

    private fun stopForeground() {
        runCatching { context.stopService(Intent(context, WorkoutService::class.java)) }
    }

    fun stopTrackingOnAppClose() {
        // 进程退出前只停止内存任务，落盘文件保留，下次冷启动可恢复。
        trackJob?.cancel()
        tickerJob?.cancel()
        trackJob = null
        tickerJob = null
    }
}
