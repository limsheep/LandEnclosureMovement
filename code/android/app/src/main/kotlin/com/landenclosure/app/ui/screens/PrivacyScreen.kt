package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.landenclosure.app.ui.components.BackHeader
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type

@Composable
fun PrivacyScreen(onBack: () -> Unit) {
    val tokens = tokens()
    val type = type()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(tokens.canvas)
            .navigationBarsPadding()
    ) {
        BackHeader(title = "隐私政策", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            Text(
                text = "圈地运动需要位置权限来记录轨迹、结算领地。我们只采集完成这些功能所必需的数据。",
                style = type.body,
                color = tokens.text
            )
            Spacer(Modifier.height(16.dp))

            Section(
                title = "我们收集什么",
                paragraphs = listOf(
                    "位置轨迹：开始运动后按秒采集经纬度、精度、速度与时间，用于绘制轨迹、计算距离与围合面积。",
                    "运动记录：运动类型、开始与结束时间、距离、时长、结算结果。",
                    "账号信息：昵称、领地码、头像（可选）。使用本地体验登录时不需要手机号或邮箱。",
                    "反馈内容：你主动提交的文字与反馈分类。"
                )
            )

            Section(
                title = "位置数据如何使用",
                paragraphs = listOf(
                    "轨迹点会分批上传到服务器，用于领地围合与归属裁决。结算完成后，服务器保留领地几何与汇总数据。",
                    "精度过低的点会被丢弃；应用退到后台时通过前台服务继续记录，通知栏会持续显示记录状态。",
                    "你可以随时在运动页面放弃本次记录，未上传的点会从本机删除。"
                )
            )

            Section(
                title = "地图与第三方",
                paragraphs = listOf(
                    "底图瓦片来自 OpenStreetMap 社区，加载时会向 tile.openstreetmap.org 请求瓦片图片；瓦片只包含你当前查看的地图范围。",
                    "网络请求通过 HTTPS 发送；结算服务由项目自建，不接入广告或行为分析 SDK。"
                )
            )

            Section(
                title = "你的选择",
                paragraphs = listOf(
                    "可在系统设置中随时关闭定位权限，关闭后将无法开始新的运动记录。",
                    "可在「设置 → 注销账号」永久删除账号、领地与运动记录。删除后不可恢复。"
                )
            )

            Spacer(Modifier.height(28.dp))
        }
    }
}

@Composable
private fun Section(title: String, paragraphs: List<String>) {
    val tokens = tokens()
    val type = type()
    GlassCard {
        Text(text = title, style = type.h3.copy(fontWeight = FontWeight.SemiBold), color = tokens.text)
        Spacer(Modifier.height(8.dp))
        paragraphs.forEachIndexed { index, paragraph ->
            Text(text = paragraph, style = type.bodySmall, color = tokens.textSecondary)
            if (index != paragraphs.lastIndex) Spacer(Modifier.height(8.dp))
        }
    }
    Spacer(Modifier.height(12.dp))
}
