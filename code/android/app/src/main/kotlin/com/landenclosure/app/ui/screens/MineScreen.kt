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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.MilitaryTech
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.PageTitle
import com.landenclosure.app.ui.components.SettingRow
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type

@Composable
fun MineScreen(
    app: LandApp,
    onBack: (() -> Unit)?,
    onOpenRecords: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenLeaderboard: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenPassport: () -> Unit,
    onOpenSeason: () -> Unit,
    onOpenFeedback: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    val me by app.appState.me.collectAsState()
    val unread by app.appState.unread.collectAsState()
    val user = me?.user
    val layers = me?.layers
    val allLayers = layers?.let { listOf(it.run, it.ride, it.walk) }.orEmpty()
    val totalSessions = allLayers.sumOf { it.sessionCount }
    val totalClosed = allLayers.sumOf { it.closedCount }
    val totalDistance = allLayers.sumOf { it.distanceM }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
    ) {
        if (onBack != null) {
            BackHeader(title = "我的", onBack = onBack)
        } else {
            Column(modifier = Modifier.statusBarsPadding().padding(horizontal = 20.dp)) {
                PageTitle(title = "我的", subtitle = "你的领地、赛季与记录")
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
        ) {
            GlassCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(58.dp)
                            .clip(CircleShape)
                            .background(tokens.sport(Sport.Run.wire).copy(alpha = 0.16f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = user?.nickname?.take(1)?.uppercase().orEmpty().ifBlank { "圈" },
                            style = type.h2,
                            color = tokens.sport(Sport.Run.wire),
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = user?.nickname ?: "未登录",
                            style = type.h2,
                            color = tokens.text
                        )
                        Spacer(Modifier.height(3.dp))
                        Text(
                            text = buildString {
                                append("领地码 ")
                                append(user?.shortCode ?: "—")
                                if (!me?.city.isNullOrBlank()) {
                                    append(" · ")
                                    append(me?.city)
                                }
                            },
                            style = type.caption,
                            color = tokens.textSecondary
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Sport.entries.forEach { sport ->
                    val layer = layers?.of(sport)
                    Box(modifier = Modifier.weight(1f)) {
                        GlassCard(radius = 16.dp) {
                            Text(
                                text = sport.label,
                                style = type.micro,
                                color = tokens.sport(sport.wire)
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = formatArea(layer?.areaM2 ?: 0.0),
                                style = type.h3,
                                color = tokens.text
                            )
                            Text(
                                text = "${layer?.territoryCount ?: 0} 块",
                                style = type.micro,
                                color = tokens.textTertiary
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
            GlassCard {
                Row(modifier = Modifier.fillMaxWidth()) {
                    MiniTotal("记录", "$totalSessions", Modifier.weight(1f))
                    MiniTotal("总里程", formatDistance(totalDistance), Modifier.weight(1f))
                    MiniTotal("收口", "$totalClosed 次", Modifier.weight(1f))
                }
            }

            Spacer(Modifier.height(22.dp))
            SectionTitle("领地与荣誉")
            GlassCard {
                SettingRow(title = "运动记录", icon = Icons.Rounded.History, onClick = onOpenRecords)
                SettingRow(title = "总排行榜", icon = Icons.Rounded.EmojiEvents, onClick = onOpenLeaderboard)
                SettingRow(
                    title = "通知",
                    icon = Icons.Rounded.Notifications,
                    value = if (unread > 0) "$unread 条未读" else null,
                    onClick = onOpenNotifications
                )
                SettingRow(title = "领地护照", icon = Icons.Rounded.MilitaryTech, onClick = onOpenPassport)
                SettingRow(title = "赛季", icon = Icons.Rounded.CalendarMonth, onClick = onOpenSeason)
            }

            Spacer(Modifier.height(16.dp))
            SectionTitle("支持")
            GlassCard {
                SettingRow(title = "意见反馈", icon = Icons.Rounded.Feedback, onClick = onOpenFeedback)
                SettingRow(title = "设置", icon = Icons.Rounded.Settings, onClick = onOpenSettings)
            }

            Spacer(Modifier.height(24.dp))
            Text(
                text = "圈地运动 Android ${app.appState.versionLabel()} · ${app.appState.serverLabel()}",
                style = type.micro,
                color = tokens.textTertiary,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 24.dp),
                textAlign = androidx.compose.ui.text.style.TextAlign.Center
            )
            Spacer(Modifier.height(88.dp))
        }
    }
}

@Composable
private fun MiniTotal(label: String, value: String, modifier: Modifier = Modifier) {
    val tokens = tokens()
    val type = type()
    Column(modifier = modifier) {
        Text(text = value, style = type.h3, color = tokens.text)
        Text(text = label, style = type.micro, color = tokens.textTertiary)
    }
}
