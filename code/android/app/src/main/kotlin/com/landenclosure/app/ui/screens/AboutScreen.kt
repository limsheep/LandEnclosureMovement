package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.TerritoryMark

@Composable
fun AboutScreen(app: LandApp, onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "关于", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Spacer(Modifier.height(16.dp))
                TerritoryMark(size = 72.dp, color = tokens.run, line = tokens.text)
                Spacer(Modifier.height(12.dp))
                Text(text = "圈地运动", style = type.h1, color = tokens.text)
                Text(
                    text = "跑步、骑行、步行，各有一张领地地图。",
                    style = type.bodySmall,
                    color = tokens.textSecondary
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "${app.appState.versionLabel()} · ${app.appState.serverLabel()}",
                    style = type.micro,
                    color = tokens.textTertiary
                )
                Spacer(Modifier.height(20.dp))
            }

            InfoCard(
                title = "玩法",
                lines = listOf(
                    "每次运动就是一次圈地：轨迹首尾相接并围出足够面积，就能把这块地从别人手里收走。",
                    "跑步、骑行、步行三张地图完全隔离，互不侵占。",
                    "结算由服务器裁决；断网时结果会先保存在本机，联网后自动重试。"
                )
            )
            Spacer(Modifier.height(12.dp))
            InfoCard(
                title = "数据与地图",
                lines = listOf(
                    "底图瓦片：© OpenStreetMap contributors，遵循 ODbL。",
                    "轨迹使用 WGS84 坐标；地图显示经 Web Mercator 投影。",
                    "结算服务由本项目自建，不接入广告或行为分析 SDK。"
                )
            )
            Spacer(Modifier.height(12.dp))
            InfoCard(
                title = "开放源代码",
                lines = listOf(
                    "Kotlin · Jetpack Compose · Material 3",
                    "OkHttp · kotlinx.serialization · AndroidX DataStore",
                    "本应用为圈地运动 HarmonyOS 客户端的 Android 移植版本。"
                )
            )
            Spacer(Modifier.height(28.dp))
        }
    }
}

@Composable
private fun InfoCard(title: String, lines: List<String>) {
    val tokens = tokens()
    val type = type()
    GlassCard {
        Text(text = title, style = type.h3.copy(fontWeight = FontWeight.SemiBold), color = tokens.text)
        Spacer(Modifier.height(8.dp))
        lines.forEachIndexed { index, line ->
            Text(text = line, style = type.bodySmall, color = tokens.textSecondary)
            if (index != lines.lastIndex) Spacer(Modifier.height(6.dp))
        }
    }
}
