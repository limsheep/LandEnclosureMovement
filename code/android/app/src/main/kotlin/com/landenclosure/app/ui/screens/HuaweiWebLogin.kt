package com.landenclosure.app.ui.screens

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.landenclosure.app.ui.theme.LocalTokens

/**
 * 应用内 WebView 完成的华为账号网页授权。
 *
 * 相比把用户丢给系统浏览器，这里能：
 * - 稳定拿到回调地址里的 code（[callbackPrefix] 前缀匹配，命中即关闭）；
 * - 在页面上直接显示当前 URL，方便排查 1101 之类的参数错误。
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun HuaweiWebLoginDialog(
    url: String,
    callbackPrefix: String,
    onCode: (String) -> Unit,
    onCancel: () -> Unit
) {
    val tokens = LocalTokens.current
    var loading by remember { mutableStateOf(true) }
    var currentUrl by remember { mutableStateOf(url) }
    var failure by remember { mutableStateOf<String?>(null) }

    Dialog(
        onDismissRequest = onCancel,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Column(modifier = Modifier.fillMaxSize().background(tokens.canvas)) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "华为账号登录",
                    color = tokens.text,
                    maxLines = 1
                )
                TextButton(onClick = onCancel) {
                    Text("取消", color = tokens.textSecondary)
                }
            }
            Text(
                text = currentUrl,
                color = tokens.textTertiary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(horizontal = 16.dp)
            )
            Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { context ->
                        WebView(context).apply {
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.userAgentString = settings.userAgentString + " LandEnclosureAndroid/${com.landenclosure.app.BuildConfig.VERSION_NAME}"
                            webViewClient = object : WebViewClient() {
                                override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                                    loading = true
                                    if (url != null) {
                                        currentUrl = url
                                    }
                                    if (url != null && url.startsWith(callbackPrefix)) {
                                        val code = android.net.Uri.parse(url).getQueryParameter("code")
                                        val errorText = android.net.Uri.parse(url).getQueryParameter("error_description")
                                        if (!code.isNullOrBlank()) {
                                            onCode(code)
                                        } else {
                                            failure = errorText ?: "华为账号没有返回授权码"
                                        }
                                    }
                                }

                                override fun onPageFinished(view: WebView?, url: String?) {
                                    loading = false
                                    if (url != null) {
                                        currentUrl = url
                                    }
                                }

                                override fun shouldOverrideUrlLoading(
                                    view: WebView?,
                                    request: WebResourceRequest?
                                ): Boolean {
                                    val target = request?.url?.toString() ?: return false
                                    currentUrl = target
                                    if (target.startsWith(callbackPrefix)) {
                                        val code = request.url.getQueryParameter("code")
                                        if (!code.isNullOrBlank()) {
                                            onCode(code)
                                        } else {
                                            failure = request.url.getQueryParameter("error_description")
                                                ?: "华为账号没有返回授权码"
                                        }
                                        return true
                                    }
                                    return false
                                }
                            }
                            loadUrl(url)
                        }
                    }
                )
                if (loading) {
                    CircularProgressIndicator(
                        color = tokens.accent,
                        modifier = Modifier.align(Alignment.Center)
                    )
                }
            }
            failure?.let { message ->
                Text(
                    text = message,
                    color = tokens.danger,
                    modifier = Modifier.padding(16.dp)
                )
            }
            Box(modifier = Modifier.height(24.dp))
        }
    }
}
