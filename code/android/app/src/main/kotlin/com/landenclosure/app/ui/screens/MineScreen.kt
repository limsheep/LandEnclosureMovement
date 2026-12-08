package com.landenclosure.app.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.MilitaryTech
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.ImageEncode
import com.landenclosure.app.data.Sport
import com.landenclosure.app.data.formatArea
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.PageTitle
import com.landenclosure.app.ui.components.RemoteAvatar
import com.landenclosure.app.ui.components.SettingRow
import com.landenclosure.app.ui.components.SectionTitle
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun MineScreen(
    app: LandApp,
    onBack: (() -> Unit)?,
    onOpenRecords: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenLeaderboard: () -> Unit,
    onOpenMember: () -> Unit,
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

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var renameOpen by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf(false) }
    var renameDraft by remember(user?.nickname) { mutableStateOf(user?.nickname.orEmpty()) }
    var renameError by remember { mutableStateOf<String?>(null) }
    var uploadingAvatar by remember { mutableStateOf(false) }

    val pickAvatar = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) {
            return@rememberLauncherForActivityResult
        }
        scope.launch {
            uploadingAvatar = true
            val payload = withContext(Dispatchers.IO) { ImageEncode.encodeAvatar(context, uri) }
            if (payload == null) {
                uploadingAvatar = false
                app.appState.say("这张图读不出来，换一张试试")
                return@launch
            }
            runCatching { app.appState.changeAvatar(payload.first, payload.second) }
                .onSuccess { app.appState.say("头像已更新") }
                .onFailure { app.appState.say(it.message ?: "头像没有更新，请稍后重试") }
            uploadingAvatar = false
        }
    }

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
                    Box {
                        RemoteAvatar(
                            nickname = user?.nickname.orEmpty(),
                            avatarUrl = user?.avatarUrl,
                            size = 58.dp,
                            modifier = if (user == null) {
                                Modifier
                            } else {
                                Modifier.clickable { pickAvatar.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                            }
                        )
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .size(20.dp)
                                .clip(CircleShape)
                                .background(tokens.surfaceRaised)
                                .border(1.dp, tokens.glassBorder, CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.PhotoCamera,
                                contentDescription = "更换头像",
                                tint = tokens.textSecondary,
                                modifier = Modifier.size(12.dp)
                            )
                        }
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = if (user == null) Modifier else Modifier.clickable { renameOpen = true }
                        ) {
                            Text(
                                text = user?.nickname ?: "未登录",
                                style = type.h2,
                                color = tokens.text
                            )
                            if (user != null) {
                                Spacer(Modifier.width(6.dp))
                                Icon(
                                    imageVector = Icons.Rounded.Edit,
                                    contentDescription = "修改昵称",
                                    tint = tokens.textTertiary,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                        }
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
                            val areaText = formatArea(layer?.areaM2 ?: 0.0)
                            val areaParts = areaText.split(' ')
                            Row(verticalAlignment = Alignment.Bottom) {
                                Text(
                                    text = areaParts.first(),
                                    style = type.h3.copy(fontSize = 16.sp, lineHeight = 20.sp),
                                    color = tokens.text,
                                    maxLines = 1,
                                    softWrap = false
                                )
                                if (areaParts.size > 1) {
                                    Spacer(Modifier.width(3.dp))
                                    Text(
                                        text = areaParts[1],
                                        style = type.micro.copy(fontSize = 10.sp, lineHeight = 14.sp),
                                        color = tokens.textSecondary,
                                        modifier = Modifier.padding(bottom = 2.dp),
                                        maxLines = 1,
                                        softWrap = false
                                    )
                                }
                            }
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
                SettingRow(title = "会员与作品", icon = Icons.Rounded.MilitaryTech, onClick = onOpenMember)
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

        if (renameOpen) {
            AlertDialog(
                onDismissRequest = { if (!renaming) renameOpen = false },
                title = {
                    Text(text = "修改昵称", style = type.h2, color = tokens.text)
                },
                text = {
                    Column {
                        OutlinedTextField(
                            value = renameDraft,
                            onValueChange = {
                                renameDraft = it.take(16)
                                renameError = null
                            },
                            singleLine = true,
                            label = { Text("昵称") },
                            supportingText = { Text("${renameDraft.trim().length}/16 个字符") }
                        )
                        val message = renameError
                        if (message != null) {
                            Spacer(Modifier.height(6.dp))
                            Text(text = message, style = type.caption, color = tokens.danger)
                        }
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = !renaming,
                        onClick = {
                            val next = renameDraft.trim()
                            if (next.length < 2 || next.length > 16) {
                                renameError = "昵称需要 2–16 个字符"
                                return@TextButton
                            }
                            scope.launch {
                                renaming = true
                                runCatching { app.appState.rename(next) }
                                    .onSuccess {
                                        renameOpen = false
                                        app.appState.say("昵称已更新")
                                    }
                                    .onFailure {
                                        renameError = it.message ?: "昵称没有保存，请稍后重试"
                                    }
                                renaming = false
                            }
                        }
                    ) {
                        if (renaming) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                                color = tokens.accent
                            )
                        } else {
                            Text("保存")
                        }
                    }
                },
                dismissButton = {
                    TextButton(
                        enabled = !renaming,
                        onClick = { renameOpen = false }
                    ) {
                        Text("取消")
                    }
                }
            )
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
