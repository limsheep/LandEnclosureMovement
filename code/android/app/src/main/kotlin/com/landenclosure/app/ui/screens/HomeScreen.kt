package com.landenclosure.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import kotlinx.coroutines.delay
import com.landenclosure.app.ui.theme.LocalReducedMotion
import com.landenclosure.app.ui.theme.Radius

@Composable
fun HomeScreen(
    app: LandApp,
    onStartWorkout: () -> Unit,
    onResumeWorkout: () -> Unit,
    onOpenRecords: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenLeaderboard: () -> Unit,
    onOpenMember: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenPassport: () -> Unit,
    onOpenSeason: () -> Unit,
    onOpenFeedback: () -> Unit,
    onOpenRecord: (String) -> Unit,
    onOpenChronicle: (String) -> Unit = {},
    onOpenBattle: (String) -> Unit = {}
) {
    val tokens = tokens()
    val type = type()
    val tab by app.appState.homeTab.collectAsState()
    val notice by app.appState.notice.collectAsState()

    LaunchedEffect(notice) {
        if (notice != null) {
            delay(2600)
            app.appState.consumeNotice()
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        when (tab) {
            0 -> MapScreen(
                app = app,
                onStartWorkout = onStartWorkout,
                onResumeWorkout = onResumeWorkout,
                onOpenNotifications = onOpenNotifications,
                onOpenLeaderboard = onOpenLeaderboard,
                onOpenSettings = onOpenSettings,
                onOpenChronicle = onOpenChronicle,
                onOpenBattle = onOpenBattle
            )
            1 -> RecordsScreen(
                app = app,
                onBack = null,
                onOpenRecord = onOpenRecord,
                contentBottomPadding = 96.dp
            )
            else -> MineScreen(
                app = app,
                onBack = null,
                onOpenRecords = onOpenRecords,
                onOpenNotifications = onOpenNotifications,
                onOpenLeaderboard = onOpenLeaderboard,
                onOpenMember = onOpenMember,
                onOpenSettings = onOpenSettings,
                onOpenPassport = onOpenPassport,
                onOpenSeason = onOpenSeason,
                onOpenFeedback = onOpenFeedback
            )
        }

        val reduceMotion = LocalReducedMotion.current
        AnimatedVisibility(
            visible = notice != null,
            enter = fadeIn(animationSpec = if (reduceMotion) snap() else tween(180)),
            exit = fadeOut(animationSpec = if (reduceMotion) snap() else tween(120)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(horizontal = 20.dp, vertical = 10.dp)
        ) {
            Box(
                modifier = Modifier
                    .clip(androidx.compose.foundation.shape.RoundedCornerShape(Radius.LG))
                    .background(tokens.text.copy(alpha = 0.92f))
                    .padding(horizontal = 16.dp, vertical = 11.dp)
            ) {
                Text(text = notice.orEmpty(), style = type.caption, color = tokens.canvas)
            }
        }

        HomeBottomBar(
            selected = tab,
            onSelect = { app.appState.homeTab.value = it },
            modifier = Modifier.align(Alignment.BottomCenter)
        )
    }
}

@Composable
private fun HomeBottomBar(selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val tokens = tokens()
    val type = type()
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = tokens.glassRegular,
        shadowElevation = 0.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .height(64.dp)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            BottomItem(Icons.Rounded.Map, "地图", selected == 0, Modifier.weight(1f)) { onSelect(0) }
            BottomItem(Icons.Rounded.History, "记录", selected == 1, Modifier.weight(1f)) { onSelect(1) }
            BottomItem(Icons.Rounded.Person, "我的", selected == 2, Modifier.weight(1f)) { onSelect(2) }
        }
    }
}

@Composable
private fun BottomItem(
    icon: ImageVector,
    label: String,
    active: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    Column(
        modifier = modifier
            .height(64.dp)
            .clickable(onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(
            icon,
            contentDescription = label,
            tint = if (active) tokens.text else tokens.textSecondary,
            modifier = Modifier.size(22.dp)
        )
        Spacer(Modifier.height(3.dp))
        Text(
            text = label,
            style = type.caption,
            color = if (active) tokens.text else tokens.textSecondary
        )
    }
}
