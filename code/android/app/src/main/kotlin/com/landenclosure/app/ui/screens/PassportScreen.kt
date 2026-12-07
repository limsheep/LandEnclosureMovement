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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.PassportResponse
import com.landenclosure.app.data.Stamp
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import androidx.compose.foundation.Canvas

@Composable
fun PassportScreen(app: LandApp, onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()
    var passport by remember { mutableStateOf<PassportResponse?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { app.api.passport() }
            .onSuccess { passport = it }
            .onFailure { error = it.message ?: "护照加载失败" }
        loading = false
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "领地护照", onBack = onBack)

        when {
            loading -> LoadingBlock(modifier = Modifier.padding(top = 48.dp))
            passport == null -> EmptyState(
                title = "护照暂不可用",
                message = error ?: "稍后再试。",
                modifier = Modifier.padding(top = 56.dp)
            )
            else -> {
                val data = passport!!
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                ) {
                    if (error != null) {
                        InlineBanner(
                            text = error!!,
                            tone = com.landenclosure.app.ui.components.BannerTone.Warning,
                            modifier = Modifier.padding(bottom = 12.dp)
                        )
                    }
                    GlassCard(color = tokens.glassThick) {
                        Text(
                            text = data.title.ifBlank { "城市领地护照" },
                            style = type.h2,
                            color = tokens.text
                        )
                        Spacer(Modifier.height(6.dp))
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text(
                                text = data.earnedCount.toString(),
                                style = type.display.copy(color = tokens.accent)
                            )
                            Text(
                                text = " / ${data.total} 枚印章",
                                style = type.bodySmall,
                                color = tokens.textSecondary,
                                modifier = Modifier.padding(bottom = 8.dp)
                            )
                        }
                    }

                    Spacer(Modifier.height(16.dp))
                    Text("印章", style = type.caption, color = tokens.textTertiary)
                    Spacer(Modifier.height(8.dp))
                    data.stamps.chunked(2).forEach { rowStamps ->
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            rowStamps.forEach { stamp ->
                                StampCell(stamp = stamp, modifier = Modifier.weight(1f))
                            }
                            if (rowStamps.size == 1) Spacer(Modifier.weight(1f))
                        }
                        Spacer(Modifier.height(10.dp))
                    }
                    Spacer(Modifier.height(24.dp))
                }
            }
        }
    }
}

@Composable
private fun StampCell(stamp: Stamp, modifier: Modifier = Modifier) {
    val tokens = tokens()
    val type = type()
    GlassCard(modifier = modifier, color = tokens.glassRegular) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Canvas(modifier = Modifier.size(46.dp).alpha(if (stamp.earned) 1f else 0.32f)) {
                val radius = size.minDimension / 2f
                if (stamp.earned) {
                    drawCircle(color = tokens.accent, radius = radius, center = Offset(radius, radius), style = Stroke(width = 2.5f))
                    drawCircle(color = tokens.accent.copy(alpha = 0.16f), radius = radius - 4f, center = Offset(radius, radius))
                } else {
                    drawCircle(color = tokens.line, radius = radius, center = Offset(radius, radius), style = Stroke(width = 2f))
                }
                drawCircle(color = if (stamp.earned) tokens.accent else tokens.line, radius = 3.5f, center = Offset(radius, radius))
            }
            Spacer(Modifier.size(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stamp.name.ifBlank { "未命名印章" },
                    style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = if (stamp.earned) tokens.text else tokens.textSecondary
                )
                Text(
                    text = stamp.description,
                    style = type.micro,
                    color = tokens.textTertiary,
                    maxLines = 2
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = if (stamp.earned) "已获得" else "未获得",
                    style = type.micro,
                    color = if (stamp.earned) tokens.ride else tokens.textTertiary
                )
            }
        }
    }
}
