package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.LineageEvent
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.Territory
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDateTime
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.BannerTone
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type

/** 一块地的完整编年史：落印、改名、划转、并入，按时间倒序。 */
@Composable
fun ChronicleScreen(
    app: LandApp,
    territoryId: String,
    onBack: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    var territory by remember { mutableStateOf<Territory?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableStateOf(0) }

    LaunchedEffect(territoryId, reloadKey) {
        loading = true
        error = null
        runCatching { app.api.territory(territoryId) }
            .onSuccess { territory = it }
            .onFailure { error = it.message ?: "读不到这块地的记录" }
        loading = false
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp)
    ) {
        BackHeader(title = "编年史", onBack = onBack)
        val current = territory
        when {
            loading -> LoadingBlock()
            error != null -> EmptyState(
                title = "没能打开编年史",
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
                Spacer(Modifier.height(4.dp))
                Text(
                    text = current.name?.takeIf { it.isNotBlank() } ?: "未命名领地",
                    style = type.h1,
                    color = tokens.text
                )
                Text(
                    text = "${Sport.from(current.sport).label} · ${formatArea(current.areaM2)} · 第 ${current.revision} 版",
                    style = type.bodySmall,
                    color = tokens.textSecondary
                )
                Spacer(Modifier.height(18.dp))
                InlineBanner(
                    text = "每一次落印、改名、被抢或抢回，都会留在这里，不会被抹掉。",
                    tone = BannerTone.Info
                )
                Spacer(Modifier.height(18.dp))
                val events = current.lineageEvents.reversed()
                if (events.isEmpty()) {
                    EmptyState(
                        title = "还没有故事",
                        message = "下一次落印、改名或划转，会被记在这里。"
                    )
                } else {
                    SectionTitle("时间线")
                    GlassCard {
                        events.forEachIndexed { index, event ->
                            ChronicleRow(
                                event = event,
                                accent = if (event.type == "created") tokens.sport(current.sport) else tokens.accent,
                                isLast = index == events.lastIndex
                            )
                        }
                    }
                }
                Spacer(Modifier.height(30.dp))
            }
        }
    }
}

@Composable
private fun ChronicleRow(event: LineageEvent, accent: Color, isLast: Boolean) {
    val tokens = tokens()
    val type = type()
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                modifier = Modifier
                    .padding(top = 5.dp)
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(accent)
            )
            if (!isLast) {
                Box(
                    modifier = Modifier
                        .padding(top = 3.dp)
                        .width(1.5.dp)
                        .height(44.dp)
                        .background(tokens.line)
                )
            }
        }
        Spacer(Modifier.width(14.dp))
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(bottom = if (isLast) 0.dp else 10.dp)
        ) {
            Text(text = eventTitle(event), style = type.bodySmall, color = tokens.text)
            val detail = eventDetail(event)
            if (detail.isNotBlank()) {
                Text(text = detail, style = type.micro, color = tokens.textSecondary)
            }
            val actor = event.actor()
            Text(
                text = if (actor.isNotBlank()) "${formatDateTime(event.at)} · $actor" else formatDateTime(event.at),
                style = type.micro,
                color = tokens.textTertiary
            )
        }
    }
}

private fun eventTitle(event: LineageEvent): String = when (event.type) {
    "created" -> "第一次落印，这块地有了主人"
    "transferred" -> "整块划转，换了主人"
    "absorbed" -> "并入了一块更早的领地"
    "renamed" -> "改名：${event.from.ifBlank { "未命名" }} → ${event.to.ifBlank { "未命名" }}"
    "emblem_changed" -> "换了一枚徽记"
    else -> "领地发生变化"
}

private fun eventDetail(event: LineageEvent): String = when (event.type) {
    "absorbed", "transferred" -> if (event.areaM2 > 0) formatArea(event.areaM2) else ""
    else -> ""
}
