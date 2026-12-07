package com.landenclosure.app.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.landenclosure.app.data.RemoteImages
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * 用户头像：有地址就取图，取不到（或本来就没有）就用昵称首字兜底。
 *
 * 兜底不是失败态 —— 排行榜里大多数对手没传过头像，首字圆底比灰色占位更像「人」。
 */
@Composable
fun RemoteAvatar(
    nickname: String,
    avatarUrl: String?,
    size: Dp,
    modifier: Modifier = Modifier
) {
    val tokens = tokens()
    val type = type()
    val url = avatarUrl?.trim().orEmpty()
    val state = remember(url) {
        if (url.isEmpty()) MutableStateFlow(null) else RemoteImages.stateOf(url)
    }
    val bitmap by state.collectAsState()

    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(tokens.surfaceSunken, CircleShape)
            .border(1.dp, tokens.glassBorder, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        val image = bitmap
        if (image != null) {
            Image(
                bitmap = image.asImageBitmap(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Text(
                text = nickname.trim().take(1).ifBlank { "圈" },
                style = if (size >= 48.dp) type.h2 else type.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = tokens.textSecondary
            )
        }
    }
}
