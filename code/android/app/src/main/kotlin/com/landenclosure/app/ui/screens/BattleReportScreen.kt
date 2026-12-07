package com.landenclosure.app.ui.screens

import android.content.Intent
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.Geo
import com.landenclosure.app.data.GeoPoint
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.Territory
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDateTime
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.BannerTone
import com.landenclosure.app.ui.components.SecondaryButton
import com.landenclosure.app.ui.components.StatCell
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import java.time.Duration
import java.time.Instant
import com.landenclosure.app.ui.theme.Radius

/**
 * 战报：把一块地的关键数字做成一页可截图的卡片，并支持系统分享。
 * 服务端接口没有变化，数字全部来自 `GET /territories/{id}`。
 */
@Composable
fun BattleReportScreen(
    app: LandApp,
    territoryId: String,
    onBack: () -> Unit
) {
    val tokens = tokens()
    val type = type()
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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp)
    ) {
        BackHeader(title = "战报", onBack = onBack)
        val current = territory
        when {
            loading -> LoadingBlock()
            error != null -> EmptyState(
                title = "没能生成战报",
                message = error.orEmpty(),
                actionLabel = "重试",
                onAction = { reloadKey += 1 }
            )
            current == null -> EmptyState(title = "没有这块地", message = "它可能已经被整块划走了。")
            else -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
            ) {
                BattleCard(current)
                Spacer(Modifier.height(16.dp))
                InlineBanner(
                    text = "战报数字取自服务端结算记录；截图发出去，领地码就是它的身份证。",
                    tone = BannerTone.Info
                )
                Spacer(Modifier.height(16.dp))
                PrimaryButton(
                    text = "分享战报",
                    onClick = {
                        val text = buildString {
                            appendLine("我在圈地运动拿下了 ${formatArea(current.areaM2)} 的${Sport.from(current.sport).label}领地。")
                            appendLine("收口 ${current.revision} 次 · 落印于 ${formatDateTime(current.acquiredAt)}")
                            appendLine("领地码 ${current.id.take(6).uppercase()}")
                            append("来抢我，或者来抢回来。")
                        }
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            setType("text/plain")
                            putExtra(Intent.EXTRA_TEXT, text)
                        }
                        context.startActivity(Intent.createChooser(intent, "分享战报"))
                    }
                )
                Spacer(Modifier.height(10.dp))
                SecondaryButton(text = "返回地图", onClick = onBack)
                Spacer(Modifier.height(30.dp))
            }
        }
    }
}

@Composable
private fun BattleCard(territory: Territory) {
    val tokens = tokens()
    val type = type()
    val sportColor = tokens.sport(territory.sport)
    val ring = territory.geometry?.polygons()?.firstOrNull()?.firstOrNull().orEmpty()
    val heldDays = runCatching {
        Duration.between(Instant.parse(territory.acquiredAt), Instant.now()).toDays().coerceAtLeast(0)
    }.getOrDefault(0)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Radius.XXXL))
            .background(tokens.surface)
            .padding(20.dp)
    ) {
        Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(Radius.SM))
                    .background(sportColor)
                    .padding(horizontal = 8.dp, vertical = 4.dp)
            ) {
                Text(
                    text = Sport.from(territory.sport).label,
                    style = type.micro,
                    color = tokens.onSport(territory.sport),
                    fontWeight = FontWeight.SemiBold
                )
            }
            Spacer(Modifier.weight(1f))
            Text(text = "领地战报", style = type.micro, color = tokens.textTertiary)
        }
        Spacer(Modifier.height(14.dp))
        Text(
            text = territory.name?.takeIf { it.isNotBlank() } ?: "未命名领地",
            style = type.h1,
            color = tokens.text
        )
        Text(
            text = "${territory.owner.nickname} · 领地码 ${territory.id.take(6).uppercase()}",
            style = type.caption,
            color = tokens.textSecondary
        )
        Spacer(Modifier.height(16.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1.6f)
                .clip(RoundedCornerShape(Radius.XL))
                .background(sportColor.copy(alpha = 0.10f))
        ) {
            if (ring.size >= 3) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val scale = minOf(
                        size.width / (ring.maxOf { it.lng } - ring.minOf { it.lng }).coerceAtLeast(1e-6),
                        size.height / (ring.maxOf { it.lat } - ring.minOf { it.lat }).coerceAtLeast(1e-6)
                    ) * 0.72f
                    val cx = (ring.maxOf { it.lng } + ring.minOf { it.lng }) / 2
                    val cy = (ring.maxOf { it.lat } + ring.minOf { it.lat }) / 2
                    val path = Path()
                    ring.forEachIndexed { index, point ->
                        val x = (size.width / 2 + (point.lng - cx) * scale).toFloat()
                        val y = (size.height / 2 - (point.lat - cy) * scale).toFloat()
                        if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
                    }
                    path.close()
                    drawPath(path, sportColor.copy(alpha = 0.22f))
                    drawPath(path, sportColor, style = Stroke(width = 3.dp.toPx()))
                    drawCircle(color = sportColor, radius = 3.dp.toPx(), center = Offset(size.width / 2, size.height / 2))
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Text(text = formatArea(territory.areaM2), style = type.display, color = tokens.text)
        Spacer(Modifier.height(14.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            StatCell(value = "${territory.revision}", label = "收口次数", modifier = Modifier.weight(1f))
            StatCell(value = "$heldDays 天", label = "已持有", modifier = Modifier.weight(1f))
            StatCell(
                value = if (ring.size >= 3) formatPerimeter(ring) else "—",
                label = "边界周长",
                modifier = Modifier.weight(1f)
            )
        }
    }
}

private fun formatPerimeter(ring: List<GeoPoint>): String {
    if (ring.size < 2) return "—"
    var total = 0.0
    for (index in ring.indices) {
        val a = ring[index]
        val b = ring[(index + 1) % ring.size]
        total += Geo.distance(a.lat, a.lng, b.lat, b.lng)
    }
    return if (total >= 1000) String.format(java.util.Locale.CHINA, "%.1f km", total / 1000) else "${total.toInt()} m"
}
