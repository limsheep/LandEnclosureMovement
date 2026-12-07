package com.landenclosure.app.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.landenclosure.app.data.ThemeMode
import com.landenclosure.app.data.ThemeStyle

@Composable
fun LandTheme(
    style: ThemeStyle,
    mode: ThemeMode,
    reducedMotion: Boolean = false,
    content: @Composable () -> Unit
) {
    val systemDark = isSystemInDarkTheme()
    val tokens = remember(style, mode, systemDark) { themeTokens(style, mode, systemDark) }
    val type = remember { appType() }
    val colorScheme = if (tokens.dark) {
        darkColorScheme(
            primary = tokens.accent,
            onPrimary = tokens.accentText,
            secondary = tokens.ride,
            onSecondary = tokens.onRide,
            background = tokens.canvas,
            onBackground = tokens.text,
            surface = tokens.surface,
            onSurface = tokens.text,
            surfaceVariant = tokens.surfaceRaised,
            onSurfaceVariant = tokens.textSecondary,
            outline = tokens.line,
            error = tokens.danger,
            onError = Color.White,
            scrim = Color(0x99000000)
        )
    } else {
        lightColorScheme(
            primary = tokens.accent,
            onPrimary = tokens.accentText,
            secondary = tokens.ride,
            onSecondary = tokens.onRide,
            background = tokens.canvas,
            onBackground = tokens.text,
            surface = tokens.surface,
            onSurface = tokens.text,
            surfaceVariant = tokens.surfaceRaised,
            onSurfaceVariant = tokens.textSecondary,
            outline = tokens.line,
            error = tokens.danger,
            onError = Color.White,
            scrim = Color(0x6617211B)
        )
    }
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = !tokens.dark
            WindowCompat.getInsetsController(window, view).isAppearanceLightNavigationBars = !tokens.dark
        }
    }
    CompositionLocalProvider(
        LocalTokens provides tokens,
        LocalType provides type,
        LocalReducedMotion provides reducedMotion
    ) {
        MaterialTheme(colorScheme = colorScheme, typography = materialTypography(type), content = content)
    }
}
