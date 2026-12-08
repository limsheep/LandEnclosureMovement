package com.landenclosure.app.ui.screens

import android.annotation.SuppressLint
import android.net.Uri
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.landenclosure.app.data.SettingsStore

/**
 * 3.0 会员 H5 容器。
 *
 * 与鸿蒙共用 code/h5/member；Android 没有 H5Pro，H5 通过 URL 拿到 token + api，
 * 直接用 Bearer 调同一套 /v1/member 接口。token 只存在于当前 WebView URL。
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun MemberWebScreen(appSettings: SettingsStore, onBack: () -> Unit) {
    var webView by remember { mutableStateOf<WebView?>(null) }

    BackHandler {
        val view = webView
        if (view != null && view.canGoBack()) {
            view.goBack()
        } else {
            onBack()
        }
    }

    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { context ->
            WebView(context).apply {
                this.settings.javaScriptEnabled = true
                this.settings.domStorageEnabled = true
                this.settings.allowFileAccess = true
                webViewClient = object : WebViewClient() {
                    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                        Log.e("MemberWeb", "resource error ${request.url}: ${error.description}")
                    }
                }
                webChromeClient = object : WebChromeClient() {
                    override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                        Log.d("MemberWeb", "${message.messageLevel()} ${message.message()} @${message.lineNumber()}")
                        return true
                    }
                }
                loadUrl(memberUrl(appSettings))
                webView = this
            }
        }
    )
}

private fun memberUrl(appSettings: SettingsStore): String {
    val token = Uri.encode(appSettings.token)
    val api = Uri.encode(appSettings.baseUrl)
    return "file:///android_asset/index.html?state=active&token=$token&api=$api"
}
