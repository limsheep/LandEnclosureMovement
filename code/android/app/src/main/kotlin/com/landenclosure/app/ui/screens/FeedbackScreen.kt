package com.landenclosure.app.ui.screens

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.FeedbackImagePayload
import com.landenclosure.app.data.FeedbackItem
import com.landenclosure.app.data.ImageEncode
import com.landenclosure.app.data.formatDateTime
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.EmptyState
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.LoadingBlock
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.landenclosure.app.ui.theme.Radius

@Composable
fun FeedbackScreen(app: LandApp, onBack: () -> Unit, onOpenDetail: (String) -> Unit) {
    val tokens = tokens()
    val type = type()
    val scope = rememberCoroutineScope()
    var feedbacks by remember { mutableStateOf<List<FeedbackItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var composing by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }

    suspend fun reload() {
        loading = true
        error = null
        runCatching { app.api.feedback() }
            .onSuccess { feedbacks = it }
            .onFailure { error = it.message ?: "反馈加载失败" }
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
            title = "意见反馈",
            onBack = onBack,
            trailing = {
                Text(
                    text = "写反馈",
                    style = type.caption.copy(fontWeight = FontWeight.SemiBold),
                    color = tokens.ride,
                    modifier = Modifier
                        .clip(RoundedCornerShape(Radius.MD))
                        .clickable { composing = true }
                        .padding(horizontal = 10.dp, vertical = 8.dp)
                )
            }
        )

        when {
            loading -> LoadingBlock(modifier = Modifier.padding(top = 48.dp))
            feedbacks.isEmpty() -> EmptyState(
                title = "还没有反馈记录",
                message = "遇到问题、想要新能力，或对地图与结算有想法，都可以告诉我们。",
                actionLabel = "写第一条反馈",
                onAction = { composing = true },
                modifier = Modifier.padding(top = 56.dp)
            )
            else -> LazyColumn(
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                error?.let {
                    item {
                        InlineBanner(
                            text = it,
                            tone = com.landenclosure.app.ui.components.BannerTone.Warning
                        )
                    }
                }
                items(feedbacks, key = { it.id }) { item ->
                    GlassCard(onClick = { onOpenDetail(item.id) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = if (item.type == "suggestion") "建议" else "问题",
                                style = type.micro.copy(fontWeight = FontWeight.SemiBold),
                                color = tokens.accentText,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(Radius.SM))
                                    .background(tokens.accent.copy(alpha = 0.22f))
                                    .padding(horizontal = 7.dp, vertical = 3.dp)
                            )
                            Spacer(Modifier.size(8.dp))
                            Text(
                                text = statusLabel(item.status),
                                style = type.micro,
                                color = if (item.reply.isNullOrBlank()) tokens.textTertiary else tokens.ride
                            )
                            Spacer(Modifier.weight(1f))
                            Text(text = formatDateTime(item.createdAt), style = type.micro, color = tokens.textTertiary)
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = item.content,
                            style = type.bodySmall,
                            color = tokens.text,
                            maxLines = 3
                        )
                        if (!item.reply.isNullOrBlank()) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = "官方回复：${item.reply}",
                                style = type.micro,
                                color = tokens.ride,
                                maxLines = 2
                            )
                        }
                    }
                }
            }
        }
    }

    if (composing) {
        var typeOf by remember { mutableStateOf("issue") }
        var category by remember { mutableStateOf("map") }
        var content by remember { mutableStateOf("") }
        var picked by remember { mutableStateOf<List<Uri>>(emptyList()) }
        var logName by remember { mutableStateOf<String?>(null) }
        var logText by remember { mutableStateOf<String?>(null) }
        val context = LocalContext.current
        val pickLog = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.OpenDocument()
        ) { uri ->
            if (uri != null) {
                runCatching {
                    context.contentResolver.takePersistableUriPermission(
                        uri,
                        android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                }
                val name = runCatching {
                    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                        ?.use { cursor ->
                            if (cursor.moveToFirst()) cursor.getString(0) else null
                        }
                }.getOrNull() ?: "运行日志.txt"
                val text = runCatching {
                    context.contentResolver.openInputStream(uri)?.use { input ->
                        input.readBytes().toString(Charsets.UTF_8)
                    }
                }.getOrNull()
                if (text.isNullOrBlank()) {
                    error = "日志文件读取失败或为空"
                } else {
                    logName = name
                    logText = text.take(65536)
                }
            }
        }
        val pickImages = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.PickMultipleVisualMedia(ImageEncode.MAX_IMAGES)
        ) { uris ->
            if (uris.isNotEmpty()) {
                picked = (picked + uris).distinct().take(ImageEncode.MAX_IMAGES)
            }
        }
        AlertDialog(
            onDismissRequest = { if (!busy) composing = false },
            containerColor = tokens.surface,
            title = { Text("写反馈", style = type.h3) },
            text = {
                Column {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("issue" to "问题", "suggestion" to "建议").forEach { (key, label) ->
                            val selected = typeOf == key
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(38.dp)
                                    .clip(RoundedCornerShape(Radius.MD))
                                    .background(if (selected) tokens.accent else tokens.surfaceSunken)
                                    .clickable { typeOf = key },
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = label,
                                    style = type.caption,
                                    color = if (selected) tokens.accentText else tokens.textSecondary
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        listOf(
                            "map" to "地图与领地",
                            "location" to "定位",
                            "settlement" to "记录与结算",
                            "record" to "轨迹",
                            "login" to "账号与登录",
                            "performance" to "闪退与卡顿",
                            "other" to "其它"
                        ).forEach { (code, label) ->
                            val selected = category == code
                            Box(
                                modifier = Modifier
                                    .width(92.dp)
                                    .height(34.dp)
                                    .clip(RoundedCornerShape(Radius.SM))
                                    .background(if (selected) tokens.accent else tokens.surfaceSunken)
                                    .clickable { category = code },
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = label,
                                    style = type.micro,
                                    color = if (selected) tokens.accentText else tokens.textSecondary
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = content,
                        onValueChange = { if (it.length <= 800) content = it },
                        minLines = 4,
                        placeholder = { Text("描述发生了什么，或你希望怎样改进", style = type.caption) },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = tokens.text,
                            unfocusedTextColor = tokens.text,
                            focusedBorderColor = tokens.ride,
                            unfocusedBorderColor = tokens.line,
                            cursorColor = tokens.ride
                        )
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = if (content.isNotEmpty() && content.trim().length < 5) "至少写 5 个字" else "",
                            style = type.micro,
                            color = tokens.danger
                        )
                        Text(
                            text = "${content.length}/800",
                            style = type.micro,
                            color = tokens.textTertiary
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = "截图（可选，最多 3 张）",
                        style = type.micro,
                        color = tokens.textTertiary
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        picked.forEachIndexed { index, uri ->
                            FeedbackThumb(
                                uri = uri,
                                onRemove = { picked = picked.filterIndexed { i, _ -> i != index } }
                            )
                        }
                        if (picked.size < ImageEncode.MAX_IMAGES) {
                            Box(
                                modifier = Modifier
                                    .size(72.dp)
                                    .clip(RoundedCornerShape(Radius.MD))
                                    .background(tokens.surfaceSunken)
                                    .border(1.dp, tokens.line, RoundedCornerShape(Radius.MD))
                                    .clickable {
                                        pickImages.launch(
                                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                        )
                                    },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Filled.Add,
                                    contentDescription = "添加截图",
                                    tint = tokens.textTertiary,
                                    modifier = Modifier.size(24.dp)
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "截图会压到长边 ${ImageEncode.MAX_SIDE} 再上传",
                        style = type.micro,
                        color = tokens.textTertiary
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = logName ?: "附加运行日志（可选，txt/log）",
                            style = type.micro,
                            color = if (logName == null) tokens.textTertiary else tokens.ride,
                            modifier = Modifier.weight(1f)
                        )
                        TextButton(
                            onClick = { if (logName == null) pickLog.launch(arrayOf("text/plain", "application/octet-stream")) else { logName = null; logText = null } }
                        ) {
                            Text(if (logName == null) "选择" else "移除", style = type.micro, color = tokens.ride)
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        if (content.trim().length < 5) return@TextButton
                        scope.launch {
                            busy = true
                            error = null
                            val payloads = mutableListOf<FeedbackImagePayload>()
                            var failed = false
                            for (uri in picked) {
                                val encoded = withContext(Dispatchers.IO) { ImageEncode.encode(context, uri) }
                                if (encoded == null) {
                                    failed = true
                                    break
                                }
                                payloads += encoded
                            }
                            if (failed) {
                                error = "有截图读取失败，换一张试试"
                                busy = false
                                return@launch
                            }
                            runCatching { app.api.submitFeedback(typeOf, category, content.trim(), payloads, logText) }
                                .onSuccess {
                                    composing = false
                                    content = ""
                                    picked = emptyList()
                                    logName = null
                                    logText = null
                                    reload()
                                }
                                .onFailure { error = it.message ?: "提交失败" }
                            busy = false
                        }
                    },
                    enabled = content.trim().length >= 5 && !busy
                ) {
                    Text(if (busy) "提交中…" else "提交", color = tokens.ride, style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold))
                }
            },
            dismissButton = {
                TextButton(onClick = { composing = false }) {
                    Text("取消", color = tokens.textSecondary, style = type.bodySmall)
                }
            }
        )
    }
}

@Composable
private fun FeedbackThumb(uri: Uri, onRemove: () -> Unit) {
    val tokens = tokens()
    val context = LocalContext.current
    val bitmap by produceState<ImageBitmap?>(initialValue = null, uri) {
        value = withContext(Dispatchers.IO) { decodeThumb(context, uri) }
    }
    Box(modifier = Modifier.size(72.dp)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(Radius.MD))
                .background(tokens.surfaceSunken)
                .border(1.dp, tokens.line, RoundedCornerShape(Radius.MD))
        ) {
            bitmap?.let {
                Image(
                    bitmap = it,
                    contentDescription = "已选截图",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
        }
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .size(20.dp)
                .clip(CircleShape)
                .background(tokens.overlay)
                .clickable(onClick = onRemove),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Filled.Close,
                contentDescription = "移除截图",
                tint = tokens.text,
                modifier = Modifier.size(13.dp)
            )
        }
    }
}

private fun decodeThumb(context: android.content.Context, uri: Uri): ImageBitmap? {
    return runCatching {
        val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use {
            android.graphics.BitmapFactory.decodeStream(it, null, bounds)
        }
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= 160 || bounds.outHeight / (sample * 2) >= 160) sample *= 2
        val options = android.graphics.BitmapFactory.Options().apply { inSampleSize = sample }
        context.contentResolver.openInputStream(uri)?.use {
            android.graphics.BitmapFactory.decodeStream(it, null, options)?.asImageBitmap()
        }
    }.getOrNull()
}

internal fun statusLabel(status: String): String = when (status) {
    "new" -> "待处理"
    "open" -> "处理中"
    "replied" -> "已回复"
    "closed", "resolved" -> "已解决"
    else -> status
}
