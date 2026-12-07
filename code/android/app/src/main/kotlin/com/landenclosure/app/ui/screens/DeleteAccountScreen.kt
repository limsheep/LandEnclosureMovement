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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.launch

@Composable
fun DeleteAccountScreen(app: LandApp, onBack: () -> Unit, onDeleted: () -> Unit) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    var confirmText by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "注销账号", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            GlassCard(color = tokens.run.copy(alpha = 0.10f), border = tokens.run.copy(alpha = 0.45f)) {
                Text(
                    text = "注销后不可恢复",
                    style = type.h3.copy(fontWeight = FontWeight.SemiBold),
                    color = tokens.run
                )
                Spacer(Modifier.height(8.dp))
                listOf(
                    "账号、昵称、领地码与头像会被永久删除；",
                    "三层地图上的全部领地与历史记录会被清除；",
                    "未同步的本地轨迹会一并删除；",
                    "已提交的反馈将保留为匿名记录。"
                ).forEach { line ->
                    Text(text = "· $line", style = type.bodySmall, color = tokens.textSecondary)
                    Spacer(Modifier.height(4.dp))
                }
            }

            Spacer(Modifier.height(18.dp))
            Text(
                text = "请输入「注销」以确认",
                style = type.bodySmall,
                color = tokens.textSecondary
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = confirmText,
                onValueChange = { confirmText = it.trim() },
                singleLine = true,
                placeholder = { Text("注销", style = type.caption) },
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = tokens.text,
                    unfocusedTextColor = tokens.text,
                    focusedBorderColor = tokens.run,
                    unfocusedBorderColor = tokens.line,
                    cursorColor = tokens.run
                ),
                modifier = Modifier.fillMaxWidth()
            )

            error?.let {
                Spacer(Modifier.height(12.dp))
                InlineBanner(
                    text = it,
                    tone = com.landenclosure.app.ui.components.BannerTone.Danger
                )
            }

            Spacer(Modifier.height(20.dp))
            PrimaryButton(
                text = if (busy) "正在注销…" else "永久注销账号",
                onClick = {
                    scope.launch {
                        busy = true
                        error = null
                        runCatching { app.appState.deleteAccount() }
                            .onSuccess { onDeleted() }
                            .onFailure { error = it.message ?: "注销失败，请稍后再试" }
                        busy = false
                    }
                },
                enabled = confirmText == "注销" && !busy,
                loading = busy,
                container = tokens.run,
                contentColor = tokens.onRun
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = "如果只是暂时不想运动，可以直接退出登录，不必注销。",
                style = type.micro,
                color = tokens.textTertiary
            )
            Spacer(Modifier.height(28.dp))
        }
    }
}
