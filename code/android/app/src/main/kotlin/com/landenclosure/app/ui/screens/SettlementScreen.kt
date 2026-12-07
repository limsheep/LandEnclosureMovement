package com.landenclosure.app.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.getValue
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.FinishResponse
import com.landenclosure.app.data.GeoPoint
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.TerritoryResult
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.data.formatDuration
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.SecondaryButton
import com.landenclosure.app.ui.components.StatCell
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type

@Composable
fun SettlementScreen(app: LandApp, onDone: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val display by app.appState.lastSettlement.collectAsState()
    val settlement = display ?: return

    val response = settlement.response
    val sport = settlement.sport
    val result = TerritoryResult.from(response.result)

    val scale = remember { Animatable(0.6f) }
    LaunchedEffect(Unit) {
        scale.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow))
    }

    val accent = tokens.sport(sport.wire)
    val onAccent = tokens.onSport(sport.wire)
    val shapePoints = remember(response.geometry) {
        response.geometry?.polygons()?.firstOrNull()?.firstOrNull().orEmpty()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp)
    ) {
        Spacer(Modifier.height(36.dp))

        Box(
            modifier = Modifier
                .align(Alignment.CenterHorizontally)
                .size(84.dp)
                .scale(scale.value)
                .clip(CircleShape)
                .background(accent.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center
        ) {
            Box(
                modifier = Modifier
                    .size(54.dp)
                    .clip(CircleShape)
                    .background(accent)
            )
            /* 印章中心留白，模拟落印 */
            Box(
                modifier = Modifier
                    .size(18.dp)
                    .clip(CircleShape)
                    .background(onAccent)
            )
        }

        Spacer(Modifier.height(18.dp))
        Text(
            text = headline(result, response),
            style = type.h1,
            color = tokens.text,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = subline(result, response, sport),
            style = type.bodySmall,
            color = tokens.textSecondary,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(24.dp))

        when (result) {
            TerritoryResult.Granted, TerritoryResult.Open -> {
                Text(
                    text = formatArea(response.grantedAreaM2),
                    style = type.display.copy(fontWeight = FontWeight.SemiBold),
                    color = accent,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
                Text(
                    text = "本次落印面积",
                    style = type.caption,
                    color = tokens.textTertiary,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(20.dp))
                if (shapePoints.size >= 3) {
                    SettlementShape(
                        points = shapePoints,
                        fill = accent,
                        stroke = accent,
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(1.7f)
                    )
                }
                Spacer(Modifier.height(20.dp))
                GlassCard {
                    Row(modifier = Modifier.fillMaxWidth()) {
                        StatCell("净增", formatArea(response.netGainM2), Modifier.weight(1f))
                        StatCell("从他人获得", formatArea(response.gainedFromOthersM2), Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(modifier = Modifier.fillMaxWidth()) {
                        StatCell("接收整块", "${response.transferredWholeCount} 块", Modifier.weight(1f))
                        StatCell("该层总领地", formatArea(response.layerTotalM2), Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(modifier = Modifier.fillMaxWidth()) {
                        StatCell("里程", formatDistance(response.session.distanceM), Modifier.weight(1f))
                        StatCell("用时", formatDuration(response.session.durationS.toDouble()), Modifier.weight(1f))
                    }
                }
            }

            TerritoryResult.Pending -> {
                InlineBanner(
                    text = "轨迹已保存在本机，联网后会自动提交结算。",
                    tone = com.landenclosure.app.ui.components.BannerTone.Warning
                )
                Spacer(Modifier.height(16.dp))
                GlassCard {
                    Row(modifier = Modifier.fillMaxWidth()) {
                        StatCell("里程", formatDistance(response.session.distanceM), Modifier.weight(1f))
                        StatCell("用时", formatDuration(response.session.durationS.toDouble()), Modifier.weight(1f))
                    }
                }
            }

            else -> {
                GlassCard {
                    Row(modifier = Modifier.fillMaxWidth()) {
                        StatCell("里程", formatDistance(response.session.distanceM), Modifier.weight(1f))
                        StatCell("用时", formatDuration(response.session.durationS.toDouble()), Modifier.weight(1f))
                    }
                    if (response.grantedAreaM2 > 0) {
                        Spacer(Modifier.height(14.dp))
                        Row(modifier = Modifier.fillMaxWidth()) {
                            StatCell("获得面积", formatArea(response.grantedAreaM2), Modifier.weight(1f))
                            StatCell("该层总领地", formatArea(response.layerTotalM2), Modifier.weight(1f))
                        }
                    }
                }
            }
        }

        if (!response.reason.isNullOrBlank()) {
            Spacer(Modifier.height(16.dp))
            InlineBanner(text = response.reason, tone = com.landenclosure.app.ui.components.BannerTone.Info)
        }

        Spacer(Modifier.height(28.dp))
        PrimaryButton(
            text = "完成",
            onClick = onDone,
            container = accent,
            contentColor = onAccent
        )
        Spacer(Modifier.height(10.dp))
        SecondaryButton(text = "回到地图", onClick = onDone)
        Spacer(Modifier.height(40.dp))
    }
}

@Composable
private fun SettlementShape(
    points: List<GeoPoint>,
    fill: androidx.compose.ui.graphics.Color,
    stroke: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier
) {
    val tokens = tokens()
    Canvas(modifier = modifier) {
        if (points.size < 3) return@Canvas
        val minLat = points.minOf { it.lat }
        val maxLat = points.maxOf { it.lat }
        val minLng = points.minOf { it.lng }
        val maxLng = points.maxOf { it.lng }
        val spanLat = (maxLat - minLat).coerceAtLeast(1e-6)
        val spanLng = (maxLng - minLng).coerceAtLeast(1e-6)
        val padding = 12f
        val scale = minOf((size.width - padding * 2) / spanLng.toFloat(), (size.height - padding * 2) / spanLat.toFloat())
        fun project(point: GeoPoint): Offset = Offset(
            padding + ((point.lng - minLng) * scale).toFloat() + (size.width - padding * 2 - spanLng.toFloat() * scale) / 2,
            padding + ((maxLat - point.lat) * scale).toFloat() + (size.height - padding * 2 - spanLat.toFloat() * scale) / 2
        )
        val path = Path()
        points.forEachIndexed { index, point ->
            val offset = project(point)
            if (index == 0) path.moveTo(offset.x, offset.y) else path.lineTo(offset.x, offset.y)
        }
        path.close()
        drawPath(path, fill.copy(alpha = 0.18f), style = Fill)
        drawPath(path, stroke, style = Stroke(width = 2.5f))
        drawCircle(tokens.canvas, radius = 4f, center = project(points.first()))
    }
}

private fun headline(result: TerritoryResult, response: FinishResponse): String = when (result) {
    TerritoryResult.Granted -> "领地已落印"
    TerritoryResult.Open -> "领地已更新"
    TerritoryResult.Pending -> "等待结算"
    TerritoryResult.TooShort -> "这次没有围合"
    TerritoryResult.Speed -> "速度异常，未结算"
    TerritoryResult.TooBig -> "围合面积过大"
    TerritoryResult.TooSmall -> "围合面积太小"
    TerritoryResult.Rejected -> "本次未通过"
    TerritoryResult.Offline -> "已离线保存"
}

private fun subline(result: TerritoryResult, response: FinishResponse, sport: Sport): String = when (result) {
    TerritoryResult.Granted -> "在${sport.label}地图上，这块区域现在属于你"
    TerritoryResult.Open -> "与已有领地合并，边界已更新"
    TerritoryResult.Pending -> "服务端暂时不可达，记录已安全保存在本机"
    TerritoryResult.TooShort -> "轨迹太短或没有闭合，本次只记录里程"
    TerritoryResult.Speed -> "检测到异常速度，本次不计入领地"
    TerritoryResult.TooBig -> "超过单次可圈面积上限，本次只记录里程"
    TerritoryResult.TooSmall -> "围合面积不足最小领地面积，本次只记录里程"
    TerritoryResult.Rejected -> response.reason ?: "服务端未接受这次收口"
    TerritoryResult.Offline -> "已保存在本机，联网后自动补传"
}
