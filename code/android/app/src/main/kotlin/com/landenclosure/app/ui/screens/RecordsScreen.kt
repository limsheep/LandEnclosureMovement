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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DirectionsBike
import androidx.compose.material.icons.rounded.DirectionsRun
import androidx.compose.material.icons.rounded.DirectionsWalk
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.SessionSummary
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.TerritoryResult
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatClock
import com.landenclosure.app.data.formatDay
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.data.formatDuration
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.PageTitle
import com.landenclosure.app.ui.components.SecondaryButton
import com.landenclosure.app.ui.components.SportSegmented
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.launch

@Composable
fun RecordsScreen(
    app: LandApp,
    onBack: (() -> Unit)?,
    onOpenRecord: (String) -> Unit,
    contentBottomPadding: Dp = 0.dp
) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    val sport by app.appState.selectedSport.collectAsState()
    var sessions by remember { mutableStateOf<List<SessionSummary>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var loadingMore by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var hasMore by remember { mutableStateOf(false) }
    var nextBefore by remember { mutableStateOf<String?>(null) }

    suspend fun load(reset: Boolean) {
        if (reset) {
            loading = true
            error = null
        } else {
            loadingMore = true
        }
        runCatching {
            app.api.listSessions(
                limit = 20,
                before = if (reset) null else nextBefore,
                sport = sport
            )
        }.onSuccess { response ->
            sessions = if (reset) response.sessions else sessions + response.sessions
            hasMore = response.hasMore
            nextBefore = response.nextBefore
        }.onFailure {
            error = it.message ?: "加载失败"
        }
        loading = false
        loadingMore = false
    }

    LaunchedEffect(sport) { load(true) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
    ) {
        if (onBack != null) {
            BackHeader(title = "运动记录", onBack = onBack)
        } else {
            Column(modifier = Modifier.statusBarsPadding().padding(horizontal = 20.dp)) {
                PageTitle(
                    title = "运动记录",
                    subtitle = "每一次收口，都会在这里留下边界"
                )
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            SportSegmented(selected = sport, onSelect = { app.appState.selectSport(it) })
            Spacer(Modifier.weight(1f))
            if (!loading) {
                Text(
                    text = "${sessions.size} 条",
                    style = type.caption,
                    color = tokens.textTertiary
                )
            }
        }

        if (loading) {
            LoadingBlock(modifier = Modifier.padding(top = 40.dp))
        } else if (sessions.isEmpty()) {
            EmptyState(
                title = "还没有${sport.label}记录",
                message = "去地图上围出第一块领地。跑完回到起点附近，轨迹自动收口。",
                modifier = Modifier.padding(top = 60.dp),
                actionLabel = if (onBack == null) "去地图" else null,
                onAction = if (onBack == null) {
                    { app.appState.homeTab.value = 0 }
                } else {
                    null
                }
            )
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .navigationBarsPadding(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = 20.dp,
                    end = 20.dp,
                    top = 8.dp,
                    bottom = 20.dp + contentBottomPadding
                ),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                error?.let { message ->
                    item { InlineBanner(text = message, tone = com.landenclosure.app.ui.components.BannerTone.Warning) }
                }
                items(sessions, key = { it.id }) { session ->
                    RecordRow(session = session, onClick = { onOpenRecord(session.id) })
                }
                if (hasMore) {
                    item {
                        SecondaryButton(
                            text = if (loadingMore) "加载中…" else "加载更多",
                            onClick = { scope.launch { load(false) } },
                            enabled = !loadingMore
                        )
                    }
                }
                item { Spacer(Modifier.height(12.dp)) }
            }
        }
    }
}

@Composable
private fun RecordRow(session: SessionSummary, onClick: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val sport = session.sportValue
    val accent = tokens.sport(sport.wire)
    val (resultLabel, resultColor) = when (session.resultValue) {
        TerritoryResult.Granted -> "落印" to tokens.ride
        TerritoryResult.Open -> "未闭合" to tokens.textTertiary
        TerritoryResult.Pending -> "待结算" to tokens.walk
        TerritoryResult.TooShort -> "未围合" to tokens.textTertiary
        TerritoryResult.Speed -> "速度异常" to tokens.danger
        TerritoryResult.TooBig, TerritoryResult.TooSmall -> "面积不符" to tokens.textTertiary
        TerritoryResult.Rejected -> "未通过" to tokens.danger
        TerritoryResult.Offline -> "待补传" to tokens.walk
    }

    GlassCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(accent.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(sportIcon(sport), contentDescription = sport.label, tint = accent, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "${formatDay(session.startedAt)} ${formatClock(session.startedAt)} · ${sport.label}",
                    style = type.bodySmall.copy(fontWeight = FontWeight.Medium),
                    color = tokens.text
                )
                Spacer(Modifier.height(3.dp))
                Text(
                    text = "${formatDistance(session.distanceM)} · ${formatDuration(session.durationS)}",
                    style = type.caption,
                    color = tokens.textSecondary
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(text = resultLabel, style = type.caption, color = resultColor)
                if (session.resultValue == TerritoryResult.Granted || session.resultValue == TerritoryResult.Open) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = "+${formatArea(session.netGainM2)}",
                        style = type.caption.copy(fontWeight = FontWeight.SemiBold),
                        color = accent
                    )
                }
            }
        }
    }
}

fun sportIcon(sport: Sport): ImageVector = when (sport) {
    Sport.Run -> Icons.Rounded.DirectionsRun
    Sport.Ride -> Icons.Rounded.DirectionsBike
    Sport.Walk -> Icons.Rounded.DirectionsWalk
}
