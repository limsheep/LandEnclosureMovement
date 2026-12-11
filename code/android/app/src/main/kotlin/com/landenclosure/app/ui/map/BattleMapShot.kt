package com.landenclosure.app.ui.map

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.util.Base64
import android.util.Log
import com.landenclosure.app.data.Geo
import com.landenclosure.app.data.GeoPoint
import com.landenclosure.app.data.Territory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * 战报「圈内地图」的离屏出图：把领地外接矩形内的真实瓦片拼成一张位图，
 * 连同归一化轮廓点一起交给 H5 裁切（PRD：`map = { imageUrl | dataUrl, width, height, points }`）。
 *
 * 与 [MapCanvas] 共用 [TileStore] 的瓦片源与缓存，不引入任何地图 SDK / 新依赖；
 * 任一瓦片取不到就整体返回 null，由 H5 回退到 SIGNAL 轮廓并置灰开关（不阻断保存/分享）。
 */
object BattleMapShot {
    /** 卡面地图区 320×142 的整数倍画幅，保证 H5 按宽度缩放时误差 < 0.2px。 */
    const val WIDTH = 720
    const val HEIGHT = 320

    private const val TAG = "BattleMapShot"
    private const val TILE = 256.0

    /** 出图允许的缩放范围：小于 2 张不出图（领地过大），大于 18 无瓦片。 */
    private const val MIN_ZOOM = 2
    private const val MAX_ZOOM = 18

    /** 四周留白，避免轮廓正好贴边被 H5 裁掉。 */
    private const val PADDING = 0.08

    /** 单次桥调用最多返回 1.4MB，留 0.1MB 余量给 JSON 包装（PRD 上限 1.5MB）。 */
    private const val MAX_DATA_URL_BYTES = 1_400_000

    /**
     * 渲染领地底图。成功返回可直接交给 H5 的 JSON 字符串：
     * `{"dataUrl":"data:image/png;base64,…","width":720,"height":320,"points":[[u,v],…]}`；
     * 无障碍（无轮廓、瓦片取不到、领地超出画幅）时返回 null。
     */
    suspend fun render(territory: Territory, dark: Boolean = false): String? = withContext(Dispatchers.IO) {
        val ring = outerRing(territory)
        if (ring == null) {
            Log.w(TAG, "getMap: territory ${territory.id} has no usable ring")
            return@withContext null
        }
        val bbox = Geo.bboxOf(ring)
        if (bbox == null) {
            Log.w(TAG, "getMap: territory ${territory.id} bbox empty")
            return@withContext null
        }

        val nxMin = Geo.normalizedX(bbox.minLng)
        val nxMax = Geo.normalizedX(bbox.maxLng)
        val nyNorth = Geo.normalizedY(bbox.maxLat)
        val nySouth = Geo.normalizedY(bbox.minLat)
        val dx = (nxMax - nxMin).coerceAtLeast(1e-9)
        val dy = (nySouth - nyNorth).coerceAtLeast(1e-9)

        val usableW = WIDTH * (1 - 2 * PADDING)
        val usableH = HEIGHT * (1 - 2 * PADDING)
        val fitZoom = floor(log2(min(usableW / (dx * TILE), usableH / (dy * TILE))))
        val zoom = fitZoom.toInt().coerceIn(MIN_ZOOM, MAX_ZOOM)
        val scale = TILE * 2.0.pow(zoom)

        // 缩到最小级别仍放不下（跨洲/跨洋的异常轮廓）：不出半张图，直接降级。
        if (dx * scale > WIDTH + 0.5 || dy * scale > HEIGHT + 0.5) {
            Log.w(TAG, "getMap: territory ${territory.id} too large at z=$zoom")
            return@withContext null
        }

        val worldCenterX = (nxMin + nxMax) / 2 * scale
        val worldCenterY = (nyNorth + nySouth) / 2 * scale
        val left = worldCenterX - WIDTH / 2.0
        val top = worldCenterY - HEIGHT / 2.0

        val n = 1 shl zoom
        val firstX = floor(left / TILE).toInt()
        val lastX = floor((left + WIDTH - 1) / TILE).toInt()
        val firstY = floor(top / TILE).toInt().coerceAtLeast(0)
        val lastY = floor((top + HEIGHT - 1) / TILE).toInt().coerceAtMost(n - 1)
        val cols = lastX - firstX + 1
        val rows = lastY - firstY + 1
        if (cols <= 0 || rows <= 0 || cols > 8 || rows > 6) {
            Log.w(TAG, "getMap: tile grid $cols×$rows out of range z=$zoom")
            return@withContext null
        }

        val tiles = coroutineScope {
            (firstY..lastY).flatMap { ty ->
                (firstX..lastX).map { tx -> tx to ty }
            }.map { (tx, ty) ->
                async {
                    val wrappedX = ((tx % n) + n) % n
                    Triple(tx, ty, TileStore.fetchNow(zoom, wrappedX, ty, dark))
                }
            }.awaitAll()
        }

        val missing = tiles.count { it.third == null }
        if (missing > 0) {
            Log.w(TAG, "getMap: $missing/${tiles.size} tiles unavailable at z=$zoom")
            return@withContext null
        }

        val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bitmap)
            canvas.drawColor(0xFF10120F.toInt())
            val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
            for ((tx, ty, tile) in tiles) {
                val x = (tx * TILE - left).roundToInt()
                val y = (ty * TILE - top).roundToInt()
                // 瓦片同时是 TileStore 缓存里的 ImageBitmap，不能 recycle，否则地图页会画到已回收位图。
                canvas.drawBitmap(tile!!, null, Rect(x, y, x + TILE.toInt(), y + TILE.toInt()), paint)
            }

            // 领地轮廓与底图用同一套变换，保证 H5 的描边/裁切和图上地理边界像素级重合。
            val path = Path()
            ring.forEachIndexed { index, point ->
                val x = (Geo.normalizedX(point.lng) * scale - left).toFloat()
                val y = (Geo.normalizedY(point.lat) * scale - top).toFloat()
                if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            path.close()
            canvas.drawPath(
                path,
                Paint().apply {
                    isAntiAlias = true
                    style = Paint.Style.FILL
                    color = 0x2EC8FF4D // #c8ff4d @ 18%
                }
            )
            canvas.drawPath(
                path,
                Paint().apply {
                    isAntiAlias = true
                    style = Paint.Style.STROKE
                    strokeWidth = 3f
                    strokeJoin = Paint.Join.ROUND
                    color = 0xFFC8FF4D.toInt()
                }
            )

            val dataUrl = encode(bitmap)
            val points = JSONArray()
            ring.forEach { point ->
                val u = ((Geo.normalizedX(point.lng) * scale - left) / WIDTH * 1_000_000).roundToLong() / 1_000_000.0
                val v = ((Geo.normalizedY(point.lat) * scale - top) / HEIGHT * 1_000_000).roundToLong() / 1_000_000.0
                points.put(JSONArray().put(u).put(v))
            }
            val json = JSONObject()
                .put("dataUrl", dataUrl)
                .put("width", WIDTH)
                .put("height", HEIGHT)
                .put("points", points)
                .put("attribution", TileStore.attribution(dark))
                .toString()
            Log.d(
                TAG,
                "getMap: z=$zoom grid=$cols×$rows points=${ring.size} dataUrl=${dataUrl.length}B"
            )
            json
        } catch (error: Exception) {
            Log.w(TAG, "getMap: render failed", error)
            null
        } finally {
            bitmap.recycle()
        }
    }

    /** 外环（第一个多边形的第一个环），与战报 H5 读取的 `ring` 完全一致。 */
    private fun outerRing(territory: Territory): List<GeoPoint>? =
        territory.geometry?.polygons()
            ?.asSequence()
            ?.mapNotNull { it.firstOrNull() }
            ?.firstOrNull { it.size >= 3 }

    /** PNG 优先；超 1.4MB 时降级 JPEG，保证整条桥消息不超 PRD 的 1.5MB 上限。 */
    private fun encode(bitmap: Bitmap): String {
        val png = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, png)
        val pngBytes = png.toByteArray()
        if (pngBytes.size <= MAX_DATA_URL_BYTES) {
            return "data:image/png;base64," + Base64.encodeToString(pngBytes, Base64.NO_WRAP)
        }
        val jpeg = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 84, jpeg)
        return "data:image/jpeg;base64," + Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP)
    }
}
