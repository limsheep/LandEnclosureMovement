package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.SessionDetailResponse
import com.landenclosure.app.data.TerritoryResult
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDateTime
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.data.formatDuration
import com.landenclosure.app.data.formatPace
import com.landenclosure.app.data.formatSpeed
import com.landenclosure.app.ui.components.AppDialog
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.CircleIconButton
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.StatCell
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.map.MapCanvas
import kotlinx.coroutines.launch
import com.landenclosure.app.ui.theme.Radius

@Composable
fun RecordDetailScreen(
    app: LandApp,
    sessionId: String,
    onBack: () -> Unit,
    onOpenBattleReport: (String) -> Unit
) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    var detail by remember { mutableStateOf<SessionDetailResponse?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }

    LaunchedEffect(sessionId) {
        loading = true
        runCatching { app.api.sessionDetail(sessionId) }
            .onSuccess { detail = it }
            .onFailure { error = it.message ?: "加载失败" }
        loading = false
    }

    val session = detail?.session
    val accent = session?.let { tokens.sport(it.sportValue.wire) } ?: tokens.accent

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(
            title = "记录详情",
            onBack = onBack,
            subtitle = session?.let { formatDateTime(it.startedAt) },
            trailing = if (session != null) {
                {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val territoryId = session.territoryId
                        if (session.resultValue == TerritoryResult.Granted && !territoryId.isNullOrBlank()) {
                            CircleIconButton(
                                icon = Icons.Rounded.Share,
                                contentDescription = "分享战报",
                                onClick = { onOpenBattleReport(territoryId) },
                                size = 38.dp
                            )
                        }
                        CircleIconButton(
                            icon = Icons.Rounded.Delete,
                            contentDescription = "删除记录",
                            onClick = { confirmDelete = true },
                            size = 38.dp
                        )
                    }
                }
            } else {
                null
            }
        )

        if (loading) {
            LoadingBlock(modifier = Modifier.padding(top = 60.dp))
            return@Column
        }

        error?.let {
            Column(modifier = Modifier.padding(20.dp)) {
                InlineBanner(text = it, tone = com.landenclosure.app.ui.components.BannerTone.Danger)
            }
            return@Column
        }

        val current = session ?: return@Column
        val points = detail?.points.orEmpty().map { it.geo() }
        val result = current.resultValue

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            Spacer(Modifier.height(8.dp))
            if (points.size >= 2) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(240.dp)
                        .clip(RoundedCornerShape(Radius.XL))
                ) {
                    MapCanvas(
                        modifier = Modifier.fillMaxSize(),
                        initialLat = points.first().lat,
                        initialLng = points.first().lng,
                        initialZoom = 15.5f,
                        track = points,
                        sport = current.sportValue,
                        showTerritories = false,
                        showLabels = false
                    )
                }
            } else {
                GlassCard {
                    Text(
                        text = "这次记录没有可展示的轨迹点。",
                        style = type.bodySmall,
                        color = tokens.textSecondary
                    )
                }
            }

            Spacer(Modifier.height(16.dp))
            Text(
                text = resultTitle(result),
                style = type.h2,
                color = if (result == TerritoryResult.Granted || result == TerritoryResult.Open) accent else tokens.text
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "${current.sportValue.label} · ${if (current.pendingSync) "待补传" else "已同步"}",
                style = type.caption,
                color = tokens.textSecondary
            )

            if (result == TerritoryResult.Granted || result == TerritoryResult.Open) {
                Spacer(Modifier.height(10.dp))
                Text(
                    text = formatArea(current.grantedAreaM2),
                    style = type.display.copy(fontWeight = FontWeight.SemiBold),
                    color = accent
                )
                Text(text = "本次落印面积", style = type.caption, color = tokens.textTertiary)
            }

            Spacer(Modifier.height(18.dp))
            GlassCard {
                Row(modifier = Modifier.fillMaxWidth()) {
                    StatCell("距离", formatDistance(current.distanceM), Modifier.weight(1f))
                    StatCell("用时", formatDuration(current.durationS), Modifier.weight(1f))
                }
                Spacer(Modifier.height(14.dp))
                Row(modifier = Modifier.fillMaxWidth()) {
                    StatCell(
                        "均速",
                        formatSpeed(current.avgSpeedKmh ?: if (current.movingDurationS > 0) current.distanceM / current.movingDurationS * 3.6 else null),
                        Modifier.weight(1f)
                    )
                    StatCell("配速", formatPace(current.avgPaceSecPerKm), Modifier.weight(1f))
                }
                Spacer(Modifier.height(14.dp))
                Row(modifier = Modifier.fillMaxWidth()) {
                    StatCell("净增", formatArea(current.netGainM2), Modifier.weight(1f))
                    StatCell("从他人获得", formatArea(current.gainedFromOthersM2), Modifier.weight(1f))
                }
            }

            if (!current.reason.isNullOrBlank()) {
                Spacer(Modifier.height(14.dp))
                InlineBanner(text = current.reason, tone = com.landenclosure.app.ui.components.BannerTone.Info)
            }

            Spacer(Modifier.height(28.dp))
            Text(
                text = "轨迹点 ${points.size} 个 · 由服务端结算，最终面积以领地地图为准",
                style = type.micro,
                color = tokens.textTertiary
            )
            Spacer(Modifier.height(32.dp))
        }
    }

    if (confirmDelete) {
        AppDialog(
            title = "删除这条记录？",
            message = "删除后不影响已经落印的领地，但这条记录和轨迹将无法恢复。",
            confirmLabel = if (deleting) "删除中…" else "删除",
            onConfirm = {
                if (deleting) return@AppDialog
                deleting = true
                scope.launch {
                    runCatching { app.api.deleteSession(sessionId) }
                        .onSuccess {
                            deleting = false
                            confirmDelete = false
                            onBack()
                        }
                        .onFailure {
                            deleting = false
                            confirmDelete = false
                            error = it.message ?: "删除失败"
                        }
                }
            },
            onDismiss = { confirmDelete = false },
            danger = true
        )
    }
}

private fun resultTitle(result: TerritoryResult): String = when (result) {
    TerritoryResult.Granted -> "领地已落印"
    TerritoryResult.Open -> "轨迹未闭合"
    TerritoryResult.Pending -> "等待结算"
    TerritoryResult.TooShort -> "未形成闭合领地"
    TerritoryResult.Speed -> "速度异常"
    TerritoryResult.TooBig -> "面积超过上限"
    TerritoryResult.TooSmall -> "面积不足"
    TerritoryResult.Rejected -> "未通过结算"
    TerritoryResult.Offline -> "已离线保存"
}
