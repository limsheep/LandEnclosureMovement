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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.ThemeMode
import com.landenclosure.app.data.ThemeStyle
import com.landenclosure.app.ui.components.AppDialog
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.SettingRow
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.launch
import com.landenclosure.app.ui.theme.Radius

@Composable
fun SettingsScreen(
    app: LandApp,
    onBack: () -> Unit,
    onOpenPrivacy: () -> Unit,
    onOpenAbout: () -> Unit,
    onDeleteAccount: () -> Unit,
    onLoggedOut: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    val themeStyle by app.settings.themeStyle.collectAsState()
    val themeMode by app.settings.themeMode.collectAsState()
    val mapLabels by app.settings.mapLabels.collectAsState()
    val haptics by app.settings.haptics.collectAsState()
    val reducedMotion by app.settings.reducedMotion.collectAsState()
    val showChanges by app.settings.showChanges.collectAsState()

    var showServerDialog by remember { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "设置", onBack = onBack)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            SectionTitle("显示")
            GlassCard {
                Text(text = "明暗模式", style = type.caption, color = tokens.textSecondary)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ThemeMode.entries.forEach { mode ->
                        ChoicePill(
                            text = mode.label,
                            selected = themeMode == mode,
                            onClick = { scope.launch { app.settings.setThemeMode(mode) } },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
            SectionTitle("地图")
            GlassCard {
                SettingRow(
                    title = "显示领地名称",
                    subtitle = "缩放足够近时在区块上显示名字",
                    trailing = {
                        Switch(
                            checked = mapLabels,
                            onCheckedChange = { value -> scope.launch { app.settings.setMapLabels(value) } },
                            colors = switchColors()
                        )
                    }
                )
                SettingRow(
                    title = "记录边界变化",
                    subtitle = "结算后展示本次新增与失去的领地",
                    trailing = {
                        Switch(
                            checked = showChanges,
                            onCheckedChange = { value -> scope.launch { app.settings.setShowChanges(value) } },
                            colors = switchColors()
                        )
                    }
                )
            }

            Spacer(Modifier.height(16.dp))
            SectionTitle("交互")
            GlassCard {
                SettingRow(
                    title = "触感反馈",
                    subtitle = "开始、暂停、落印时轻微震动",
                    trailing = {
                        Switch(
                            checked = haptics,
                            onCheckedChange = { value -> scope.launch { app.settings.setHaptics(value) } },
                            colors = switchColors()
                        )
                    }
                )
                SettingRow(
                    title = "减少动效",
                    subtitle = "关闭脉冲、落印弹跳等装饰动画",
                    trailing = {
                        Switch(
                            checked = reducedMotion,
                            onCheckedChange = { value -> scope.launch { app.settings.setReducedMotion(value) } },
                            colors = switchColors()
                        )
                    }
                )
            }

            Spacer(Modifier.height(16.dp))
            SectionTitle("服务")
            GlassCard {
                SettingRow(
                    title = "服务器地址",
                    subtitle = "真机联调时可改为开发机的局域网地址",
                    value = app.settings.baseUrl.removePrefix("https://").removePrefix("http://").removeSuffix("/v1"),
                    onClick = { showServerDialog = true }
                )
                SettingRow(
                    title = "隐私政策",
                    onClick = onOpenPrivacy
                )
                SettingRow(
                    title = "关于圈地运动",
                    value = app.appState.versionLabel(),
                    onClick = onOpenAbout
                )
            }

            Spacer(Modifier.height(16.dp))
            SectionTitle("账号")
            GlassCard {
                SettingRow(
                    title = "退出登录",
                    onClick = { confirmLogout = true }
                )
                SettingRow(
                    title = "注销账号",
                    subtitle = "永久删除账号与全部领地，不可恢复",
                    danger = true,
                    onClick = onDeleteAccount
                )
            }

            Spacer(Modifier.height(28.dp))
        }
    }

    if (showServerDialog) {
        var url by remember { mutableStateOf(app.settings.baseUrl) }
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            containerColor = tokens.surface,
            title = { Text("服务器地址", style = type.h3) },
            text = {
                Column {
                    Text(
                        text = "需以 /v1 结尾。例如 http://192.168.1.8:8787/v1",
                        style = type.caption,
                        color = tokens.textSecondary
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it.trim() },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = tokens.text,
                            unfocusedTextColor = tokens.text,
                            focusedBorderColor = tokens.accent,
                            unfocusedBorderColor = tokens.line,
                            cursorColor = tokens.accent
                        )
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    scope.launch {
                        app.settings.setBaseUrl(url)
                        showServerDialog = false
                    }
                }) {
                    Text("保存", color = tokens.accent, style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold))
                }
            },
            dismissButton = {
                TextButton(onClick = { showServerDialog = false }) {
                    Text("取消", color = tokens.textSecondary, style = type.bodySmall)
                }
            }
        )
    }

    if (confirmLogout) {
        AppDialog(
            title = "退出登录？",
            message = "本机缓存的未上传轨迹会保留；重新登录后可继续同步。",
            confirmLabel = "退出",
            danger = true,
            onConfirm = {
                confirmLogout = false
                scope.launch {
                    app.appState.logout()
                    onLoggedOut()
                }
            },
            onDismiss = { confirmLogout = false }
        )
    }
}

@Composable
private fun ChoicePill(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val tokens = tokens()
    val type = type()
    Box(
        modifier = modifier
            .height(44.dp)
            .clip(RoundedCornerShape(Radius.MD))
            .background(if (selected) tokens.accent else tokens.surfaceSunken)
            .semantics(mergeDescendants = true) { role = Role.Button }
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = text,
            style = type.caption.copy(fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal),
            color = if (selected) tokens.accentText else tokens.textSecondary
        )
    }
}

@Composable
private fun switchColors() = SwitchDefaults.colors(
    checkedThumbColor = tokens().accentText,
    checkedTrackColor = tokens().accent,
    uncheckedThumbColor = tokens().textTertiary,
    uncheckedTrackColor = tokens().surfaceSunken,
    uncheckedBorderColor = tokens().line
)
