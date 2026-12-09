package com.landenclosure.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.data.formatDuration
import com.landenclosure.app.data.formatSpeed
import com.landenclosure.app.data.Geo
import com.landenclosure.app.data.GeoPoint
import com.landenclosure.app.data.sportConfig
import com.landenclosure.app.ui.components.AppDialog
import com.landenclosure.app.ui.components.BottomSheetSurface
import com.landenclosure.app.ui.components.CircleIconButton
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.SecondaryButton
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.map.MapCanvas
import com.landenclosure.app.ui.map.MapFocus
import kotlinx.coroutines.launch
import com.landenclosure.app.ui.theme.Radius

@Composable
fun WorkoutScreen(
    app: LandApp,
    onFinished: () -> Unit,
    onExit: () -> Unit,
    onCollapse: () -> Unit = onExit
) {
    val tokens = tokens()
    val type = type()
    val active by app.workout.active.collectAsState()
    val points by app.workout.points.collectAsState()
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val view = LocalView.current

    var showExitSheet by remember { mutableStateOf(false) }
    var showFinishConfirm by remember { mutableStateOf(false) }
    var finishing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var follow by remember { mutableStateOf(true) }
    var focusedOnce by remember { mutableStateOf(false) }
    var focus by remember { mutableStateOf<MapFocus?>(null) }
    var heading by remember { mutableStateOf<Float?>(null) }

    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }

    // 朝向只用来画当前位置箭头；站着不动时保留上一次朝向，避免箭头乱转。
    // 有些机型（尤其模拟器）不回报 bearing，用相邻两个定位点自己算一次。
    LaunchedEffect(Unit) {
        var previous: GeoPoint? = null
        app.location.updates().collect { fix ->
            val current = fix.geo()
            val reported = if (fix.bearing.isFinite() && fix.speed > 0.6) fix.bearing.toFloat() else null
            val derived = previous
                ?.takeIf { Geo.distance(it.lat, it.lng, current.lat, current.lng) >= 3.0 }
                ?.let { from ->
                    val north = current.lat - from.lat
                    val east = (current.lng - from.lng) * kotlin.math.cos(Math.toRadians(current.lat))
                    val degrees = Math.toDegrees(kotlin.math.atan2(east, north)).toFloat()
                    (degrees + 360f) % 360f
                }
            (reported ?: derived)?.let { heading = it }
            previous = current
        }
    }

    val last = points.lastOrNull()
    // 只有第一次进入时把地图拉到 16.5；之后只跟随平移，缩放交给用户手势。
    LaunchedEffect(last?.lat, last?.lng, follow) {
        if (follow && last != null) {
            focus = MapFocus(last.lat, last.lng, if (focusedOnce) null else 16.5f, System.nanoTime())
            focusedOnce = true
        }
    }

    BackHandler {
        // 系统返回 = 收起记录页（记录继续），不是放弃
        if (active != null) onCollapse() else onExit()
    }

    Box(modifier = Modifier.fillMaxSize().background(tokens.canvas)) {
        MapCanvas(
            modifier = Modifier.fillMaxSize(),
            initialLat = last?.lat ?: 30.2741,
            initialLng = last?.lng ?: 120.1551,
            initialZoom = 16f,
            track = points.map { it.geo() },
            sport = active?.sport ?: app.appState.selectedSport.value,
            myLocation = last?.geo(),
            myHeading = heading,
            accuracyM = last?.accuracy,
            focus = focus,
            showTerritories = false,
            showLabels = false,
            onCameraMoved = { follow = false }
        )

        val current = active
        if (current == null) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .padding(20.dp),
                verticalArrangement = Arrangement.Center
            ) {
                EmptyState(
                    title = "没有进行中的运动",
                    message = "可能已经结算，或记录被系统回收。回到地图开始一次新的记录。",
                    actionLabel = "回到地图",
                    onAction = onExit
                )
            }
            return@Box
        }

        // 顶部
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp)
        ) {
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircleIconButton(
                    icon = Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "返回",
                    onClick = { showExitSheet = true }
                )
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${current.sport.label} · ${if (current.paused) "已暂停" else "记录中"}",
                        style = type.h3,
                        color = tokens.text
                    )
                    Text(
                        text = if (current.pendingUpload > 0) "待同步 ${current.pendingUpload} 点" else "轨迹已同步",
                        style = type.micro,
                        color = if (current.pendingUpload > 0) tokens.walk else tokens.textTertiary
                    )
                }
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(if (current.paused) tokens.walk else tokens.run)
                )
                Spacer(Modifier.width(8.dp))
                CircleIconButton(
                    icon = Icons.Rounded.KeyboardArrowDown,
                    contentDescription = "收起，继续记录",
                    onClick = onCollapse,
                    size = 40.dp
                )
                Spacer(Modifier.width(6.dp))
                CircleIconButton(
                    icon = Icons.Rounded.MyLocation,
                    contentDescription = "跟随位置",
                    onClick = { follow = !follow },
                    tint = if (follow) tokens.ride else tokens.textSecondary,
                    size = 40.dp
                )
            }

            Spacer(Modifier.height(14.dp))
            GlassCard {
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = formatDistance(current.distanceM),
                        style = type.display.copy(fontWeight = FontWeight.SemiBold),
                        color = tokens.text,
                        modifier = Modifier.weight(1f)
                    )
                    Column(horizontalAlignment = Alignment.End) {
                        Text(text = formatDuration(current.elapsedS.toDouble()), style = type.h3, color = tokens.text)
                        Text(text = "用时", style = type.micro, color = tokens.textTertiary)
                    }
                }
                Spacer(Modifier.height(14.dp))
                Row(modifier = Modifier.fillMaxWidth()) {
                    MiniStat("均速", formatSpeed(if (current.movingS > 0) current.distanceM / current.movingS * 3.6 else null), tokens.ride, Modifier.weight(1f))
                    MiniStat("围合", formatArea(current.previewAreaM2), tokens.accent, Modifier.weight(1f))
                    MiniStat("点数", "${current.pointCount}", tokens.textSecondary, Modifier.weight(1f))
                }
            }
        }

        // 底部
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 20.dp)
        ) {
            if (current.signalWeak) {
                InlineBanner(
                    text = "GPS 信号弱，轨迹可能不准确",
                    tone = com.landenclosure.app.ui.components.BannerTone.Warning
                )
                Spacer(Modifier.height(8.dp))
            }
            val config = sportConfig(current.sport)
            val hint = when {
                current.canClose -> "已围合 · ${formatArea(current.previewAreaM2)}，可以回到起点收口"
                current.closeButSmall -> "已围合，但面积不足 ${formatArea(config.minAreaM2)}"
                current.needCloserM > 0 -> "距收口还差 ${formatDistance(current.needCloserM)}"
                else -> "沿路线围出一圈，回到起点附近即可收口"
            }
            InlineBanner(
                text = hint,
                tone = if (current.canClose) com.landenclosure.app.ui.components.BannerTone.Success else com.landenclosure.app.ui.components.BannerTone.Info
            )
            Spacer(Modifier.height(12.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                SecondaryButton(
                    text = if (current.paused) "继续" else "暂停",
                    onClick = {
                        scope.launch {
                            runCatching { if (current.paused) app.workout.resume() else app.workout.pause() }
                                .onFailure { error = it.message }
                        }
                    },
                    modifier = Modifier.weight(1f)
                )
                PrimaryButton(
                    text = "结束",
                    onClick = { showFinishConfirm = true },
                    modifier = Modifier.weight(1f),
                    container = tokens.sport(current.sport.wire),
                    contentColor = tokens.onSport(current.sport.wire)
                )
            }
        }

        error?.let { message ->
            AppDialog(
                title = "操作未完成",
                message = message,
                confirmLabel = "知道了",
                onConfirm = { error = null },
                onDismiss = { error = null }
            )
        }

        if (showFinishConfirm) {
            val stateText = when {
                current.canClose && current.previewAreaM2 >= 100 -> "已围合，预览面积 ${"%.0f".format(current.previewAreaM2)} m²，结束后可生成领地。"
                current.canClose -> "已围合，但面积只有 ${"%.0f".format(current.previewAreaM2)} m²，可能小于最小领地面积。"
                current.needCloserM > 0 -> "还没有回到起点附近，距收口约 ${"%.0f".format(current.needCloserM)} m；现在结束会按未闭合记录保存。"
                else -> "轨迹还不满足收口条件；现在结束会保存记录，但不会生成领地。"
            }
            AppDialog(
                title = "结束本次记录？",
                message = "$stateText\n\n已记录 ${current.pointCount} 个点 · ${"%.2f".format(current.distanceM / 1000)} km。若服务端判定未闭合或面积不足，会明确提示原因。",
                confirmLabel = "结束并结算",
                onConfirm = {
                    showFinishConfirm = false
                    finishing = true
                    scope.launch {
                        runCatching { app.workout.finish() }
                            .onSuccess { display ->
                                app.appState.rememberSettlement(display)
                                finishing = false
                                onFinished()
                            }
                            .onFailure {
                                finishing = false
                                error = it.message ?: "结算失败，请检查网络后重试"
                            }
                    }
                },
                onDismiss = { showFinishConfirm = false }
            )
        }

        if (finishing) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(tokens.canvas.copy(alpha = 0.55f)),
                contentAlignment = Alignment.Center
            ) {
                GlassCard {
                    Text(text = "正在结算…", style = type.h3, color = tokens.text)
                    Spacer(Modifier.height(6.dp))
                    Text(text = "上传轨迹并计算领地", style = type.caption, color = tokens.textSecondary)
                }
            }
        }

        if (showExitSheet) {
            BottomSheetSurface(onDismiss = { showExitSheet = false }) {
                Text(text = "离开记录页", style = type.h2, color = tokens.text)
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "记录不会中断。可以收起页面去用别的功能，回来接着看；也可以暂停，或直接放弃本次记录。",
                    style = type.bodySmall,
                    color = tokens.textSecondary
                )
                Spacer(Modifier.height(20.dp))
                PrimaryButton(
                    text = "收起，继续记录",
                    onClick = {
                        showExitSheet = false
                        onCollapse()
                    }
                )
                Spacer(Modifier.height(10.dp))
                SecondaryButton(
                    text = if (current.paused) "继续记录" else "暂停并退出",
                    onClick = {
                        showExitSheet = false
                        scope.launch {
                            runCatching { if (!current.paused) app.workout.pause() }
                            onExit()
                        }
                    }
                )
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(Radius.LG))
                        .clickable {
                            showExitSheet = false
                            scope.launch {
                                runCatching { app.workout.discard() }
                                onExit()
                            }
                        }
                        .padding(14.dp),
                    horizontalArrangement = Arrangement.Center
                ) {
                    Text(text = "放弃本次记录", style = type.bodySmall, color = tokens.danger, fontWeight = FontWeight.Medium)
                }
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

@Composable
private fun MiniStat(label: String, value: String, color: androidx.compose.ui.graphics.Color, modifier: Modifier = Modifier) {
    val tokens = tokens()
    val type = type()
    Column(modifier = modifier) {
        Text(text = value, style = type.h3, color = tokens.text)
        Text(text = label, style = type.micro, color = color.copy(alpha = 0.9f))
    }
}
