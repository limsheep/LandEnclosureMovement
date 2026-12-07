package com.landenclosure.app.ui.screens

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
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
import com.landenclosure.app.data.NotificationItem
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDateTime
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.launch

@Composable
fun NotificationsScreen(app: LandApp, onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<NotificationItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { app.api.notifications(limit = 60) }
            .onSuccess { items = it }
            .onFailure { error = it.message ?: "加载失败" }
        loading = false
    }

    LaunchedEffect(Unit) { reload() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(
            title = "通知",
            onBack = onBack,
            trailing = if (items.any { !it.read }) {
                {
                    Text(
                        text = "全部已读",
                        style = type.caption.copy(fontWeight = FontWeight.Medium),
                        color = tokens.ride,
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable {
                                scope.launch {
                                    runCatching { app.api.readAllNotifications() }
                                    items = items.map { it.copy(read = true) }
                                    app.appState.refreshUnread()
                                }
                            }
                            .padding(horizontal = 10.dp, vertical = 8.dp)
                    )
                }
            } else {
                null
            }
        )

        when {
            loading -> LoadingBlock(modifier = Modifier.padding(top = 48.dp))
            items.isEmpty() -> EmptyState(
                title = "暂无通知",
                message = "领地被人压缩、整块易主或收回时，会在这里提醒你。",
                modifier = Modifier.padding(top = 64.dp)
            )
            else -> LazyColumn(
                modifier = Modifier.fillMaxWidth(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = 20.dp,
                    end = 20.dp,
                    top = 8.dp,
                    bottom = 24.dp
                ),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                error?.let { message ->
                    item { InlineBanner(text = message, tone = com.landenclosure.app.ui.components.BannerTone.Warning) }
                }
                items(items, key = { it.id }) { item ->
                    NotificationRow(
                        item = item,
                        onClick = {
                            scope.launch {
                                if (!item.read) {
                                    runCatching { app.api.readNotification(item.id) }
                                    items = items.map { if (it.id == item.id) it.copy(read = true) else it }
                                    app.appState.refreshUnread()
                                }
                            }
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun NotificationRow(item: NotificationItem, onClick: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val accent = when (item.event) {
        "gain" -> tokens.ride
        "partial_lost" -> tokens.walk
        "whole_lost", "lost", "transferred" -> tokens.run
        else -> tokens.textSecondary
    }
    val title = when (item.event) {
        "gain" -> if (item.counterPartyNickname.isNotBlank()) "从 ${item.counterPartyNickname} 获得领地" else "获得新领地"
        "partial_lost" -> if (item.counterPartyNickname.isNotBlank()) "${item.counterPartyNickname} 压缩了你的领地" else "领地边界被压缩"
        "whole_lost", "lost" -> if (item.counterPartyNickname.isNotBlank()) "${item.counterPartyNickname} 收走了你的领地" else "失去一块领地"
        "transferred" -> "领地易主"
        else -> "领地变化"
    }

    GlassCard(
        onClick = onClick,
        color = if (item.read) tokens.glassRegular else tokens.glassThick
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(if (item.read) tokens.line else accent)
            )
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(text = title, style = type.bodySmall.copy(fontWeight = FontWeight.Medium), color = tokens.text)
                Spacer(Modifier.height(3.dp))
                Text(
                    text = "${item.sport.let { com.landenclosure.app.data.Sport.from(it).label }} · ${formatArea(item.areaM2)} · ${formatDateTime(item.occurredAt)}",
                    style = type.micro,
                    color = tokens.textTertiary
                )
            }
        }
    }
}
