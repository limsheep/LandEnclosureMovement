package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.LeaderboardEntry
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.SportSegmented
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import androidx.compose.foundation.clickable
import com.landenclosure.app.ui.theme.Radius

@Composable
fun LeaderboardScreen(app: LandApp, onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()
    var sport by remember { mutableStateOf(app.appState.selectedSport.value) }
    var scope by remember { mutableStateOf("city") }
    var entries by remember { mutableStateOf<List<LeaderboardEntry>>(emptyList()) }
    var mine by remember { mutableStateOf<LeaderboardEntry?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(sport, scope) {
        loading = true
        error = null
        runCatching { app.api.leaderboard(sport, scope) }
            .onSuccess {
                entries = it.entries
                mine = it.me
            }
            .onFailure { error = it.message ?: "排行榜加载失败" }
        loading = false
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "排行榜", onBack = onBack)

        Column(modifier = Modifier.padding(horizontal = 20.dp)) {
            SportSegmented(selected = sport, onSelect = { sport = it })
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("city" to "全市", "national" to "全国").forEach { (key, label) ->
                    val selected = scope == key
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(Radius.MD))
                            .background(if (selected) tokens.accent else tokens.surfaceSunken)
                            .clickable { scope = key },
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = label,
                            style = type.caption.copy(fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal),
                            color = if (selected) tokens.accentText else tokens.textSecondary
                        )
                    }
                }
            }
        }

        when {
            loading -> LoadingBlock(modifier = Modifier.padding(top = 48.dp))
            entries.isEmpty() -> EmptyState(
                title = "本周还没有人上榜",
                message = "完成一次收口，就能进入${if (scope == "city") "全市" else "全国"}${sport.label}榜。",
                modifier = Modifier.padding(top = 56.dp)
            )
            else -> LazyColumn(
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                error?.let {
                    item {
                        InlineBanner(
                            text = it,
                            tone = com.landenclosure.app.ui.components.BannerTone.Warning
                        )
                    }
                }
                item {
                    Text(
                        text = if (scope == "city") app.appState.me.value?.city ?: "本市" else "全国",
                        style = type.caption,
                        color = tokens.textTertiary,
                        modifier = Modifier.padding(bottom = 2.dp)
                    )
                }
                items(entries, key = { it.rank }) { entry ->
                    LeaderRow(entry = entry, highlight = mine?.rank == entry.rank && mine?.user?.id == entry.user.id)
                }
                if (mine != null && entries.none { it.rank == mine?.rank }) {
                    item {
                        Text(
                            text = "我的排名",
                            style = type.caption,
                            color = tokens.textTertiary,
                            modifier = Modifier.padding(top = 14.dp, bottom = 6.dp)
                        )
                    }
                    item { LeaderRow(entry = mine!!, highlight = true) }
                }
            }
        }
    }
}

@Composable
private fun LeaderRow(entry: LeaderboardEntry, highlight: Boolean) {
    val tokens = tokens()
    val type = type()
    GlassCard(
        color = if (highlight) tokens.glassThick else tokens.glassRegular,
        border = if (highlight) tokens.accent.copy(alpha = 0.5f) else tokens.glassBorder
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier.size(34.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = if (entry.rank <= 3) listOf("①", "②", "③")[entry.rank - 1] else entry.rank.toString(),
                    style = if (entry.rank <= 3) type.h2 else type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = if (entry.rank <= 3) tokens.accent else tokens.textSecondary
                )
            }
            Spacer(Modifier.width(10.dp))
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(tokens.surfaceSunken),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = entry.user.nickname.take(1),
                    style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = tokens.text
                )
            }
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = entry.user.nickname,
                    style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = tokens.text
                )
                Text(
                    text = "#${entry.user.shortCode}",
                    style = type.micro,
                    color = tokens.textTertiary
                )
            }
            Text(
                text = formatArea(entry.areaM2),
                style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = tokens.text
            )
        }
    }
}
