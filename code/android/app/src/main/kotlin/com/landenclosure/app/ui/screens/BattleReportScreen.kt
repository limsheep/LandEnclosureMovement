package com.landenclosure.app.ui.screens

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.key
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.Territory
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.map.BattleMapShot
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * 战报 2.5：与鸿蒙共用同一份 H5Pro 战报，Android 只提供 WebView 容器与数据/保存/分享桥。
 */
@Composable
fun BattleReportScreen(
    app: LandApp,
    territoryId: String,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    var territory by remember { mutableStateOf<Territory?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableStateOf(0) }

    LaunchedEffect(territoryId, reloadKey) {
        loading = true
        error = null
        runCatching { app.api.territory(territoryId) }
            .onSuccess { territory = it }
            .onFailure { error = it.message ?: "读不到这块地" }
        loading = false
    }

    BackHandler(onBack = onBack)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens().canvas)
            .statusBarsPadding()
    ) {
        val current = territory
        when {
            loading -> LoadingBlock(modifier = Modifier.align(Alignment.Center))
            error != null -> EmptyState(
                title = "没能生成战报",
                message = error.orEmpty(),
                actionLabel = "重试",
                onAction = { reloadKey += 1 },
                modifier = Modifier.align(Alignment.Center)
            )
            current == null -> EmptyState(
                title = "没有这块地",
                message = "它可能已经被整块划走了。",
                actionLabel = "返回",
                onAction = onBack,
                modifier = Modifier.align(Alignment.Center)
            )
            else -> key(current.id) { BattleWebView(context, current, onBack) }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun BattleWebView(context: Context, territory: Territory, onBack: () -> Unit) {
    val json = remember(territory) {
        val base = Json.parseToJsonElement(
            Json.encodeToString(Territory.serializer(), territory)
        ).jsonObject
        val ring = territory.geometry?.polygons()?.firstOrNull()?.firstOrNull().orEmpty()
        val ringJson = buildJsonArray {
            ring.forEach { point ->
                add(buildJsonArray {
                    add(kotlinx.serialization.json.JsonPrimitive(point.lng))
                    add(kotlinx.serialization.json.JsonPrimitive(point.lat))
                })
            }
        }
        JsonObject(base + ("ring" to ringJson)).toString()
    }
    val bridge = remember(territory) { BattleJsBridge(context, territory, json, onBack) }
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            WebView(ctx).apply {
                setBackgroundColor(0xFF10120F.toInt())
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = true
                settings.allowContentAccess = true
                settings.allowFileAccessFromFileURLs = true
                settings.allowUniversalAccessFromFileURLs = true
                settings.mediaPlaybackRequiresUserGesture = false
                webViewClient = WebViewClient()
                addJavascriptInterface(bridge, "BattleBridge")
                bridge.webView = this
                loadUrl("file:///android_asset/battle-report/index.html?id=${Uri.encode(territory.id)}")
            }
        }
    )
}

private class BattleJsBridge(
    private val context: Context,
    private val territory: Territory,
    private val territoryJson: String,
    private val onBack: () -> Unit
) {
    private val main = Handler(Looper.getMainLooper())
    var webView: WebView? = null

    /** 同一次战报只出一次图；瓦片失败不缓存，H5 若重试仍可再取。 */
    @Volatile
    private var mapShotJson: String? = null

    @JavascriptInterface
    fun getBattle(id: String?): String = territoryJson

    /**
     * 圈内地图底图：与鸿蒙约定同一份契约 `{dataUrl,width,height,points}`。
     * 桥方法运行在 WebView 的 JavaBridge 线程，允许阻塞；6s 内取不到就返回 null，
     * H5 会回退 SIGNAL 轮廓并置灰开关，不阻断保存/分享（PRD BATTLE-H5PRO:172）。
     */
    @JavascriptInterface
    @Synchronized
    fun getMap(id: String?): String? {
        mapShotJson?.let { return it }
        val json = runCatching {
            runBlocking { withTimeoutOrNull(6_000) { BattleMapShot.render(territory) } }
        }.getOrNull() ?: return null
        mapShotJson = json
        return json
    }

    /**
     * 卡面截图：H5 给 CSS rect（见 export-flow.js），这里按 rect 裁出卡面后
     * 统一归一到 1080×1440（PRD BATTLE-H5PRO 的 3:4 出图规格）。
     * 保存到相册（saveImage）与系统分享（shareImage）都复用这份 dataUrl，尺寸天然一致。
     */
    @JavascriptInterface
    fun capturePage(rectJson: String?): String? {
        val view = webView ?: return null
        val latch = CountDownLatch(1)
        var dataUrl: String? = null
        view.post {
            try {
                val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
                view.draw(Canvas(bitmap))
                val density = context.resources.displayMetrics.density
                val rect = runCatching { JSONObject(rectJson.orEmpty()) }.getOrNull()
                val x = ((rect?.optDouble("x", 0.0) ?: 0.0) * density).toInt().coerceIn(0, bitmap.width - 1)
                val y = ((rect?.optDouble("y", 0.0) ?: 0.0) * density).toInt().coerceIn(0, bitmap.height - 1)
                val w = ((rect?.optDouble("width", view.width.toDouble() / density) ?: (view.width.toDouble() / density)) * density).toInt().coerceAtLeast(1)
                val h = ((rect?.optDouble("height", view.height.toDouble() / density) ?: (view.height.toDouble() / density)) * density).toInt().coerceAtLeast(1)
                val crop = Bitmap.createBitmap(bitmap, x, y, w.coerceAtMost(bitmap.width - x), h.coerceAtMost(bitmap.height - y))
                val shot = BattleExport.normalize(crop)
                val out = ByteArrayOutputStream()
                shot.compress(Bitmap.CompressFormat.PNG, 100, out)
                dataUrl = "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                shot.recycle()
                if (crop !== bitmap) crop.recycle()
                bitmap.recycle()
            } finally {
                latch.countDown()
            }
        }
        latch.await(4, TimeUnit.SECONDS)
        return dataUrl
    }

    @JavascriptInterface
    fun saveImage(dataUrl: String?): String? {
        val uri = saveDataUrl(context, dataUrl) ?: return null
        return uri.toString()
    }

    @JavascriptInterface
    fun shareImage(dataUrl: String?, text: String?): Boolean {
        val uri = saveDataUrl(context, dataUrl) ?: return false
        main.post {
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                if (!text.isNullOrBlank()) putExtra(Intent.EXTRA_TEXT, text)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(send, "分享战报").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        return true
    }

    @JavascriptInterface
    fun back() {
        main.post(onBack)
    }

    @JavascriptInterface
    fun track(event: String?, props: String?) {
        // 埋点不阻断主流程，服务端事件后续接入。
    }

    private fun saveDataUrl(context: Context, dataUrl: String?): Uri? {
        val base64 = dataUrl?.substringAfter(',', "")?.takeIf { it.isNotBlank() } ?: return null
        val bytes = runCatching { Base64.decode(base64, Base64.DEFAULT) }.getOrNull() ?: return null
        val name = "battle-${System.currentTimeMillis()}.png"
        return runCatching {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/圈地运动")
                }
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { it.write(bytes) }
            uri
        }.getOrNull()
    }
}
