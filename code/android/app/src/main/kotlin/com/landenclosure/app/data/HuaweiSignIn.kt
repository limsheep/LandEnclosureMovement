package com.landenclosure.app.data

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.huawei.agconnect.AGConnectInstance
import com.huawei.agconnect.AGConnectOptionsBuilder
import com.huawei.hmf.tasks.Task
import com.huawei.hms.api.ConnectionResult
import com.huawei.hms.api.HuaweiApiAvailability
import com.huawei.hms.common.ApiException
import com.huawei.hms.support.hwid.HuaweiIdAuthManager
import com.huawei.hms.support.hwid.request.HuaweiIdAuthParams
import com.huawei.hms.support.hwid.request.HuaweiIdAuthParamsHelper
import com.huawei.hms.support.hwid.result.AuthHuaweiId
import com.landenclosure.app.BuildConfig
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Account Kit 登录结果：交给服务端 /auth/huawei 校验。 */
data class HuaweiCredential(
    val idToken: String,
    val authorizationCode: String,
    val nickname: String?,
    val avatarUrl: String?
)

class HuaweiSignInException(message: String, val statusCode: Int = 0) : Exception(message)

/**
 * 华为账号登录（HMS Core · Account Kit）。
 *
 * 6.x 的 Account Kit 没有同步 signIn()：流程是
 *   service.getSignInIntent() → ActivityResult → HuaweiIdAuthManager.parseAuthResultFromIntent(data)。
 *
 * 运行前提（缺一不可）：
 *  1. 设备装有 HMS Core（华为/部分荣耀机型自带，模拟器一般没有）；
 *  2. AGC 里为 Android 应用注册了包名 `com.landenclosure.app` 与签名 SHA-256；
 *  3. app 里能读到 AGConnect 配置：优先 `app/agconnect-services.json`，
 *     否则用 -PhuaweiAppId / -PhuaweiApiKey 构建参数手动初始化。
 *
 * 任何一步缺失都只会让按钮给出可读的错误提示，不会崩溃，也不影响本地体验登录。
 */
object HuaweiSignIn {

    /** App 启动时调用：有 agconnect-services.json 就自动生效；否则按构建参数手动初始化。 */
    fun init(context: Context) {
        if (agconnectReady()) {
            return
        }
        if (BuildConfig.HUAWEI_CLIENT_ID.isBlank() && BuildConfig.HUAWEI_APP_ID.isBlank()) {
            return
        }
        runCatching {
            val builder = AGConnectOptionsBuilder()
                .setClientId(BuildConfig.HUAWEI_CLIENT_ID)
            if (BuildConfig.HUAWEI_APP_ID.isNotBlank()) {
                builder.setAppId(BuildConfig.HUAWEI_APP_ID)
            }
            if (BuildConfig.HUAWEI_API_KEY.isNotBlank()) {
                builder.setApiKey(BuildConfig.HUAWEI_API_KEY)
            }
            AGConnectInstance.initialize(context.applicationContext, builder)
        }
    }

    fun agconnectReady(): Boolean = try {
        AGConnectInstance.getInstance()
        true
    } catch (_: Throwable) {
        false
    }

    fun available(context: Context): Boolean = try {
        // 只装了华为账号（com.huawei.hwid）但没有 HMS Core（com.huawei.hms）时，
        // isHuaweiMobileServicesAvailable 仍会返回 SUCCESS，点下去却只会弹
        // "HMS Core / 需要更新" 的 UpdateStubActivity，所以这里必须两个都查。
        val hasHmsCore = try {
            context.packageManager.getPackageInfo("com.huawei.hms", 0)
            true
        } catch (_: Throwable) {
            false
        }
        hasHmsCore && HuaweiApiAvailability.getInstance()
            .isHuaweiMobileServicesAvailable(context) == ConnectionResult.SUCCESS
    } catch (_: Throwable) {
        false
    }

    /** 当前环境是否具备拉起华为账号授权页的条件；不具备时返回可读原因。 */
    fun unavailableReason(activity: Activity): String? {
        if (!available(activity)) {
            return "当前设备没有可用的 HMS Core，无法使用华为账号登录。请用华为手机，或先用本地体验登录。"
        }
        if (!agconnectReady()) {
            return "华为账号登录还没有配置 AppGallery Connect：请在 AGC 里为包名 com.landenclosure.app 创建应用，" +
                "把 agconnect-services.json 放进 app/ 目录（或用 -PhuaweiAppId / -PhuaweiApiKey 构建）。"
        }
        return null
    }

    /** 拉起华为账号授权页；调用方用 ActivityResultLauncher 接收结果。 */
    fun signInIntent(activity: Activity): Intent {
        unavailableReason(activity)?.let { throw HuaweiSignInException(it) }
        val params: HuaweiIdAuthParams = HuaweiIdAuthParamsHelper(HuaweiIdAuthParams.DEFAULT_AUTH_REQUEST_PARAM)
            .setIdToken()
            .setAuthorizationCode()
            .setProfile()
            .createParams()
        return HuaweiIdAuthManager.getService(activity, params).signInIntent
    }

    /** 解析授权页返回的 Intent；没有 idToken 视为失败。 */
    suspend fun parseResult(intent: Intent): HuaweiCredential {
        val account: AuthHuaweiId = try {
            HuaweiIdAuthManager.parseAuthResultFromIntent(intent).awaitHuawei()
        } catch (e: ApiException) {
            throw HuaweiSignInException(statusMessage(e.statusCode), e.statusCode)
        } catch (e: Exception) {
            throw HuaweiSignInException(e.message ?: "华为账号登录失败，请重试。")
        }
        val idToken = account.idToken
        if (idToken.isNullOrBlank()) {
            throw HuaweiSignInException("华为账号没有返回 ID Token，请重试。")
        }
        return HuaweiCredential(
            idToken = idToken,
            authorizationCode = account.authorizationCode ?: "",
            nickname = account.displayName?.takeIf { it.isNotBlank() },
            avatarUrl = account.avatarUri?.toString()?.takeIf { it.isNotBlank() }
        )
    }

    private suspend fun <T> Task<T>.awaitHuawei(): T {
        val deferred = CompletableDeferred<T>()
        addOnSuccessListener { value -> deferred.complete(value) }
        addOnFailureListener { error -> deferred.completeExceptionally(error) }
        return deferred.await()
    }

    fun statusMessage(code: Int): String = when (code) {
        0 -> "华为账号登录失败，请重试。"
        907135000 -> "华为账号参数校验失败：请确认 AGC 里的包名、签名 SHA-256 与 Client ID 是否一致。"
        907135001 -> "当前应用没有开通华为账号服务，或签名指纹未在 AGC 注册。"
        907135003 -> "HMS Core 版本过低或不可用，请更新「华为移动服务」。"
        907135702 -> "华为账号服务连接超时，请检查网络后重试。"
        2012 -> "已取消华为账号登录。"
        else -> "华为账号登录失败（错误码 $code）。"
    }
}

/**
 * 设备没有 HMS Core 时的兜底：浏览器 OAuth 2.0 授权码模式。
 *
 * 回调地址用华为约定的自定义 scheme `com.huawei.apps.<client_id>:/oauth2redirect`，
 * 由 AndroidManifest 里 MainActivity 的 intent-filter 接住，再把 code 交给服务端换取登录态。
 */
object HuaweiWebAuth {

    /**
     * 回调地址：华为账号只认 AGC 里登记过的值。我们登记的是 Android 应用的
     * 自定义 scheme（scheme 里的数字是 AGC 的 oauth_client.client_id，也就是
     * app_id）。之前用 `https://<服务器>/v1/auth/huawei/callback` 会被华为拒成
     * {"error":1101,"error_description":"redirect_uri not registered"}。
     */
    fun redirectUri(): String =
        "com.huawei.apps." + BuildConfig.HUAWEI_OAUTH_CLIENT_ID + ":/oauth2redirect"

    /** 本轮 authorize 用的 PKCE verifier，换 token 时要原样回传给服务端。 */
    private var pendingVerifier: String? = null

    private fun newVerifier(): String {
        val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
        val random = java.security.SecureRandom()
        val builder = StringBuilder(64)
        repeat(64) { builder.append(alphabet[random.nextInt(alphabet.length)]) }
        return builder.toString()
    }

    private fun challengeOf(verifier: String): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(verifier.toByteArray(Charsets.US_ASCII))
        return android.util.Base64.encodeToString(
            digest,
            android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP or android.util.Base64.NO_PADDING
        )
    }

    /** 生成新的 verifier 并返回对应的授权地址（应用内 WebView 用）。 */
    fun authorizeUrl(state: String): String {
        // 同一个 verifier 必须与授权地址里的 challenge 一一对应：重入时复用，
        // 否则后一次生成会把前一次的 verifier 覆盖掉，换 token 会被判
        // "invalid code_verifier"。
        val verifier = pendingVerifier ?: newVerifier().also { pendingVerifier = it }
        return authorizeUrl(state, verifier)
    }

    fun authorizeUrl(state: String, verifier: String): String {
        // 注意：authorize 端点只接受 AGC 的应用 ID（如 120144523）。
        // agconnect-services.json 的 client_id（如 2099270898040218048）只用于 HMS 原生登录，
        // 拿来拼 authorize 会返回 {"error":1101,"sub_error":20003}。
        val clientId = BuildConfig.HUAWEI_OAUTH_CLIENT_ID
        return "https://oauth-login.cloud.huawei.com/oauth2/v3/authorize" +
            "?response_type=code" +
            "&client_id=" + Uri.encode(clientId) +
            "&redirect_uri=" + Uri.encode(redirectUri()) +
            "&scope=" + Uri.encode("openid profile") +
            "&state=" + Uri.encode(state) +
            // 移动端 OAuth 客户端是公共客户端，华为要求 PKCE：没有 code_verifier
            // 时换 token 会返回 {"error":1101,"error_description":"invalid code_verifier"}。
            "&code_challenge=" + Uri.encode(challengeOf(verifier)) +
            "&code_challenge_method=S256"
    }

    fun launch(context: Context, state: String) {
        val verifier = newVerifier()
        pendingVerifier = verifier
        val url = authorizeUrl(state, verifier)
        android.util.Log.i("LandEnclosure", "web auth url=$url")
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }

    /** 取走本轮 authorize 的 code_verifier（一次性）。 */
    fun consumeVerifier(): String? {
        val value = pendingVerifier
        pendingVerifier = null
        return value
    }

    private val _code = MutableStateFlow<String?>(null)
    val code: StateFlow<String?> = _code

    /** 服务端回调页深链回 App 时带的自有 token。 */
    private val _token = MutableStateFlow<String?>(null)
    val token: StateFlow<String?> = _token

    /** 由 MainActivity 在 onCreate / onNewIntent 里调用。 */
    fun deliver(data: Uri?) {
        val serialized = data?.getQueryParameter("token")
        if (!serialized.isNullOrBlank()) {
            _token.value = serialized
            return
        }
        val value = data?.getQueryParameter("code")
        if (!value.isNullOrBlank()) {
            _code.value = value
        }
    }

    fun consume() {
        _code.value = null
        _token.value = null
    }
}
