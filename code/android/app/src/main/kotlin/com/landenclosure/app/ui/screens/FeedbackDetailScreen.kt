package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.FeedbackItem
import com.landenclosure.app.data.formatDateTime
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.theme.Radius

@Composable
fun FeedbackDetailScreen(app: LandApp, feedbackId: String, onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()
    var item by remember { mutableStateOf<FeedbackItem?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(feedbackId) {
        runCatching { app.api.feedbackDetail(feedbackId) }
            .onSuccess { item = it }
            .onFailure { error = it.message ?: "加载失败" }
        loading = false
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "反馈详情", onBack = onBack)

        when {
            loading -> LoadingBlock(modifier = Modifier.padding(top = 48.dp))
            item == null -> EmptyState(
                title = "反馈不存在",
                message = error ?: "它可能已被删除。",
                modifier = Modifier.padding(top = 56.dp)
            )
            else -> {
                val data = item!!
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                ) {
                    GlassCard {
                        Text(
                            text = if (data.type == "suggestion") "功能建议" else "问题反馈",
                            style = type.micro.copy(fontWeight = FontWeight.SemiBold),
                            color = tokens.accentText,
                            modifier = Modifier
                                .clip(RoundedCornerShape(Radius.SM))
                                .background(tokens.accent.copy(alpha = 0.22f))
                                .padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                        Spacer(Modifier.height(10.dp))
                        Text(text = data.content, style = type.body, color = tokens.text)
                        Spacer(Modifier.height(10.dp))
                        Text(
                            text = "${data.category.ifBlank { "其它" }} · ${statusLabel(data.status)} · ${formatDateTime(data.createdAt)}",
                            style = type.micro,
                            color = tokens.textTertiary
                        )
                        if (data.imageCount > 0) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = "已附带 ${data.imageCount} 张截图，管理员可在后台查看",
                                style = type.micro,
                                color = tokens.textSecondary
                            )
                        }
                    }

                    if (!data.reply.isNullOrBlank()) {
                        Spacer(Modifier.height(16.dp))
                        SectionTitle("官方回复")
                        GlassCard(color = tokens.glassThick) {
                            Text(text = data.reply!!, style = type.bodySmall, color = tokens.text)
                            if (data.updatedAt.isNotBlank()) {
                                Spacer(Modifier.height(8.dp))
                                Text(
                                    text = formatDateTime(data.updatedAt),
                                    style = type.micro,
                                    color = tokens.textTertiary
                                )
                            }
                        }
                    } else {
                        Spacer(Modifier.height(16.dp))
                        Text(
                            text = "我们已收到，处理后会在这里回复。",
                            style = type.bodySmall,
                            color = tokens.textSecondary
                        )
                    }

                    Spacer(Modifier.height(26.dp))
                }
            }
        }
    }
}
