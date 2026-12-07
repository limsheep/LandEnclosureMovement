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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import com.landenclosure.app.data.Bounty
import com.landenclosure.app.data.BountyResponse
import com.landenclosure.app.data.SeasonResponse
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.formatWeekRange
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.SportSegmented
import com.landenclosure.app.ui.components.StatCell
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.launch
import com.landenclosure.app.ui.theme.Radius

@Composable
fun SeasonScreen(app: LandApp, onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    var sport by remember { mutableStateOf(app.appState.selectedSport.value) }
    var season by remember { mutableStateOf<SeasonResponse?>(null) }
    var bounties by remember { mutableStateOf<BountyResponse?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var claiming by remember { mutableStateOf<Int?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { app.api.season(sport) }.onSuccess { season = it }.onFailure { error = it.message }
        runCatching { app.api.bounties(sport) }.onSuccess { bounties = it }
        loading = false
    }

    LaunchedEffect(sport) { reload() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "本周赛季", onBack = onBack)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            SportSegmented(selected = sport, onSelect = { sport = it })
            Spacer(Modifier.height(14.dp))

            if (loading) {
                LoadingBlock(modifier = Modifier.padding(top = 40.dp))
                return@Column
            }
            error?.let {
                InlineBanner(
                    text = it,
                    tone = com.landenclosure.app.ui.components.BannerTone.Warning,
                    modifier = Modifier.padding(bottom = 12.dp)
                )
            }
            val data = season
            if (data == null) {
                EmptyState(title = "赛季数据不可用", message = error ?: "稍后再试。")
                return@Column
            }

            GlassCard(color = tokens.glassThick) {
                Text(text = formatWeekRange(data.startAt, data.endAt), style = type.caption, color = tokens.textSecondary)
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = data.points.toString(),
                        style = type.display.copy(color = tokens.sport(sport.wire))
                    )
                    Text(
                        text = " 赛季积分",
                        style = type.bodySmall,
                        color = tokens.textSecondary,
                        modifier = Modifier.padding(bottom = 8.dp)
                    )
                }
                Spacer(Modifier.height(12.dp))
                Row {
                    StatCell(
                        value = data.cityRank?.let { "#$it" } ?: "—",
                        label = "全市",
                        modifier = Modifier.weight(1f)
                    )
                    StatCell(
                        value = data.nationalRank?.let { "#$it" } ?: "—",
                        label = "全国",
                        modifier = Modifier.weight(1f)
                    )
                    StatCell(
                        value = "${data.milestones.count { data.claimed(it) }}/${data.milestones.size}",
                        label = "里程碑",
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            Spacer(Modifier.height(18.dp))
            SectionTitle("里程碑")
            GlassCard {
                data.milestones.forEachIndexed { index, threshold ->
                    MilestoneRow(
                        threshold = threshold,
                        points = data.points,
                        claimed = data.claimed(threshold),
                        claiming = claiming == threshold,
                        onClaim = {
                            claiming = threshold
                            scope.launch {
                                runCatching { app.api.claimSeasonReward(sport, threshold) }
                                    .onFailure { error = it.message }
                                reload()
                                claiming = null
                            }
                        }
                    )
                    if (index != data.milestones.lastIndex) Spacer(Modifier.height(12.dp))
                }
                if (data.milestones.isEmpty()) {
                    Text("本周暂无里程碑", style = type.bodySmall, color = tokens.textSecondary)
                }
            }

            Spacer(Modifier.height(18.dp))
            SectionTitle("今日悬赏")
            GlassCard {
                val items = bounties?.bounties.orEmpty()
                if (items.isEmpty()) {
                    Text("今日悬赏已全部完成", style = type.bodySmall, color = tokens.textSecondary)
                } else {
                    items.forEachIndexed { index, bounty ->
                        BountyRow(bounty)
                        if (index != items.lastIndex) Spacer(Modifier.height(12.dp))
                    }
                }
            }

            Spacer(Modifier.height(26.dp))
        }
    }
}

@Composable
private fun MilestoneRow(
    threshold: Int,
    points: Int,
    claimed: Boolean,
    claiming: Boolean,
    onClaim: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    val reached = points >= threshold
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "达到 $threshold 积分",
                style = type.bodySmall.copy(fontWeight = FontWeight.Medium),
                color = tokens.text
            )
            Text(
                text = when {
                    claimed -> "已领取"
                    reached -> "可领取"
                    else -> "还差 ${threshold - points} 积分"
                },
                style = type.micro,
                color = if (reached) tokens.ride else tokens.textTertiary
            )
        }
        if (claimed) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(Radius.MD))
                    .background(tokens.surfaceSunken)
                    .padding(horizontal = 14.dp, vertical = 8.dp)
            ) {
                Text("已领取", style = type.caption, color = tokens.textTertiary)
            }
        } else {
            PrimaryButton(
                text = if (reached) "领取" else "未达成",
                onClick = onClaim,
                enabled = reached && !claiming,
                loading = claiming,
                height = 38.dp,
                modifier = Modifier.width(96.dp)
            )
        }
    }
}

@Composable
private fun BountyRow(bounty: Bounty) {
    val tokens = tokens()
    val type = type()
    val progress = if (bounty.target <= 0.0) 0.0 else (bounty.progress / bounty.target).coerceIn(0.0, 1.0)
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = bounty.title,
                style = type.bodySmall.copy(fontWeight = FontWeight.Medium),
                color = tokens.text,
                modifier = Modifier.weight(1f)
            )
            Text(
                text = if (bounty.completed) "+${bounty.points}" else "${bounty.progress.toInt()}/${bounty.target.toInt()}",
                style = type.caption,
                color = if (bounty.completed) tokens.ride else tokens.textTertiary
            )
        }
        Spacer(Modifier.height(6.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(Radius.XS))
                .background(tokens.surfaceSunken)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(progress.toFloat())
                    .height(6.dp)
                    .clip(RoundedCornerShape(Radius.XS))
                    .background(if (bounty.completed) tokens.ride else tokens.accent)
            )
        }
        Text(
            text = "奖励 ${bounty.points} 积分",
            style = type.micro,
            color = tokens.textTertiary,
            modifier = Modifier.padding(top = 4.dp)
        )
    }
}
