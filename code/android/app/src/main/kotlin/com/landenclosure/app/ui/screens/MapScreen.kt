package com.landenclosure.app.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.ActiveWorkout
import com.landenclosure.app.data.Fix
import com.landenclosure.app.data.Geo
import com.landenclosure.app.data.GeoPoint
import com.landenclosure.app.data.LineageEvent
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.Territory
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDay
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.data.sportConfig
import com.landenclosure.app.ui.components.AppDialog
import com.landenclosure.app.ui.components.BottomSheetSurface
import com.landenclosure.app.ui.components.CircleIconButton
import com.landenclosure.app.ui.components.DividerLine
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.SettingRow
import com.landenclosure.app.ui.components.SportSegmented
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.map.MapCanvas
import com.landenclosure.app.ui.map.MapFocus
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt
import com.landenclosure.app.ui.theme.Radius

@Composable
fun MapScreen(
    app: LandApp,
    onStartWorkout: () -> Unit,
    onResumeWorkout: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenLeaderboard: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenChronicle: (String) -> Unit = {},
    onOpenBattle: (String) -> Unit = {}
) {
    val tokens = tokens()
    val type = type()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sport by app.appState.selectedSport.collectAsState()
    val me by app.appState.me.collectAsState()
    val offline by app.appState.offline.collectAsState()
    val unread by app.appState.unread.collectAsState()
    val territories by app.appState.territories.collectAsState()
    val truncated by app.appState.territoriesTruncated.collectAsState()
    val loading by app.appState.territoriesLoading.collectAsState()
    val active by app.workout.active.collectAsState()
    val labels by app.settings.mapLabels.collectAsState()

    var selected by remember { mutableStateOf<Territory?>(null) }
    var showLegend by remember { mutableStateOf(false) }
    var showStartConfirm by remember { mutableStateOf(false) }
    var showPermissionHelp by remember { mutableStateOf(false) }
    var permissionDenied by remember { mutableStateOf(false) }
    var myFix by remember { mutableStateOf<Fix?>(null) }
    var focus by remember { mutableStateOf<MapFocus?>(null) }
    var lastBbox by remember { mutableStateOf<Geo.BoundingBox?>(null) }
    var lastZoom by remember { mutableStateOf(13.0) }

    fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        val granted = result.values.any { it }
        permissionDenied = !granted
        if (granted) {
            app.appState.refreshUnread()
        }
    }

    LaunchedEffect(Unit) {
        if (!hasLocationPermission()) {
            permissionLauncher.launch(
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                )
            )
        }
    }

    LaunchedEffect(Unit) {
        app.location.lastKnown()?.let { fix ->
            myFix = fix
            if (focus == null) {
                focus = MapFocus(fix.lat, fix.lng, 15f, System.nanoTime())
            }
        }
    }

    LaunchedEffect(Unit) {
        if (!hasLocationPermission()) return@LaunchedEffect
        app.location.updates().collect { fix -> myFix = fix }
    }

    val mineId = me?.user?.id
    val own = remember(territories, mineId) {
        territories.filter { mineId != null && it.owner.id == mineId }
    }
    val others = remember(territories, mineId) {
        territories.filter { mineId == null || it.owner.id != mineId }
    }

    Box(modifier = Modifier.fillMaxSize().background(tokens.canvas)) {
        MapCanvas(
            modifier = Modifier.fillMaxSize(),
            initialLat = focus?.lat ?: 30.2741,
            initialLng = focus?.lng ?: 120.1551,
            initialZoom = 15f,
            ownTerritories = own,
            otherTerritories = others,
            track = app.workout.points.collectAsState().value.map { it.geo() },
            sport = sport,
            myLocation = myFix?.geo() ?: active?.lastPoint,
            accuracyM = myFix?.accuracy,
            focus = focus,
            showLabels = labels,
            onViewportChange = { bbox, zoom ->
                lastBbox = bbox
                lastZoom = zoom
                app.appState.requestTerritories(bbox.toList(), zoom.roundToInt())
            },
            onTerritoryClick = { selected = it },
            onCameraMoved = { }
        )

        // 顶部
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp)
        ) {
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "圈地运动",
                        style = type.caption,
                        color = tokens.textSecondary
                    )
                    Text(
                        text = "${sport.label}领地",
                        style = type.h1,
                        color = tokens.text
                    )
                }
                CircleIconButton(
                    icon = Icons.Rounded.EmojiEvents,
                    contentDescription = "排行榜",
                    onClick = onOpenLeaderboard
                )
                Spacer(Modifier.width(8.dp))
                Box {
                    CircleIconButton(
                        icon = Icons.Rounded.Notifications,
                        contentDescription = "通知",
                        onClick = onOpenNotifications
                    )
                    if (unread > 0) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(top = 6.dp, end = 6.dp)
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(tokens.run)
                        )
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                SportSegmented(selected = sport, onSelect = { app.appState.selectSport(it) })
                Spacer(Modifier.weight(1f))
                CircleIconButton(
                    icon = Icons.Rounded.Settings,
                    contentDescription = "设置",
                    onClick = onOpenSettings,
                    size = 38.dp
                )
            }
            if (offline) {
                Spacer(Modifier.height(10.dp))
                InlineBanner(
                    text = "网络不可用，正在显示缓存领地",
                    tone = com.landenclosure.app.ui.components.BannerTone.Warning,
                    actionLabel = "重试",
                    onAction = { app.appState.requestTerritories(lastBbox?.toList() ?: emptyList(), lastZoom.roundToInt(), true) }
                )
            }
            if (permissionDenied) {
                Spacer(Modifier.height(10.dp))
                InlineBanner(
                    text = "需要定位权限才能记录轨迹",
                    tone = com.landenclosure.app.ui.components.BannerTone.Danger,
                    actionLabel = "去授权",
                    onAction = { permissionLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
                )
            }
        }

        // 右侧工具
        Column(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            CircleIconButton(
                icon = Icons.Rounded.MyLocation,
                contentDescription = "定位到我的位置",
                onClick = {
                    if (!hasLocationPermission()) {
                        permissionLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                        return@CircleIconButton
                    }
                    val fix = myFix
                    if (fix != null) {
                        focus = MapFocus(fix.lat, fix.lng, 16f, System.nanoTime())
                    } else {
                        app.appState.say("正在获取位置…")
                    }
                }
            )
            CircleIconButton(
                icon = Icons.Rounded.Refresh,
                contentDescription = "刷新领地",
                onClick = {
                    app.appState.requestTerritories(lastBbox?.toList() ?: emptyList(), lastZoom.roundToInt(), true)
                }
            )
            CircleIconButton(
                icon = Icons.Rounded.Layers,
                contentDescription = "图例",
                onClick = { showLegend = true }
            )
        }

        // 底部卡片
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 80.dp)
                .navigationBarsPadding()
        ) {
            val layer = app.appState.layer(sport)
            GlassCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "累计${sport.label}领地",
                            style = type.caption,
                            color = tokens.textSecondary
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = formatArea(layer.areaM2),
                            style = type.h1.copy(fontWeight = FontWeight.SemiBold),
                            color = tokens.text
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "${layer.territoryCount} 块 · 已收口 ${layer.closedCount} 次 · ${formatDistance(layer.distanceM)}",
                            style = type.caption,
                            color = tokens.textTertiary
                        )
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        if (active != null) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(Radius.Pill))
                                    .background(tokens.sport(active!!.sport.wire))
                                    .clickable(onClick = onResumeWorkout)
                                    .padding(horizontal = 18.dp, vertical = 14.dp)
                            ) {
                                Text(
                                    text = "继续运动",
                                    style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = tokens.onSport(active!!.sport.wire)
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = "${formatDistance(active!!.distanceM)} · 记录中",
                                style = type.micro,
                                color = tokens.textTertiary
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .size(64.dp)
                                    .clip(CircleShape)
                                    .background(tokens.sport(sport.wire))
                                    .clickable {
                                        if (!hasLocationPermission()) {
                                            permissionDenied = true
                                            permissionLauncher.launch(
                                                arrayOf(
                                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                                    Manifest.permission.ACCESS_COARSE_LOCATION
                                                )
                                            )
                                        } else {
                                            showStartConfirm = true
                                        }
                                    },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Rounded.PlayArrow,
                                    contentDescription = "开始${sport.label}",
                                    tint = tokens.onSport(sport.wire),
                                    modifier = Modifier.size(30.dp)
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = "开始",
                                style = type.micro,
                                color = tokens.textSecondary
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = when {
                        myFix == null -> "正在定位…"
                        (myFix?.accuracy ?: 99.0) > 40 -> "信号弱 · 精度 ±${(myFix?.accuracy ?: 0.0).roundToInt()}m"
                        else -> "精度 ±${(myFix?.accuracy ?: 0.0).roundToInt()}m"
                    },
                    style = type.micro,
                    color = tokens.textTertiary
                )
                Spacer(Modifier.weight(1f))
                if (truncated) {
                    Text(
                        text = "仅显示面积最大的领地",
                        style = type.micro,
                        color = tokens.textTertiary
                    )
                }
                if (loading) {
                    Spacer(Modifier.width(8.dp))
                    Text(text = "同步中…", style = type.micro, color = tokens.textTertiary)
                }
            }
        }

        // 领地详情
        selected?.let { territory ->
            TerritorySheet(
                territory = territory,
                isMine = mineId != null && territory.owner.id == mineId,
                onClose = { selected = null },
                onOpenChronicle = {
                    selected = null
                    onOpenChronicle(territory.id)
                },
                onOpenBattle = {
                    selected = null
                    onOpenBattle(territory.id)
                }
            )
        }

        if (showStartConfirm) {
            StartConfirmSheet(
                sport = sport,
                onConfirm = {
                    showStartConfirm = false
                    scope.launch {
                        runCatching { app.workout.start(sport) }
                            .onSuccess { onStartWorkout() }
                            .onFailure { app.appState.say(it.message ?: "无法开始记录，请稍后再试") }
                    }
                },
                onDismiss = { showStartConfirm = false }
            )
        }

        if (showLegend) {
            LegendSheet(sport = sport, onDismiss = { showLegend = false })
        }

        if (!hasLocationPermission() && showPermissionHelp) {
            AppDialog(
                title = "定位权限",
                message = "圈地运动只在记录运动时绘制你的轨迹，并在本地计算收口。请在系统设置中允许定位。",
                confirmLabel = "打开设置",
                onConfirm = {
                    showPermissionHelp = false
                    context.startActivity(
                        Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", context.packageName, null)
                        )
                    )
                },
                onDismiss = { showPermissionHelp = false }
            )
        }
    }
}

@Composable
private fun TerritorySheet(
    territory: Territory,
    isMine: Boolean,
    onClose: () -> Unit,
    onOpenChronicle: () -> Unit,
    onOpenBattle: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    BottomSheetSurface(onDismiss = onClose) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(14.dp)
                    .clip(RoundedCornerShape(Radius.XS))
                    .background(if (isMine) tokens.sport(territory.sport) else tokens.textTertiary.copy(alpha = 0.5f))
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = territory.name?.takeIf { it.isNotBlank() } ?: "未命名领地",
                    style = type.h2,
                    color = tokens.text
                )
                Text(
                    text = "${Sport.from(territory.sport).label} · ${territory.owner.nickname}",
                    style = type.caption,
                    color = tokens.textSecondary
                )
            }
            CircleIconButton(icon = Icons.Rounded.Close, contentDescription = "关闭", onClick = onClose, size = 44.dp)
        }
        Spacer(Modifier.height(16.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            StatBlock("面积", formatArea(territory.areaM2), Modifier.weight(1f))
            StatBlock("归属", if (isMine) "我的" else "他人的", Modifier.weight(1f))
            StatBlock("版本", "第 ${territory.revision} 版", Modifier.weight(1f))
        }
        Spacer(Modifier.height(16.dp))
        DividerLine()
        Spacer(Modifier.height(14.dp))

        // 编年史：最近 3 条，完整故事在编年史页
        Text(text = "编年史", style = type.h3, color = tokens.text)
        Spacer(Modifier.height(8.dp))
        val events = territory.lineageEvents.takeLast(3).reversed()
        if (events.isEmpty()) {
            Text(
                text = "还没有故事。下一次落印、改名或划转，会被记在这里。",
                style = type.bodySmall,
                color = tokens.textSecondary
            )
        } else {
            events.forEach { event ->
                Row(modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                    Text(
                        text = "${formatDay(event.at)} · ",
                        style = type.caption,
                        color = tokens.textTertiary
                    )
                    Text(
                        text = event.headline(),
                        style = type.caption,
                        color = tokens.textSecondary
                    )
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        SettingRow(
            title = "查看完整编年史",
            icon = Icons.Rounded.History,
            onClick = onOpenChronicle
        )
        SettingRow(
            title = "生成战报",
            icon = Icons.Rounded.Share,
            onClick = onOpenBattle
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "区块由运动轨迹收口形成，面积与归属以服务端结算为准。",
            style = type.micro,
            color = tokens.textTertiary
        )
        Spacer(Modifier.height(20.dp))
    }
}

private fun LineageEvent.headline(): String = when (type) {
    "created" -> "第一次落印"
    "transferred" -> "整块划转给新的主人"
    "absorbed" -> "并入了一块更早的领地"
    "renamed" -> "改名为 ${to.ifBlank { "未命名" }}"
    "emblem_changed" -> "换了一枚徽记"
    else -> "领地发生变化"
}

@Composable
private fun StatBlock(label: String, value: String, modifier: Modifier = Modifier) {
    val tokens = tokens()
    val type = type()
    Column(modifier = modifier) {
        Text(text = value, style = type.h3, color = tokens.text)
        Text(text = label, style = type.micro, color = tokens.textTertiary)
    }
}

@Composable
private fun StartConfirmSheet(sport: Sport, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val config = sportConfig(sport)
    BottomSheetSurface(onDismiss = onDismiss) {
        Text(text = "开始${sport.label}", style = type.h2, color = tokens.text)
        Spacer(Modifier.height(8.dp))
        Text(
            text = "同一时间只能记录一项运动。${config.closeThresholdM.toInt()} 米内回到起点会收口成领地；面积需要至少 ${formatArea(config.minAreaM2)}。",
            style = type.bodySmall,
            color = tokens.textSecondary
        )
        Spacer(Modifier.height(16.dp))
        InlineBanner(
            text = "记录期间请保持定位与网络。若信号丢失，轨迹会暂存本地并在恢复后补传。",
            tone = com.landenclosure.app.ui.components.BannerTone.Info
        )
        Spacer(Modifier.height(20.dp))
        PrimaryButton(text = "开始记录", onClick = onConfirm)
        Spacer(Modifier.height(10.dp))
        Box(modifier = Modifier.fillMaxWidth().clickable(onClick = onDismiss)) {
            Text(
                text = "再想想",
                style = type.bodySmall,
                color = tokens.textSecondary,
                modifier = Modifier.padding(12.dp)
            )
        }
    }
}

@Composable
private fun LegendSheet(sport: Sport, onDismiss: () -> Unit) {
    val tokens = tokens()
    val type = type()
    BottomSheetSurface(onDismiss = onDismiss) {
        Text(text = "地图图例", style = type.h2, color = tokens.text)
        Spacer(Modifier.height(16.dp))
        LegendRow(tokens.sport(sport.wire).copy(alpha = 0.32f), tokens.sport(sport.wire), "我的${sport.label}领地")
        Spacer(Modifier.height(10.dp))
        LegendRow(tokens.textTertiary.copy(alpha = 0.16f), tokens.textTertiary, "他人的领地")
        Spacer(Modifier.height(10.dp))
        LegendRow(tokens.sport(sport.wire).copy(alpha = 0.10f), tokens.sport(sport.wire), "待结算（虚线）", dashed = true)
        Spacer(Modifier.height(16.dp))
        Text(
            text = "跑步、骑行、步行各有一张独立领地地图，互不侵占。地图数据 © OpenStreetMap contributors。",
            style = type.micro,
            color = tokens.textTertiary
        )
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun LegendRow(fill: Color, stroke: Color, label: String, dashed: Boolean = false) {
    val tokens = tokens()
    val type = type()
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(22.dp)
                .clip(RoundedCornerShape(Radius.XS))
                .background(fill)
                .padding(0.dp)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .clip(RoundedCornerShape(Radius.XS))
                    .background(stroke.copy(alpha = 0.001f))
            )
        }
        Spacer(Modifier.width(12.dp))
        Text(text = label, style = type.bodySmall, color = tokens.text)
        if (dashed) {
            Spacer(Modifier.width(6.dp))
            Text(text = "· 虚线边框", style = type.micro, color = tokens.textTertiary)
        }
    }
}
