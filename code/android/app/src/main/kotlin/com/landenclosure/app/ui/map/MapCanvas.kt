package com.landenclosure.app.ui.map

import android.graphics.BitmapFactory
import android.graphics.Paint
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.landenclosure.app.data.Geo
import com.landenclosure.app.data.GeoPoint
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.Territory
import com.landenclosure.app.ui.theme.LocalReducedMotion
import com.landenclosure.app.ui.theme.LocalTokens
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.util.LinkedHashMap
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

data class MapFocus(val lat: Double, val lng: Double, val zoom: Float? = null, val nonce: Long = 0)

private const val TILE = 256f

/**
 * 极简栅格瓦片缓存：内存 LRU + 后台下载。只做可视区加载，符合瓦片使用礼仪。
 * 主源用 OSM 官方镜像（openstreetmap.de / openstreetmap.fr，WGS84、无需 key，国内可直连）；
 * 官方 tile.openstreetmap.org 在国内常超时，放最后；Esri 浅灰底图作为无标注兜底。
 */
object TileStore {
    private const val MAX = 520

    private data class Provider(val id: String, val template: String, val attribution: String)

    private val osmDe = Provider(
        "osm-de",
        "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
        "© OpenStreetMap contributors"
    )

    private val osmFr = Provider(
        "osm-fr",
        "https://a.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png",
        "© OpenStreetMap contributors"
    )

    private val esriGray = Provider(
        "esri-gray",
        "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        "© Esri, HERE, Garmin, © OpenStreetMap contributors"
    )

    private val lightProviders = listOf(osmDe, osmFr, esriGray)

    // 深色模式沿用同一底图，由 MapCanvas 叠一层 canvas 色压暗，避免两套风格割裂。
    private val darkProviders = listOf(osmDe, osmFr, esriGray)

    @Volatile
    private var activeLight: Provider? = null

    @Volatile
    private var activeDark: Provider? = null

    private val cache = object : LinkedHashMap<String, ImageBitmap>(MAX, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, ImageBitmap>?): Boolean = size > MAX
    }
    private val loading = HashSet<String>()

    /** 失败退避：瓦片 key -> 允许重试的 elapsedRealtimeMs；避免拖动时每帧重试死循环。 */
    private val retryAt = HashMap<String, Long>()
    private val failCount = HashMap<String, Int>()
    private val gate = kotlinx.coroutines.sync.Semaphore(6)

    @Volatile
    private var client: OkHttpClient = buildClient(null)

    private fun buildClient(cacheDir: java.io.File?): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
        if (cacheDir != null) {
            builder.cache(okhttp3.Cache(cacheDir, 96L * 1024 * 1024))
        }
        // 同一主机最多 6 个并发，其余排队，避免拖动时打满连接池
        builder.dispatcher(okhttp3.Dispatcher().apply { maxRequestsPerHost = 6 })
        return builder.build()
    }

    /** 在 Application.onCreate 里调用，挂上磁盘缓存（没调用也能工作，只是每次走网络）。 */
    fun init(context: android.content.Context) {
        client = buildClient(java.io.File(context.cacheDir, "tiles"))
    }

    val version = MutableStateFlow(0)
    private val scope = kotlinx.coroutines.CoroutineScope(
        kotlinx.coroutines.SupervisorJob() + Dispatchers.IO
    )

    /** 当前实际使用的瓦片源归属文字。 */
    fun attribution(dark: Boolean): String {
        val active = if (dark) activeDark else activeLight
        return (active ?: if (dark) darkProviders.first() else lightProviders.first()).attribution
    }

    private fun candidates(dark: Boolean): List<Provider> {
        val all = if (dark) darkProviders else lightProviders
        val active = if (dark) activeDark else activeLight
        return if (active == null) all else listOf(active) + all.filter { it.id != active.id }
    }

    private fun urlOf(provider: Provider, z: Int, x: Int, y: Int): String =
        provider.template
            .replace("{z}", z.toString())
            .replace("{x}", x.toString())
            .replace("{y}", y.toString())

    private fun inBackoff(key: String): Boolean {
        val until = synchronized(retryAt) { retryAt[key] } ?: return false
        return android.os.SystemClock.elapsedRealtime() < until
    }

    private fun noteFailure(key: String) {
        val attempts = synchronized(failCount) { (failCount[key] ?: 0) + 1 }
        synchronized(failCount) { failCount[key] = attempts }
        // 30s 起，逐次翻倍，最长 5 分钟
        val delayMs = min(300_000L, 30_000L shl (attempts - 1).coerceIn(0, 4))
        synchronized(retryAt) {
            retryAt[key] = android.os.SystemClock.elapsedRealtime() + delayMs
        }
    }

    private fun noteSuccess(key: String) {
        synchronized(failCount) { failCount.remove(key) }
        synchronized(retryAt) { retryAt.remove(key) }
    }

    fun get(z: Int, x: Int, y: Int, dark: Boolean): ImageBitmap? {
        val key = "$z/$x/$y/${if (dark) "d" else "l"}"
        synchronized(cache) { cache[key] }?.let { return it }
        if (inBackoff(key)) return null
        synchronized(loading) {
            if (!loading.add(key)) return null
        }
        scope.launch {
            try {
                gate.acquire()
                val loaded = try {
                    fetch(z, x, y, dark, key)
                } finally {
                    gate.release()
                }
                if (!loaded) noteFailure(key) else noteSuccess(key)
            } catch (_: Exception) {
                noteFailure(key)
            } finally {
                synchronized(loading) { loading.remove(key) }
            }
        }
        return null
    }

    /**
     * 战报出图用的一次性可取瓦片：命中缓存立即返回，未命中最多两轮直连下载。
     * 与 [get] 的后台预热不同，这里必须拿到结果（阻塞式桥方法在等）；失败返回 null 由调用方整体降级。
     */
    suspend fun fetchNow(z: Int, x: Int, y: Int, dark: Boolean): android.graphics.Bitmap? {
        val key = "$z/$x/$y/${if (dark) "d" else "l"}"
        synchronized(cache) { cache[key] }?.let { cached ->
            return runCatching { cached.asAndroidBitmap() }.getOrNull()
        }
        for (attempt in 0..1) {
            for (provider in candidates(dark)) {
                val bitmap = download(provider, z, x, y) ?: continue
                synchronized(cache) { cache[key] = bitmap.toComposeBitmap() }
                if (dark) activeDark = provider else activeLight = provider
                version.value += 1
                noteSuccess(key)
                return bitmap
            }
            if (attempt == 0) delay(150)
        }
        noteFailure(key)
        return null
    }

    private suspend fun download(provider: Provider, z: Int, x: Int, y: Int): android.graphics.Bitmap? =
        suspendCancellableCoroutine { continuation ->
            val request = Request.Builder()
                .url(urlOf(provider, z, x, y))
                .header("User-Agent", "LandEnclosureAndroid/2.2 (territory running app)")
                .build()
            val call = client.newCall(request)
            call.timeout().timeout(4, TimeUnit.SECONDS)
            continuation.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: java.io.IOException) {
                    if (continuation.isActive) continuation.resume(null)
                }

                override fun onResponse(call: Call, response: Response) {
                    val bitmap = try {
                        response.use { result ->
                            if (!result.isSuccessful) null
                            else result.body?.bytes()?.let { bytes ->
                                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                            }
                        }
                    } catch (_: Exception) {
                        null
                    }
                    if (continuation.isActive) continuation.resume(bitmap)
                }
            })
        }

    private suspend fun fetch(z: Int, x: Int, y: Int, dark: Boolean, key: String): Boolean {
        for (provider in candidates(dark)) {
            val url = urlOf(provider, z, x, y)
            val request = Request.Builder()
                .url(url)
                .header("User-Agent", "LandEnclosureAndroid/2.2 (territory running app)")
                .build()
            val bitmap = try {
                client.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) return@use null
                    val bytes = response.body?.bytes() ?: return@use null
                    withContext(Dispatchers.Default) {
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    }
                }
            } catch (_: Exception) {
                null
            } ?: continue
            synchronized(cache) { cache[key] = bitmap.toComposeBitmap() }
            if (dark) activeDark = provider else activeLight = provider
            version.value += 1
            return true
        }
        return false
    }
}

private fun android.graphics.Bitmap.toComposeBitmap(): ImageBitmap = this.asImageBitmap()

fun findTerritoryAt(territories: List<Territory>, point: GeoPoint): Territory? {
    var best: Territory? = null
    var bestArea = Double.MAX_VALUE
    for (territory in territories) {
        val rings = territory.geometry?.polygons() ?: emptyList()
        var inside = false
        for (polygon in rings) {
            if (polygon.isEmpty()) continue
            if (!ringContains(polygon.first(), point)) continue
            var hole = false
            for (i in 1 until polygon.size) {
                if (ringContains(polygon[i], point)) {
                    hole = true
                    break
                }
            }
            if (!hole) {
                inside = true
                break
            }
        }
        if (inside && territory.areaM2 < bestArea) {
            bestArea = territory.areaM2
            best = territory
        }
    }
    return best
}

private fun ringContains(ring: List<GeoPoint>, point: GeoPoint): Boolean {
    if (ring.size < 3) return false
    var inside = false
    var j = ring.size - 1
    for (i in ring.indices) {
        val yi = ring[i].lat
        val xi = ring[i].lng
        val yj = ring[j].lat
        val xj = ring[j].lng
        if ((yi > point.lat) != (yj > point.lat) &&
            point.lng < (xj - xi) * (point.lat - yi) / ((yj - yi).takeIf { it != 0.0 } ?: 1e-9) + xi
        ) {
            inside = !inside
        }
        j = i
    }
    return inside
}

/**
 * 自绘地图：Web Mercator + OSM 栅格底图 + 领地多边形 + 轨迹。
 * 不依赖任何地图 SDK 与 API Key；瓦片不可达时退化为纸色网格。
 */
@Composable
fun MapCanvas(
    modifier: Modifier = Modifier,
    initialLat: Double,
    initialLng: Double,
    initialZoom: Float = 13f,
    ownTerritories: List<Territory> = emptyList(),
    otherTerritories: List<Territory> = emptyList(),
    pendingTerritories: List<Territory> = emptyList(),
    track: List<GeoPoint> = emptyList(),
    sport: Sport = Sport.Run,
    myLocation: GeoPoint? = null,
    myHeading: Float? = null,
    accuracyM: Double? = null,
    focus: MapFocus? = null,
    showLabels: Boolean = true,
    showTerritories: Boolean = true,
    showTrack: Boolean = true,
    dimTilesInDark: Boolean = true,
    onViewportChange: (Geo.BoundingBox, Double) -> Unit = { _, _ -> },
    onTerritoryClick: (Territory) -> Unit = {},
    onCameraMoved: () -> Unit = {}
) {
    val tokens = LocalTokens.current
    val reduceMotion = LocalReducedMotion.current
    val density = LocalDensity.current
    var centerLat by remember { mutableDoubleStateOf(initialLat.coerceIn(-85.0, 85.0)) }
    var centerLng by remember { mutableDoubleStateOf(initialLng) }
    var zoom by remember { mutableFloatStateOf(initialZoom.coerceIn(10f, 18f)) }
    var sizePx by remember { mutableStateOf(Size.Zero) }

    LaunchedEffect(focus) {
        val target = focus ?: return@LaunchedEffect
        centerLat = target.lat.coerceIn(-85.0, 85.0)
        centerLng = target.lng
        if (target.zoom != null) zoom = target.zoom.coerceIn(10f, 18f)
    }

    val tileVersion by TileStore.version.collectAsState()

    val pulse = if (reduceMotion) {
        1f
    } else {
        val transition = rememberInfiniteTransition(label = "loc")
        val value by transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(1800), RepeatMode.Restart),
            label = "pulse"
        )
        value
    }

    LaunchedEffect(centerLat, centerLng, zoom, sizePx) {
        if (sizePx.width <= 0f || sizePx.height <= 0f) return@LaunchedEffect
        val scale = TILE * 2f.pow(zoom)
        val nx = Geo.normalizedX(centerLng)
        val ny = Geo.normalizedY(centerLat)
        val west = Geo.lngFromNormalizedX(nx - sizePx.width / 2.0 / scale)
        val east = Geo.lngFromNormalizedX(nx + sizePx.width / 2.0 / scale)
        val north = Geo.latFromNormalizedY(ny - sizePx.height / 2.0 / scale)
        val south = Geo.latFromNormalizedY(ny + sizePx.height / 2.0 / scale)
        onViewportChange(
            Geo.BoundingBox(
                minLat = south,
                minLng = west,
                maxLat = north,
                maxLng = east
            ),
            zoom.toDouble()
        )
    }

    Canvas(
        modifier = modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                detectTransformGestures { centroid, pan, gestureZoom, _ ->
                    val oldScale = TILE * 2f.pow(zoom)
                    val nx = Geo.normalizedX(centerLng)
                    val ny = Geo.normalizedY(centerLat)
                    val newZoom = (zoom + log2(gestureZoom)).coerceIn(10f, 18f)
                    val newScale = TILE * 2f.pow(newZoom)
                    val worldX = nx + (centroid.x - sizePx.width / 2f) / oldScale
                    val worldY = ny + (centroid.y - sizePx.height / 2f) / oldScale
                    val nextNx = worldX - (centroid.x - sizePx.width / 2f) / newScale - pan.x / newScale
                    val nextNy = worldY - (centroid.y - sizePx.height / 2f) / newScale - pan.y / newScale
                    centerLng = Geo.lngFromNormalizedX(nextNx)
                    centerLat = Geo.latFromNormalizedY(nextNy).coerceIn(-85.0, 85.0)
                    zoom = newZoom
                    onCameraMoved()
                }
            }
            .pointerInput(ownTerritories, otherTerritories, pendingTerritories) {
                detectTapGestures { offset ->
                    val hit = findTerritoryAt(ownTerritories + pendingTerritories + otherTerritories, screenToGeo(offset, centerLat, centerLng, zoom, sizePx))
                    if (hit != null) onTerritoryClick(hit)
                }
            }
            .onSizeChanged { sizePx = Size(it.width.toFloat(), it.height.toFloat()) }
    ) {
        val width = size.width
        val height = size.height
        val scale = TILE * 2f.pow(zoom)
        val nx = Geo.normalizedX(centerLng)
        val ny = Geo.normalizedY(centerLat)
        val toScreen: (GeoPoint) -> Offset = { point ->
            Offset(
                ((Geo.normalizedX(point.lng) - nx) * scale + width / 2f).toFloat(),
                ((Geo.normalizedY(point.lat) - ny) * scale + height / 2f).toFloat()
            )
        }

        drawRect(tokens.mapLand, size = Size(width, height))
        drawGrid(tokens.mapGrid, width, height, scale)

        // 瓦片
        val z0 = floor(zoom).toInt().coerceIn(2, 19)
        val tileScale = 2f.pow(zoom - z0)
        val tilePx = TILE * tileScale
        val n = 1 shl z0
        val cxTile = nx * n
        val cyTile = ny * n
        val minX = floor(cxTile - (width / 2f) / tilePx).toInt() - 1
        val maxX = floor(cxTile + (width / 2f) / tilePx).toInt() + 1
        val minY = max(0, floor(cyTile - (height / 2f) / tilePx).toInt())
        val maxY = min(n - 1, floor(cyTile + (height / 2f) / tilePx).toInt())
        if (tileVersion >= 0) {
            for (tx in minX..maxX) {
                for (ty in minY..maxY) {
                    val wrappedX = ((tx % n) + n) % n
                    val bitmap = TileStore.get(z0, wrappedX, ty, tokens.dark) ?: continue
                    val left = ((tx - cxTile) * tilePx + width / 2f).toInt()
                    val top = ((ty - cyTile) * tilePx + height / 2f).toInt()
                    drawImage(
                        image = bitmap,
                        dstOffset = IntOffset(left, top),
                        dstSize = IntSize(tilePx.toInt() + 1, tilePx.toInt() + 1)
                    )
                }
            }
        }
        if (dimTilesInDark && tokens.dark) {
            drawRect(tokens.canvas.copy(alpha = 0.42f), size = Size(width, height))
        }

        // 他人领地
        if (showTerritories) {
            otherTerritories.forEach { territory ->
                drawTerritory(territory, tokens.mapOtherFill, tokens.mapOtherStroke, 1.2f, toScreen)
            }
            pendingTerritories.forEach { territory ->
                drawTerritory(territory, tokens.mapPendingFill, tokens.mapPendingStroke, 1.6f, toScreen, dashed = true)
            }
            ownTerritories.forEach { territory ->
                val own = tokens.sport(sport.wire)
                drawTerritory(territory, own.copy(alpha = 0.38f), own, 2.5f, toScreen)
            }
        }

        // 轨迹
        if (showTrack && track.size >= 2) {
            val path = Path()
            track.forEachIndexed { index, point ->
                val offset = toScreen(point)
                if (index == 0) path.moveTo(offset.x, offset.y) else path.lineTo(offset.x, offset.y)
            }
            drawPath(
                path,
                color = tokens.sport(sport.wire).copy(alpha = 0.35f),
                style = Stroke(width = 7.dp.toPx(), cap = StrokeCap.Round)
            )
            drawPath(
                path,
                color = tokens.sport(sport.wire),
                style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round)
            )
            track.firstOrNull()?.let {
                val start = toScreen(it)
                // 起点：空心圆环 + 中心点，不带方向（方向只属于当前位置）
                drawCircle(tokens.surface.copy(alpha = 0.92f), radius = 9.dp.toPx(), center = start)
                drawCircle(
                    tokens.sport(sport.wire).copy(alpha = 0.9f),
                    radius = 9.dp.toPx(),
                    center = start,
                    style = Stroke(width = 2.5.dp.toPx())
                )
                drawCircle(tokens.sport(sport.wire), radius = 3.dp.toPx(), center = start)
            }
        }

        // 我的位置
        if (myLocation != null) {
            val own = tokens.sport(sport.wire)
            val center = toScreen(myLocation)
            if (accuracyM != null && accuracyM > 1) {
                val radiusPx = (accuracyM / Geo.metersPerPixel(myLocation.lat, zoom.toDouble())).toFloat()
                drawCircle(own.copy(alpha = 0.14f), radius = radiusPx.coerceIn(8f, 160f), center = center)
            }
            if (!reduceMotion) {
                drawCircle(
                    own.copy(alpha = 0.20f * (1f - pulse)),
                    radius = 10.dp.toPx() + 22.dp.toPx() * pulse,
                    center = center
                )
            }
            if (myHeading != null) {
                // 当前位置：朝向箭头，按 bearing 旋转
                val tip = 12.dp.toPx()
                val back = 9.dp.toPx()
                val half = 7.dp.toPx()
                val arrow = Path().apply {
                    moveTo(center.x, center.y - tip)
                    lineTo(center.x - half, center.y + back)
                    lineTo(center.x, center.y + back * 0.45f)
                    lineTo(center.x + half, center.y + back)
                    close()
                }
                rotate(degrees = myHeading, pivot = center) {
                    drawCircle(tokens.surface.copy(alpha = 0.55f), radius = 11.dp.toPx(), center = center)
                    drawPath(
                        arrow,
                        tokens.surface,
                        style = Stroke(width = 3.5.dp.toPx(), join = StrokeJoin.Round)
                    )
                    drawPath(arrow, own)
                }
            } else {
                drawCircle(tokens.surface, radius = 8.dp.toPx(), center = center)
                drawCircle(own, radius = 5.5.dp.toPx(), center = center)
            }
        }

        // 领地名称
        if (showLabels && zoom >= 13.2f) {
            val paint = Paint().apply {
                isAntiAlias = true
                color = tokens.text.toArgb()
                textSize = with(density) { 11.sp.toPx() }
                typeface = android.graphics.Typeface.create(android.graphics.Typeface.SANS_SERIF, android.graphics.Typeface.BOLD)
                textAlign = Paint.Align.CENTER
            }
            val halo = Paint().apply {
                isAntiAlias = true
                color = tokens.surface.toArgb()
                textSize = with(density) { 11.sp.toPx() }
                typeface = paint.typeface
                textAlign = Paint.Align.CENTER
                style = Paint.Style.STROKE
                strokeWidth = with(density) { 2.5.dp.toPx() }
            }
            (ownTerritories + otherTerritories.filter { it.areaM2 > 20000 }).forEach { territory ->
                val name = territory.name ?: return@forEach
                val ring = territory.geometry?.polygons()?.firstOrNull()?.firstOrNull() ?: return@forEach
                val centroid = Geo.centroid(ring) ?: return@forEach
                val pos = toScreen(centroid)
                if (pos.x in 0f..width && pos.y in 0f..height) {
                    drawContext.canvas.nativeCanvas.drawText(name, pos.x, pos.y, halo)
                    drawContext.canvas.nativeCanvas.drawText(name, pos.x, pos.y, paint)
                }
            }
        }

        // 比例尺
        drawScaleBar(tokens, centerLat, zoom, height)
        // 归属
        val attribution = Paint().apply {
            isAntiAlias = true
            color = tokens.textTertiary.copy(alpha = 0.85f).toArgb()
            textSize = with(density) { 9.sp.toPx() }
        }
        drawContext.canvas.nativeCanvas.drawText(TileStore.attribution(tokens.dark), 10.dp.toPx(), height - 8.dp.toPx(), attribution)
    }
}

private fun DrawScope.drawGrid(color: Color, width: Float, height: Float, scale: Float) {
    val step = 56.dp.toPx()
    var x = 0f
    while (x < width) {
        drawLine(color.copy(alpha = 0.5f), Offset(x, 0f), Offset(x, height), strokeWidth = 1f)
        x += step
    }
    var y = 0f
    while (y < height) {
        drawLine(color.copy(alpha = 0.5f), Offset(0f, y), Offset(width, y), strokeWidth = 1f)
        y += step
    }
}

private fun DrawScope.drawTerritory(
    territory: Territory,
    fill: Color,
    stroke: Color,
    strokeWidthDp: Float,
    toScreen: (GeoPoint) -> Offset,
    dashed: Boolean = false
) {
    val polygons = territory.geometry?.polygons() ?: emptyList()
    for (polygon in polygons) {
        if (polygon.isEmpty()) continue
        val path = Path()
        polygon.forEachIndexed { index, ring ->
            if (ring.isEmpty()) return@forEachIndexed
            val first = toScreen(ring.first())
            path.moveTo(first.x, first.y)
            for (i in 1 until ring.size) {
                val offset = toScreen(ring[i])
                path.lineTo(offset.x, offset.y)
            }
            path.close()
            if (index > 0) {
                // 洞也按 even-odd 绘制。
            }
        }
        path.fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
        drawPath(path, color = fill)
        drawPath(
            path,
            color = stroke,
            style = Stroke(
                width = strokeWidthDp.dp.toPx(),
                cap = StrokeCap.Round,
                pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(10f, 8f)) else null
            )
        )
    }
}

private fun DrawScope.drawScaleBar(tokens: com.landenclosure.app.ui.theme.ThemeTokens, lat: Double, zoom: Float, height: Float) {
    val metersPerPx = Geo.metersPerPixel(lat, zoom.toDouble())
    val maxPx = 64.dp.toPx()
    val maxMeters = maxPx * metersPerPx
    val nice = niceDistance(maxMeters)
    val px = (nice / metersPerPx).toFloat().coerceAtMost(maxPx)
    val x = 12.dp.toPx()
    val y = height - 30.dp.toPx()
    drawLine(tokens.textSecondary.copy(alpha = 0.8f), Offset(x, y), Offset(x + px, y), strokeWidth = 1.5.dp.toPx())
    drawLine(tokens.textSecondary.copy(alpha = 0.8f), Offset(x, y - 4.dp.toPx()), Offset(x, y + 4.dp.toPx()), strokeWidth = 1.5.dp.toPx())
    drawLine(tokens.textSecondary.copy(alpha = 0.8f), Offset(x + px, y - 4.dp.toPx()), Offset(x + px, y + 4.dp.toPx()), strokeWidth = 1.5.dp.toPx())
    val paint = Paint().apply {
        isAntiAlias = true
        color = tokens.textSecondary.toArgb()
        textSize = 10.sp.toPx()
    }
    val label = if (nice >= 1000) "${(nice / 1000).toInt()} km" else "${nice.toInt()} m"
    drawContext.canvas.nativeCanvas.drawText(label, x, y - 6.dp.toPx(), paint)
}

private fun niceDistance(meters: Double): Double {
    val candidates = doubleArrayOf(10.0, 20.0, 50.0, 100.0, 200.0, 500.0, 1000.0, 2000.0, 5000.0, 10000.0, 20000.0)
    var last = candidates[0]
    for (candidate in candidates) {
        if (candidate <= meters) last = candidate else return last
    }
    return last
}

private fun screenToGeo(offset: Offset, centerLat: Double, centerLng: Double, zoom: Float, size: Size): GeoPoint {
    if (size.width <= 0f) return GeoPoint(centerLat, centerLng)
    val scale = TILE * 2f.pow(zoom)
    val nx = Geo.normalizedX(centerLng) + (offset.x - size.width / 2f) / scale
    val ny = Geo.normalizedY(centerLat) + (offset.y - size.height / 2f) / scale
    return GeoPoint(Geo.latFromNormalizedY(ny), Geo.lngFromNormalizedX(nx))
}
