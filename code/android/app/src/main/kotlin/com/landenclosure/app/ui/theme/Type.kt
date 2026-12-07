package com.landenclosure.app.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp

/**
 * 设计系统 2.2 的 8 档字阶：display / h1 / h2 / h3 / body / bodySmall / caption / micro。
 * 行高与字距严格对齐 design/tokens/2.2.json。
 */
data class AppType(
    val display: TextStyle,
    val h1: TextStyle,
    val h2: TextStyle,
    val h3: TextStyle,
    val body: TextStyle,
    val bodySmall: TextStyle,
    val caption: TextStyle,
    val micro: TextStyle,
    val numeric: TextStyle
)

private fun style(
    size: Int,
    line: Int,
    weight: FontWeight,
    tracking: Double = 0.0
) = TextStyle(
    fontFamily = FontFamily.SansSerif,
    fontWeight = weight,
    fontSize = size.sp,
    lineHeight = line.sp,
    letterSpacing = tracking.sp
)

fun appType(): AppType = AppType(
    display = style(40, 48, FontWeight.SemiBold, -0.4),
    h1 = style(28, 36, FontWeight.SemiBold, -0.2),
    h2 = style(22, 30, FontWeight.SemiBold, -0.1),
    h3 = style(18, 26, FontWeight.SemiBold),
    body = style(16, 26, FontWeight.Normal),
    bodySmall = style(14, 22, FontWeight.Normal),
    caption = style(12, 18, FontWeight.Medium, 0.1),
    micro = style(11, 16, FontWeight.Medium, 0.2),
    numeric = style(40, 48, FontWeight.SemiBold, -0.4).copy(
        fontFeatureSettings = "tnum",
        textAlign = TextAlign.Start
    )
)

val LocalType = staticCompositionLocalOf { appType() }

fun materialTypography(type: AppType = appType()): Typography = Typography(
    displayLarge = type.display,
    displayMedium = type.h1,
    displaySmall = type.h2,
    headlineLarge = type.h1,
    headlineMedium = type.h2,
    headlineSmall = type.h3,
    titleLarge = type.h2,
    titleMedium = type.h3,
    titleSmall = type.bodySmall,
    bodyLarge = type.body,
    bodyMedium = type.bodySmall,
    bodySmall = type.caption,
    labelLarge = type.bodySmall,
    labelMedium = type.caption,
    labelSmall = type.micro
)
