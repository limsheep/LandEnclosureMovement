package com.landenclosure.app.ui.theme

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.landenclosure.app.data.ThemeMode
import com.landenclosure.app.data.ThemeStyle

/** 三套主题风格与模式定义在 data.SettingsStore，主题层只负责取色。 */

object Palette {
    val Run = Color(0xFFE23D2B)
    val Ride = Color(0xFF1E8C4A)
    val Walk = Color(0xFFE09A12)
    val Danger = Color(0xFFB42318)
    val Pending = Color(0xFF8A6A2F)
    val Paper = Color(0xFFF4F1EA)
    val Ink = Color(0xFF17211B)
    val InkSecondary = Color(0xFF5E6A62)
    val Line = Color(0xFFE4DDD2)
    val OnAccentDark = Color(0xFF17110A)
    val White = Color(0xFFFFFFFF)
}

/** 2.4 起圆角只走这条刻度，不再散落 3~26dp 的数字。 */
object Radius {
    val XS = 4.dp
    val SM = 8.dp
    val MD = 12.dp
    val LG = 16.dp
    val XL = 20.dp
    val XXL = 24.dp
    val XXXL = 28.dp
    val Pill = 999.dp
}

data class ThemeTokens(
    val style: ThemeStyle,
    val dark: Boolean,
    val canvas: Color,
    val surface: Color,
    val surfaceRaised: Color,
    val surfaceSunken: Color,
    val overlay: Color,
    val text: Color,
    val textSecondary: Color,
    val textTertiary: Color,
    val line: Color,
    val accent: Color,
    val accentText: Color,
    val danger: Color,
    val run: Color,
    val ride: Color,
    val walk: Color,
    val onRun: Color,
    val onRide: Color,
    val onWalk: Color,
    val glassThin: Color,
    val glassRegular: Color,
    val glassThick: Color,
    val glassBorder: Color,
    val glassHighlight: Color,
    val shadow: Color,
    val shadowColor: Color,
    val mapOwnFill: Color,
    val mapOwnStroke: Color,
    val mapOtherFill: Color,
    val mapOtherStroke: Color,
    val mapPendingFill: Color,
    val mapPendingStroke: Color,
    val mapLand: Color,
    val mapWater: Color,
    val mapRoad: Color,
    val mapGrid: Color
) {
    fun sport(sport: String): Color = when (sport) {
        "run" -> run
        "ride" -> ride
        else -> walk
    }

    fun onSport(sport: String): Color = when (sport) {
        "run" -> onRun
        "ride" -> onRide
        else -> onWalk
    }
}

private fun base(style: ThemeStyle, dark: Boolean): ThemeTokens = if (dark) ThemeTokens(
            style = style, dark = true,
            canvas = Color(0xFF0B1210), surface = Color(0xFF161E1A), surfaceRaised = Color(0xFF1D2822),
            surfaceSunken = Color(0xFF0E1713), overlay = Color(0xCC0B1210),
            text = Color(0xFFF2F6F2), textSecondary = Color(0xFFB6C2B8), textTertiary = Color(0xFF84948A),
            line = Color(0x2EFFFFFF), accent = Color(0xFFD8B26A), accentText = Color(0xFF1A140A),
            danger = Color(0xFFF0857A), run = Color(0xFFF07A66), ride = Color(0xFF57B98F), walk = Color(0xFFD8A64A),
            onRun = Color(0xFF1E0E0A), onRide = Color(0xFF06140D), onWalk = Color(0xFF1A1206),
            glassThin = Color(0x1FFFFFFF), glassRegular = Color(0x2BFFFFFF), glassThick = Color(0x3DFFFFFF),
            glassBorder = Color(0x3DFFFFFF), glassHighlight = Color(0x22FFFFFF),
            shadow = Color(0x66000000), shadowColor = Color(0xFF050806),
            mapOwnFill = Color(0xFF57B98F).copy(alpha = 0.30f), mapOwnStroke = Color(0xFF6FD0A6),
            mapOtherFill = Color(0xFFB6C2B8).copy(alpha = 0.14f), mapOtherStroke = Color(0xFFB6C2B8),
            mapPendingFill = Color(0xFFD8B26A).copy(alpha = 0.12f), mapPendingStroke = Color(0xFFD8B26A),
            mapLand = Color(0xFF121A16), mapWater = Color(0xFF0C1519), mapRoad = Color(0xFF243029), mapGrid = Color(0xFF1D2822)
        ) else ThemeTokens(
            style = style, dark = false,
            canvas = Color(0xFFEDF2EE), surface = Color(0xFFF7FAF8), surfaceRaised = Color(0xFFFFFFFF),
            surfaceSunken = Color(0xFFE4EBE6), overlay = Color(0xE6F4F7F4),
            text = Color(0xFF102018), textSecondary = Color(0xFF4A5B51), textTertiary = Color(0xFF5C6A62),
            line = Color(0x14211816), accent = Color(0xFF8F6A24), accentText = Color(0xFFFFFFFF),
            danger = Color(0xFFB42318), run = Color(0xFFC84532), ride = Color(0xFF24725F), walk = Color(0xFFB47C24),
            onRun = Color(0xFFFFFFFF), onRide = Color(0xFFFFFFFF), onWalk = Color(0xFF1F1608),
            glassThin = Color(0x59FFFFFF), glassRegular = Color(0xA6FFFFFF), glassThick = Color(0xE6FFFFFF),
            glassBorder = Color(0x8CFFFFFF), glassHighlight = Color(0xCCFFFFFF),
            shadow = Color(0x1F17211B), shadowColor = Color(0xFF1D2A22),
            mapOwnFill = Color(0xFF24725F).copy(alpha = 0.22f), mapOwnStroke = Color(0xFF24725F),
            mapOtherFill = Color(0xFF5E6A62).copy(alpha = 0.12f), mapOtherStroke = Color(0xFF5E6A62),
            mapPendingFill = Color(0xFFB47C24).copy(alpha = 0.12f), mapPendingStroke = Color(0xFFB47C24),
            mapLand = Color(0xFFF1F4EE), mapWater = Color(0xFFDCE7E6), mapRoad = Color(0xFFE3E2D8), mapGrid = Color(0xFFDDE4DD)
        )

fun themeTokens(style: ThemeStyle, mode: ThemeMode, systemDark: Boolean): ThemeTokens {
    val dark = when (mode) {
        ThemeMode.System -> systemDark
        ThemeMode.Light -> false
        ThemeMode.Dark -> true
    }
    return base(style, dark)
}

val LocalTokens = staticCompositionLocalOf { base(ThemeStyle.Glass, false) }
val LocalReducedMotion = staticCompositionLocalOf { false }
