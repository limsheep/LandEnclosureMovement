package com.landenclosure.app.ui.screens

import androidx.compose.foundation.background
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.app.Activity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DirectionsRun
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.ApiException
import com.landenclosure.app.data.HuaweiSignIn
import com.landenclosure.app.data.HuaweiSignInException
import com.landenclosure.app.data.HuaweiWebAuth
import com.landenclosure.app.ui.TerritoryMark
import com.landenclosure.app.ui.components.BannerTone
import com.landenclosure.app.ui.components.GlassCard
import com.landenclosure.app.ui.components.InlineBanner
import com.landenclosure.app.ui.components.PrimaryButton
import com.landenclosure.app.ui.components.SecondaryButton
import com.landenclosure.app.ui.theme.LocalTokens
import com.landenclosure.app.ui.theme.LocalType
import kotlinx.coroutines.launch

@Composable
fun OnboardingScreen(onDone: () -> Unit) {
    val tokens = LocalTokens.current
    val type = LocalType.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp)
            .imePadding(),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(Modifier.height(56.dp))
        TerritoryMark(size = 112.dp, color = tokens.ride, line = tokens.text.copy(alpha = 0.25f))
        Spacer(Modifier.height(28.dp))
        Text(text = "圈地运动", style = type.display, color = tokens.text)
        Spacer(Modifier.height(10.dp))
        Text(
            text = "跑步、骑行、步行，各有一张领地地图。\n跑过的路会围成一块地，地是你的。",
            style = type.body,
            color = tokens.textSecondary,
            textAlign = TextAlign.Center
        )
        Spacer(Modifier.height(36.dp))
        FeatureRow(
            icon = Icons.Rounded.Layers,
            title = "三层领地，互不相通",
            body = "跑步、骑行、步行各算各的面积与排名，不跨层合并。"
        )
        Spacer(Modifier.height(12.dp))
        FeatureRow(
            icon = Icons.Rounded.DirectionsRun,
            title = "收口才落印",
            body = "轨迹回到起点附近并围出面积，才算一次完整的圈地。"
        )
        Spacer(Modifier.height(12.dp))
        FeatureRow(
            icon = Icons.Rounded.EmojiEvents,
            title = "地盘会被抢，也会被抢回来",
            body = "新轨迹覆盖别人的领地，面积按规则转移；账本与通知全程可查。"
        )
        Spacer(Modifier.height(30.dp))
        PrimaryButton(text = "开始圈地", onClick = onDone, height = 54.dp)
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                Icons.Rounded.Lock,
                contentDescription = null,
                tint = tokens.textTertiary,
                modifier = Modifier.size(13.dp)
            )
            Spacer(Modifier.width(5.dp))
            Text(
                text = "位置数据仅用于生成领地，可随时在设置中删除账号与数据。",
                style = type.micro,
                color = tokens.textTertiary,
                textAlign = TextAlign.Center
            )
        }
        Spacer(Modifier.height(28.dp))
    }
}

@Composable
private fun FeatureRow(icon: ImageVector, title: String, body: String) {
    val tokens = LocalTokens.current
    val type = LocalType.current
    GlassCard(modifier = Modifier.fillMaxWidth(), radius = 18.dp) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .background(tokens.surfaceSunken, CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(icon, contentDescription = null, tint = tokens.ride, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column {
                Text(text = title, style = type.body.copy(fontWeight = FontWeight.SemiBold), color = tokens.text)
                Spacer(Modifier.height(3.dp))
                Text(text = body, style = type.caption, color = tokens.textSecondary)
            }
        }
    }
}

@Composable
fun LoginScreen(app: LandApp) {
    val tokens = LocalTokens.current
    val type = LocalType.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val activity = context as? Activity
    var showDevDialog by remember { mutableStateOf(false) }
    var showServerDialog by remember { mutableStateOf(false) }
    var nickname by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var huaweiBusy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var webUrl by remember { mutableStateOf<String?>(null) }

    val startWebAuth: () -> Unit = {
        huaweiBusy = true
        error = null
        webUrl = HuaweiWebAuth.authorizeUrl("land-${System.currentTimeMillis()}")
    }

    val submitWebCode: (String) -> Unit = { code ->
        webUrl = null
        scope.launch {
            huaweiBusy = true
            error = null
            try {
                app.appState.loginWithHuawei(
                    idToken = "",
                    authorizationCode = code,
                    codeVerifier = HuaweiWebAuth.consumeVerifier(),
                    nickname = null,
                    avatarUrl = null
                )
            } catch (e: ApiException) {
                error = when (e.code) {
                    "AUTH_FAILED" -> "华为账号授权码校验没有通过：请确认服务端的 Client ID / Client Secret 与 AGC 一致。"
                    "AUTH_UNAVAILABLE" -> "华为账号校验服务暂时不可用，请稍后重试。"
                    else -> e.message ?: "华为账号登录失败"
                }
            } catch (e: Exception) {
                error = e.message ?: "华为账号登录失败"
            } finally {
                huaweiBusy = false
            }
        }
    }

    val huaweiLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) {
            // 本机 HMS Core 弹「需要更新」并取消时，直接改走浏览器授权。
            huaweiBusy = false
            startWebAuth()
            return@rememberLauncherForActivityResult
        }
        scope.launch {
            try {
                val credential = HuaweiSignIn.parseResult(data)
                app.appState.loginWithHuawei(
                    idToken = credential.idToken,
                    authorizationCode = credential.authorizationCode,
                    nickname = credential.nickname,
                    avatarUrl = credential.avatarUrl
                )
            } catch (e: HuaweiSignInException) {
                error = e.message
            } catch (e: ApiException) {
                error = when (e.code) {
                    "AUTH_FAILED" -> "华为账号校验没有通过：请确认 AGC 里的包名/签名 SHA-256 与服务端 Client ID 一致。"
                    "AUTH_UNAVAILABLE" -> "华为账号校验服务暂时不可用，请稍后重试。"
                    else -> e.message ?: "华为账号登录失败"
                }
            } catch (e: Exception) {
                error = e.message ?: "华为账号登录失败"
            } finally {
                huaweiBusy = false
            }
        }
    }

    val launchHuawei: () -> Unit = {
        error = null
        val webOnly = !HuaweiSignIn.available(context)
        if (webOnly || activity == null) {
            // 没有 HMS Core：走浏览器 OAuth 授权码模式，回调由 MainActivity 接住。
            startWebAuth()
        } else {
            huaweiBusy = true
            runCatching { huaweiLauncher.launch(HuaweiSignIn.signInIntent(activity)) }
                .onFailure {
                    huaweiBusy = false
                    startWebAuth()
                }
        }
    }

    // 服务端回调页深链回来时带的自有 token（网页 OAuth）。
    val webToken by HuaweiWebAuth.token.collectAsState()
    LaunchedEffect(webToken) {
        val value = webToken
        if (value.isNullOrBlank()) {
            return@LaunchedEffect
        }
        HuaweiWebAuth.consume()
        huaweiBusy = true
        error = null
        try {
            app.appState.adoptToken(value)
        } catch (e: ApiException) {
            error = e.message ?: "登录态写入失败"
        } catch (e: Exception) {
            error = e.message ?: "登录态写入失败"
        } finally {
            huaweiBusy = false
        }
    }

    val webCode by HuaweiWebAuth.code.collectAsState()
    LaunchedEffect(webCode) {
        val value = webCode
        if (value.isNullOrBlank()) {
            return@LaunchedEffect
        }
        HuaweiWebAuth.consume()
        val verifier = HuaweiWebAuth.consumeVerifier()
        huaweiBusy = true
        error = null
        try {
            app.appState.loginWithHuawei(
                idToken = "",
                authorizationCode = value,
                codeVerifier = verifier,
                nickname = null,
                avatarUrl = null
            )
        } catch (e: ApiException) {
            error = when (e.code) {
                "AUTH_FAILED" -> "华为账号授权码校验没有通过：请确认服务端的 Client ID / Client Secret 与 AGC 一致。"
                "AUTH_UNAVAILABLE" -> "华为账号校验服务暂时不可用，请稍后重试。"
                else -> e.message ?: "华为账号登录失败"
            }
        } catch (e: Exception) {
            error = e.message ?: "华为账号登录失败"
        } finally {
            huaweiBusy = false
        }
    }

    val onLogin: (String?) -> Unit = { name ->
        scope.launch {
            busy = true
            error = null
            try {
                app.appState.loginWith(name?.takeIf { it.isNotBlank() })
            } catch (e: ApiException) {
                error = if (e.code == "NOT_FOUND" || e.code == "AUTH_UNAVAILABLE") {
                    "线上服务未开启开发登录。本地联调请用 ALLOW_DEV_AUTH=1 启动 code/server，并把服务器地址改成本机局域网 IP。"
                } else {
                    e.message ?: "登录失败"
                }
            } catch (e: Exception) {
                error = e.message ?: "登录失败"
            } finally {
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp)
            .imePadding()
    ) {
        Spacer(Modifier.height(44.dp))
        TerritoryMark(size = 76.dp, color = tokens.ride, line = tokens.text.copy(alpha = 0.25f))
        Spacer(Modifier.height(20.dp))
        Text(text = "圈地运动", style = type.display, color = tokens.text)
        Spacer(Modifier.height(8.dp))
        Text(
            text = "跑步、骑行、步行，各有一张领地地图。",
            style = type.bodySmall,
            color = tokens.textSecondary
        )
        Spacer(Modifier.height(48.dp))
        GlassCard(modifier = Modifier.fillMaxWidth(), radius = 22.dp) {
            Column {
                Text(
                    text = "登录后开始圈地",
                    style = type.h3,
                    color = tokens.text
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "一次登录，跑步 / 骑行 / 步行三层领地都会保留。",
                    style = type.caption,
                    color = tokens.textSecondary
                )
                Spacer(Modifier.height(20.dp))
                PrimaryButton(
                    text = when {
                        huaweiBusy -> "正在拉起华为账号…"
                        !HuaweiSignIn.available(context) -> "华为账号登录（网页版）"
                        else -> "华为账号登录"
                    },
                    onClick = launchHuawei,
                    enabled = !busy && !huaweiBusy,
                    loading = huaweiBusy
                )
                Spacer(Modifier.height(10.dp))
                SecondaryButton(
                    text = "用浏览器登录华为账号",
                    onClick = startWebAuth,
                    enabled = !busy && !huaweiBusy,
                    height = 48.dp
                )
                Spacer(Modifier.height(10.dp))
                SecondaryButton(
                    text = if (busy) "登录中…" else "本地体验登录（仅联调）",
                    onClick = { showDevDialog = true },
                    enabled = !busy && !huaweiBusy,
                    height = 48.dp
                )
                Spacer(Modifier.height(10.dp))
                SecondaryButton(
                    text = "服务器：${app.appState.serverLabel()}",
                    onClick = { showServerDialog = true },
                    height = 44.dp
                )
                if (error != null) {
                    Spacer(Modifier.height(12.dp))
                    InlineBanner(text = error ?: "", tone = BannerTone.Danger)
                }
                Spacer(Modifier.height(16.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Rounded.Public,
                        contentDescription = null,
                        tint = tokens.textTertiary,
                        modifier = Modifier.size(13.dp)
                    )
                    Spacer(Modifier.width(5.dp))
                    Text(
                        text = when {
                            !HuaweiSignIn.available(context) ->
                                "这台设备没有 HMS Core，将用浏览器完成华为账号登录。"
                            !HuaweiSignIn.agconnectReady() ->
                                "华为登录未配置 AGC：把 agconnect-services.json 放进 app/，或用 -PhuaweiAppId 构建。"
                            else ->
                                "华为账号登录会同步昵称与头像；本地体验登录仅用于本机联调。"
                        },
                        style = type.micro,
                        color = tokens.textTertiary
                    )
                }
            }
        }
        Spacer(Modifier.height(24.dp))
        Text(
            text = "版本 ${app.appState.versionLabel()}",
            style = type.micro,
            color = tokens.textTertiary,
            modifier = Modifier.fillMaxWidth(),
            textAlign = TextAlign.Center
        )
        Spacer(Modifier.height(24.dp))
    }

    if (showDevDialog) {
        var input by remember { mutableStateOf(nickname) }
        AlertDialog(
            onDismissRequest = { showDevDialog = false },
            containerColor = tokens.surface,
            title = { Text("本地体验登录", style = type.h3) },
            text = {
                Column {
                    Text(
                        text = "输入一个昵称即可创建本机账号；留空则自动分配。",
                        style = type.caption,
                        color = tokens.textSecondary
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = input,
                        onValueChange = { input = it.take(20) },
                        singleLine = true,
                        placeholder = { Text("昵称（可留空）", style = type.bodySmall) },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = tokens.text,
                            unfocusedTextColor = tokens.text,
                            focusedBorderColor = tokens.ride,
                            unfocusedBorderColor = tokens.line,
                            cursorColor = tokens.ride
                        )
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    nickname = input
                    showDevDialog = false
                    onLogin(input)
                }) {
                    Text("进入", color = tokens.ride, style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold))
                }
            },
            dismissButton = {
                TextButton(onClick = { showDevDialog = false }) {
                    Text("取消", color = tokens.textSecondary, style = type.bodySmall)
                }
            }
        )
    }

    if (showServerDialog) {
        var url by remember { mutableStateOf(app.appState.settings.baseUrl) }
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            containerColor = tokens.surface,
            title = { Text("服务器地址", style = type.h3) },
            text = {
                Column {
                    Text(
                        text = "真机联调时填写开发机的局域网地址，例如 http://192.168.1.8:8787/v1",
                        style = type.caption,
                        color = tokens.textSecondary
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it.trim() },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = tokens.text,
                            unfocusedTextColor = tokens.text,
                            focusedBorderColor = tokens.ride,
                            unfocusedBorderColor = tokens.line,
                            cursorColor = tokens.ride
                        )
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    scope.launch {
                        app.appState.settings.setBaseUrl(url)
                        showServerDialog = false
                        error = null
                    }
                }) {
                    Text("保存", color = tokens.ride, style = type.bodySmall.copy(fontWeight = FontWeight.SemiBold))
                }
            },
            dismissButton = {
                TextButton(onClick = { showServerDialog = false }) {
                    Text("取消", color = tokens.textSecondary, style = type.bodySmall)
                }
            }
        )
    }

    val pendingWebUrl = webUrl
    if (pendingWebUrl != null) {
        HuaweiWebLoginDialog(
            url = pendingWebUrl,
            callbackPrefix = HuaweiWebAuth.redirectUri(),
            onCode = submitWebCode,
            onCancel = {
                webUrl = null
                huaweiBusy = false
            }
        )
    }
}
