package com.landenclosure.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.landenclosure.app.data.Sport
import com.landenclosure.app.ui.theme.LocalReducedMotion
import com.landenclosure.app.ui.theme.LocalTokens
import com.landenclosure.app.ui.theme.LocalType
import com.landenclosure.app.ui.theme.Radius

@Composable
fun tokens() = LocalTokens.current

@Composable
fun type() = LocalType.current

@Composable
fun GlassCard(
    modifier: Modifier = Modifier,
    color: Color = tokens().surface,
    border: Color = tokens().line,
    radius: Dp = 20.dp,
    contentPadding: Dp = 20.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScopeAlias.() -> Unit
) {
    val shape = RoundedCornerShape(radius)
    Column(
        modifier = modifier
            .clip(shape)
            .background(color)
            .border(BorderStroke(1.dp, border), shape)
            .then(
                if (onClick != null) {
                    Modifier
                        .semantics(mergeDescendants = true) { role = Role.Button }
                        .clickable(onClick = onClick)
                } else {
                    Modifier
                }
            )
            .padding(contentPadding)
    ) { content() }
}

typealias ColumnScopeAlias = androidx.compose.foundation.layout.ColumnScope

@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    container: Color = tokens().accent,
    contentColor: Color = tokens().accentText,
    height: Dp = 52.dp
) {
    val shape = RoundedCornerShape(Radius.XXXL)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(if (enabled && !loading) container else container.copy(alpha = 0.45f))
            .clickable(enabled = enabled && !loading, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp),
                strokeWidth = 2.dp,
                color = contentColor
            )
        } else {
            Text(
                text = text,
                style = type().body.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                color = contentColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun SecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    container: Color = tokens().surfaceRaised,
    contentColor: Color = tokens().text,
    borderColor: Color = tokens().line,
    height: Dp = 52.dp
) {
    val shape = RoundedCornerShape(Radius.XXXL)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(container)
            .border(1.dp, borderColor, shape)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = text,
            style = type().body.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium),
            color = if (enabled) contentColor else contentColor.copy(alpha = 0.5f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
fun CircleIconButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    container: Color = tokens().glassRegular,
    tint: Color = tokens().text,
    border: Color = tokens().glassBorder
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(container)
            .border(1.dp, border, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = contentDescription, tint = tint, modifier = Modifier.size(size * 0.46f))
    }
}

@Composable
fun SportSegmented(
    selected: Sport,
    onSelect: (Sport) -> Unit,
    modifier: Modifier = Modifier
) {
    val reduce = LocalReducedMotion.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Radius.MD))
            .background(tokens().surfaceSunken)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        Sport.entries.forEach { sport ->
            val active = sport == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(38.dp)
                    .clip(RoundedCornerShape(Radius.SM))
                    .background(if (active) tokens().surfaceRaised else Color.Transparent)
                    .clickable { onSelect(sport) },
                contentAlignment = Alignment.Center
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(tokens().sport(sport.wire))
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = sport.label,
                        style = type().bodySmall.copy(
                            fontWeight = if (active) androidx.compose.ui.text.font.FontWeight.SemiBold else androidx.compose.ui.text.font.FontWeight.Normal
                        ),
                        color = if (active) tokens().text else tokens().textSecondary
                    )
                }
                if (active && !reduce) {
                    // 选中态不需要额外动画：颜色切换已经足够清楚。
                }
            }
        }
    }
}

@Composable
fun BackHeader(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    trailing: (@Composable () -> Unit)? = null
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .height(60.dp)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        CircleIconButton(
            icon = Icons.Rounded.ArrowBack,
            contentDescription = "返回",
            onClick = onBack,
            size = 44.dp,
            container = tokens().glassThin
        )
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = type().h3,
                color = tokens().text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (subtitle != null) {
                Text(
                    text = subtitle,
                    style = type().caption,
                    color = tokens().textSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        trailing?.invoke()
    }
}

@Composable
fun PageTitle(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    trailing: (@Composable () -> Unit)? = null
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = type().h1, color = tokens().text)
            if (subtitle != null) {
                Spacer(Modifier.height(4.dp))
                Text(text = subtitle, style = type().bodySmall, color = tokens().textSecondary)
            }
        }
        trailing?.invoke()
    }
}

@Composable
fun EmptyState(
    title: String,
    message: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 32.dp, vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(RoundedCornerShape(Radius.LG))
                .background(tokens().surfaceSunken),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Rounded.Check, contentDescription = null, tint = tokens().textTertiary)
        }
        Spacer(Modifier.height(16.dp))
        Text(text = title, style = type().h3, color = tokens().text)
        Spacer(Modifier.height(6.dp))
        Text(
            text = message,
            style = type().bodySmall,
            color = tokens().textSecondary,
            textAlign = TextAlign.Center
        )
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.height(18.dp))
            SecondaryButton(text = actionLabel, onClick = onAction, modifier = Modifier.width(180.dp), height = 46.dp)
        }
    }
}

enum class BannerTone { Info, Warning, Danger, Success }

@Composable
fun InlineBanner(
    text: String,
    modifier: Modifier = Modifier,
    tone: BannerTone = BannerTone.Info,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    val color = when (tone) {
        BannerTone.Info -> tokens().textSecondary
        BannerTone.Warning -> tokens().accent
        BannerTone.Danger -> tokens().danger
        BannerTone.Success -> tokens().ride
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Radius.MD))
            .background(color.copy(alpha = 0.12f))
            .border(1.dp, color.copy(alpha = 0.28f), RoundedCornerShape(Radius.MD))
            .padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(CircleShape)
                .background(color)
        )
        Spacer(Modifier.width(10.dp))
        Text(
            text = text,
            style = type().caption,
            color = tokens().text,
            modifier = Modifier.weight(1f)
        )
        if (actionLabel != null && onAction != null) {
            Text(
                text = actionLabel,
                style = type().caption.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                color = color,
                modifier = Modifier
                    .clickable(onClick = onAction)
                    .padding(start = 12.dp, top = 2.dp, bottom = 2.dp)
            )
        }
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = text,
            style = type().caption.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
            color = tokens().textSecondary,
            modifier = Modifier.weight(1f)
        )
        action?.invoke()
    }
}

@Composable
fun SettingRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    value: String? = null,
    icon: ImageVector? = null,
    danger: Boolean = false,
    onClick: (() -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(if (subtitle == null) 58.dp else 72.dp)
            .semantics(mergeDescendants = true) { if (onClick != null) role = Role.Button }
            .clickable(enabled = onClick != null) { onClick?.invoke() }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (danger) tokens().danger else tokens().textSecondary,
                modifier = Modifier.size(21.dp)
            )
            Spacer(Modifier.width(14.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = type().body,
                color = if (danger) tokens().danger else tokens().text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (subtitle != null) {
                Text(
                    text = subtitle,
                    style = type().caption,
                    color = tokens().textTertiary,
                    maxLines = 2
                )
            }
        }
        if (value != null) {
            Text(
                text = value,
                style = type().bodySmall,
                color = tokens().textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .padding(start = 12.dp)
                    .widthIn(max = 150.dp)
            )
        }
        if (trailing != null) {
            trailing()
        } else if (onClick != null) {
            Icon(
                Icons.Rounded.ChevronRight,
                contentDescription = null,
                tint = tokens().textTertiary,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

@Composable
fun StatCell(
    value: String,
    label: String,
    modifier: Modifier = Modifier,
    valueColor: Color = tokens().text,
    valueStyle: androidx.compose.ui.text.TextStyle = type().h3
) {
    Column(modifier = modifier) {
        Text(
            text = value,
            style = valueStyle,
            color = valueColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        Spacer(Modifier.height(2.dp))
        Text(text = label, style = type().caption, color = tokens().textTertiary, maxLines = 1)
    }
}

@Composable
fun DividerLine(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(tokens().line)
    )
}

@Composable
fun LoadingBlock(modifier: Modifier = Modifier, label: String = "加载中") {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        CircularProgressIndicator(
            modifier = Modifier.size(24.dp),
            strokeWidth = 2.dp,
            color = tokens().textTertiary
        )
        Spacer(Modifier.height(12.dp))
        Text(text = label, style = type().caption, color = tokens().textTertiary)
    }
}

@Composable
fun SheetHandle(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .padding(top = 10.dp, bottom = 6.dp)
            .size(width = 38.dp, height = 4.dp)
            .clip(CircleShape)
            .background(tokens().line)
    )
}

@Composable
fun AppDialog(
    title: String,
    message: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    dismissLabel: String = "取消",
    danger: Boolean = false
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = tokens().surface,
        titleContentColor = tokens().text,
        textContentColor = tokens().textSecondary,
        title = { Text(text = title, style = type().h3) },
        text = { Text(text = message, style = type().bodySmall) },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(
                    text = confirmLabel,
                    color = if (danger) tokens().danger else tokens().accent,
                    style = type().bodySmall.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(text = dismissLabel, color = tokens().textSecondary, style = type().bodySmall)
            }
        }
    )
}

@Composable
fun BottomSheetSurface(
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens().overlay.copy(alpha = 0.5f))
            .clickable(onClick = onDismiss)
    ) {
        Surface(
            modifier = modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .navigationBarsPadding(),
            color = tokens().surface,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            tonalElevation = 0.dp
        ) {
            Column(modifier = Modifier.padding(horizontal = 20.dp)) {
                SheetHandle(Modifier.align(Alignment.CenterHorizontally))
                content()
            }
        }
    }
}

@Composable
fun AnimatedBanner(visible: Boolean, content: @Composable () -> Unit) {
    val reduce = LocalReducedMotion.current
    AnimatedVisibility(
        visible = visible,
        enter = if (reduce) fadeIn(tween(0)) else fadeIn(tween(180)),
        exit = if (reduce) fadeOut(tween(0)) else fadeOut(tween(120))
    ) {
        content()
    }
}

@Composable
fun IconTextRow(
    icon: ImageVector,
    text: String,
    modifier: Modifier = Modifier,
    tint: Color = tokens().textSecondary
) {
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(6.dp))
        Text(text = text, style = type().caption, color = tint)
    }
}

@Composable
fun CloseButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    CircleIconButton(
        icon = Icons.Rounded.Close,
        contentDescription = "关闭",
        onClick = onClick,
        modifier = modifier,
        size = 44.dp,
        container = tokens().surfaceSunken
    )
}
