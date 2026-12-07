package com.landenclosure.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.AuthState
import com.landenclosure.app.ui.screens.LoginScreen
import com.landenclosure.app.ui.screens.OnboardingScreen
import com.landenclosure.app.ui.theme.LandTheme
import com.landenclosure.app.ui.theme.LocalTokens
import com.landenclosure.app.ui.theme.LocalType
import kotlinx.coroutines.launch

@Composable
fun LandRoot() {
    val app = LocalContext.current.applicationContext as LandApp
    val onboarding by app.settings.onboardingDone.collectAsState()
    val style by app.settings.themeStyle.collectAsState()
    val mode by app.settings.themeMode.collectAsState()
    val reducedMotion by app.settings.reducedMotion.collectAsState()
    val auth by app.appState.auth.collectAsState()

    LandTheme(style = style, mode = mode, reducedMotion = reducedMotion) {
        Surface(modifier = Modifier.fillMaxSize(), color = LocalTokens.current.canvas) {
            when (auth) {
                AuthState.Loading -> SplashScreen()
                AuthState.LoggedOut -> {
                    if (onboarding) {
                        LoginScreen(app)
                    } else {
                        OnboardingScreen(
                            onDone = {
                                app.appScope.launch {
                                    app.settings.setOnboardingDone(true)
                                }
                            }
                        )
                    }
                }
                AuthState.LoggedIn -> MainNav(app)
            }
        }
    }
}

private fun kotlinx.coroutines.CoroutineScope.noop() = Unit

@Composable
fun SplashScreen() {
    val tokens = LocalTokens.current
    val type = LocalType.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                androidx.compose.ui.graphics.Brush.verticalGradient(
                    listOf(tokens.canvas, tokens.surfaceSunken)
                )
            ),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            TerritoryMark(size = 88.dp, color = tokens.ride, line = tokens.text.copy(alpha = 0.25f))
            Spacer(Modifier.height(24.dp))
            Text(text = "圈地运动", style = type.display.copy(fontSize = 34.sp), color = tokens.text)
            Spacer(Modifier.height(8.dp))
            Text(
                text = "跑步、骑行、步行，各有一张领地地图。",
                style = type.bodySmall,
                color = tokens.textSecondary,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(36.dp))
            CircularProgressIndicator(
                modifier = Modifier.size(22.dp),
                strokeWidth = 2.dp,
                color = tokens.textTertiary
            )
        }
    }
}

@Composable
fun TerritoryMark(
    size: androidx.compose.ui.unit.Dp,
    color: Color,
    line: Color,
    modifier: Modifier = Modifier
) {
    androidx.compose.foundation.Canvas(modifier = modifier.size(size)) {
        val center = androidx.compose.ui.geometry.Offset(this.size.width / 2f, this.size.height / 2f)
        val radius = this.size.minDimension / 2f
        val path = androidx.compose.ui.graphics.Path()
        for (index in 0 until 6) {
            val angle = Math.toRadians(60.0 * index - 90)
            val point = androidx.compose.ui.geometry.Offset(
                center.x + (radius * 0.86f * Math.cos(angle)).toFloat(),
                center.y + (radius * 0.86f * Math.sin(angle)).toFloat()
            )
            if (index == 0) path.moveTo(point.x, point.y) else path.lineTo(point.x, point.y)
        }
        path.close()
        drawPath(path, color = color.copy(alpha = 0.16f))
        drawPath(
            path,
            color = color,
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.5.dp.toPx())
        )
        drawCircle(line, radius = radius * 0.10f, center = center)
        drawCircle(color, radius = radius * 0.055f, center = center)
    }
}
