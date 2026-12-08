# Android 版华为账号登录（Account Kit）接入说明

> 状态：**代码已接入并编译通过**；要真正点通「华为账号登录」，还需要在 AGC 里为 Android 应用做一次性注册（约 15 分钟，见下）。
> 版本：`2.2.1-android.1`（versionCode `2002101`）

## 1. 已经实现的部分

| 层 | 实现 |
| --- | --- |
| 客户端 | `ui/screens/AuthScreens.kt` 登录页主按钮「华为账号登录」；`data/HuaweiSignIn.kt` 封装 Account Kit 6.12（`getSignInIntent` → `ActivityResult` → `parseAuthResultFromIntent`），申请 `idToken + authorizationCode + profile`（昵称、头像） |
| 客户端容错 | 无 HMS Core / 未配置 AGC / 用户取消 / 签名不匹配都会给出中文提示，不崩溃；「本地体验登录」始终保留用于联调 |
| 服务端 | `POST /v1/auth/huawei {code, idToken?, nickname?, avatarUrl?}`：配了 `HUAWEI_CLIENT_SECRET` 用 code 换 id_token；否则走 JWKS 校验 id_token（RS256/PS256、iss、aud、exp/iat、sub），openId=`huawei:<sub>` |
| 服务端配置 | `HUAWEI_CLIENT_ID`（默认 `6917623325908891395`，与 HarmonyOS 端一致）、`HUAWEI_CLIENT_SECRET` 或 `HUAWEI_CLIENT_SECRET_FILE` |
| 构建 | 有 `app/agconnect-services.json` 时自动从中提取 `client_id / app_id / api_key` 注入 BuildConfig；也可用 `-PhuaweiAppId / -PhuaweiApiKey / -PhuaweiClientId` 覆盖 |

登录成功后服务端签发自有 Bearer token（与开发登录一致），`/me`、领地、记录、排行榜都不再区分登录方式。

## 2. 一次性配置（必须做，否则按钮只会提示「未配置 AGC」）

### 2.1 在 AGC 创建 Android 应用

1. 打开 [AppGallery Connect](https://developer.huawei.com/consumer/cn/service/josp/agc/index.html) → 我的项目 → 选择/新建项目。
2. 「添加应用」→ 平台选 **Android** → 包名填 `com.landenclosure.android`（`com.landenclosure.app` 已被鸿蒙应用占用）。
3. 填写 **SHA-256 证书指纹**（当前发布签名）：

```
B2:2A:25:20:5C:F2:E0:24:32:D1:A7:6A:3E:93:4B:29:BC:AE:0D:0C:E7:2E:5F:E1:3F:28:D5:8C:92:CA:4C:A6
```

> 换签名（换 keystore）必须同步更新 AGC 指纹，否则登录会报 `907135000 / 907135001`。

4. 在「项目设置 / 应用信息」下载 **agconnect-services.json**，放到：

```
code/android/app/agconnect-services.json
```

（该文件已在 `.gitignore` 中忽略，不要入库。）

### 2.2 开通华为账号服务

AGC → 你的 Android 应用 → 「构建」→「华为账号（Account Kit）」→ 启用；勾选获取用户信息（昵称、头像）。

### 2.3 服务端配置

在服务器环境变量里加上 AGC 应用的凭据后重启：

```powershell
$env:HUAWEI_CLIENT_ID     = "<AGC 应用 client_id>"
$env:HUAWEI_CLIENT_SECRET = "<AGC 应用 client_secret>"
$env:ADMIN_TOKEN          = "land-admin-2026"   # 反馈后台（可选）
node src/server.js
```

启动日志会打印当前模式：

```
华为账号: 已配置（授权码换取 id_token） 或 仅 ID Token JWKS 校验（未配置 HUAWEI_CLIENT_SECRET）
```

> 只校验 id_token 时**不需要** client_secret，适合先跑通；上架建议配上 secret，由服务端用 code 换 token。

### 2.4 重新构建

```powershell
$env:JAVA_HOME='E:\jdk\temurin17\jdk-17.0.21.1+2'
$env:ANDROID_HOME='E:\android-sdk'
$env:GRADLE_USER_HOME='E:\gradle\home'
E:\gradle\gradle-8.13\bin\gradle.bat -p E:\2026\dsh\LandEnclosureMovement\code\android :app:assembleRelease
```

产物：`code/android/app/build/outputs/apk/release/app-release.apk`（已用 `keystore/land-release.jks` 签名）。

## 3. 真机验证清单

1. 华为/荣耀手机（带 HMS Core）安装 release 包。
2. 登录页点「华为账号登录」→ 出现华为账号授权页 → 同意。
3. 回到 App 应直接进入地图主页；`我的` 显示华为昵称/头像（服务端会写入 `nickname`、`avatarUrl`）。
4. 失败时看提示与 logcat：

| 现象 | 原因 |
| --- | --- |
| 「当前设备没有可用的 HMS Core」 | 模拟器/非华为设备，或 HMS Core 被禁用 |
| 「还没有配置 AppGallery Connect」 | 没放 `agconnect-services.json` 且没传 `-PhuaweiAppId` |
| `907135000` | AGC 包名/签名指纹与安装包不一致 |
| `907135001` | AGC 未启用 Account Kit，或应用未通过审核配置 |
| `907135003` | HMS Core 版本过低 |
| `2012` | 用户取消授权 |

## 4. 版本与签名

- `versionName = 2.2.1-android.1`，`versionCode = 2002101`
- keystore：`code/android/keystore/land-release.jks`（alias `landenclosure`），口令在 `code/android/keystore.properties`（已 gitignore）
- 证书 SHA-256：`b22a25205cf2e02432d1a76a3e934b29bcae0d0ce72e5fe13f28d58c92ca4ca6`
- **务必离线备份 keystore 与口令**：AppGallery 后续版本必须同一签名，丢失后无法覆盖升级。

## 5. 如果仍然报 907135000 / 907135001

优先检查三件事：包名、签名 SHA-256、AGC 应用是否已启用 Account Kit。
若确认无误仍失败，可改用官方 Gradle 插件读取 `agconnect-services.json`（本项目默认不引入插件，而是构建期解析 JSON 注入 BuildConfig）：

```kotlin
// settings.gradle.kts
maven("https://developer.huawei.com/repo/")

// app/build.gradle.kts
plugins {
    id("com.huawei.agconnect")
}
```

插件版本与 AGP 8.7 的兼容性需按 AGC 文档选择；引入后再构建一次即可。运行日志可用：

```powershell
adb logcat -s HuaweiIdAuthService:* AGConnectCore:*
```

## 6. 上线前检查

- [ ] AGC Android 应用已创建，SHA-256 与发布签名一致
- [ ] Account Kit 已启用，隐私政策里写明「华为账号登录用于创建账号、同步昵称头像」
- [ ] **AGC 登记网页登录回调**：线上 `https://120-25-102-120.sslip.io/v1/auth/huawei/callback`，本地联调 `http://<内网IP>:8080/v1/auth/huawei/callback`（AGC 只接受 http/https，不接受自定义 scheme）
- [ ] 服务端 `HUAWEI_CLIENT_ID/SECRET` 与 AGC 一致，HTTPS 证书有效
- [ ] 线上服务关闭 `ALLOW_DEV_AUTH`（生产环境默认关闭）
- [ ] 位置权限用途说明、后台定位说明、账号注销入口（App 内「设置 → 注销账号」）
- [ ] 上架包为 release 签名，`versionCode` 递增

## 7. 没有 HMS Core 的设备：应用内网页登录（已实现）

荣耀 100、小米 15 这类机型只装了 `com.huawei.hwid`、没有 `com.huawei.hms`（HMS Core），
原生 Account Kit 只会拉起 `UpdateStubActivity` 并提示「需要更新 HMS Core」。
此时登录页显示「华为账号登录（网页版）」，走 OAuth 2.0 授权码模式：

1. 点按钮 → **应用内 WebView**（`ui/screens/HuaweiWebLogin.kt`）打开
   `https://oauth-login.cloud.huawei.com/oauth2/v3/authorize?response_type=code&client_id=<应用 ID>&redirect_uri=<服务端回调>&scope=openid profile&state=<随机>&access_type=offline`
2. 用户在 WebView 里完成华为账号登录 → 华为把 `code` 回调到**服务端**
   `GET /v1/auth/huawei/callback`，服务端换 token、建号、签发自有 Bearer token
3. 服务端返回一个 HTML 页面，`meta refresh` 深链回 App：
   `com.huawei.apps.2099270898040218048:/oauth2redirect?token=<自有 token>`
4. `MainActivity` 的 intent-filter 接住，`AppState.adoptToken()` 直接登录

服务端启动参数（`HUAWEI_REDIRECT_URI` 必须与第 1 步完全一致）：

```powershell
$env:HUAWEI_OAUTH_CLIENT_ID='120144523'   # 仅文档用；客户端在 BuildConfig.HUAWEI_OAUTH_CLIENT_ID
$env:HUAWEI_REDIRECT_URI='http://192.168.43.7:8080/v1/auth/huawei/callback'
$env:HUAWEI_APP_CALLBACK='com.huawei.apps.2099270898040218048:/oauth2redirect'
```

### client_id 有两个，别混用（1101 的根因）

| 用途 | 取值 | 来源 |
| --- | --- | --- |
| HMS 原生 Account Kit | `2099270898040218048` | `agconnect-services.json` 的 `client.client_id` |
| 网页 authorize / 换 token | `120144523` | AGC 应用的应用 ID（`client.app_id`）|

把 json 的 `client_id` 拼进 authorize 会得到
`{"error":1101,"error_description":"parameter invalid","sub_error":20003}`；
换成应用 ID 后同一套参数直接出现华为登录页。代码里分别对应
`BuildConfig.HUAWEI_CLIENT_ID` 与 `BuildConfig.HUAWEI_OAUTH_CLIENT_ID`。

### 错误码对照

| sub_error | 含义 | 处置 |
| --- | --- | --- |
| `20003` | client_id 不被 authorize 端点接受 | 改用 AGC 应用 ID（`app_id`） |
| `20023` | redirect_uri 未在 AGC 登记 | 在 AGC 应用信息里逐字填对回调地址 |

> AGC 的回调地址字段只接受 `http://` / `https://`，自定义 scheme 会被拒绝，
> 所以流程绕了一圈服务端中转。线上地址为
> `https://120-25-102-120.sslip.io/v1/auth/huawei/callback`，
> 本地联调为 `http://192.168.43.7:8080/v1/auth/huawei/callback`。


### PKCE：移动端 OAuth 客户端是「公共客户端」（2026-12-08 修）

网页登录换 token 时，华为对移动端 OAuth 客户端要求 **PKCE**，而不是 client_secret：

- App 侧 `HuaweiWebAuth.authorizeUrl()` 生成 64 位 `code_verifier`，authorize 地址带
  `code_challenge=<BASE64URL(SHA256(verifier))>&code_challenge_method=S256`；
  拿到 code 后把 `codeVerifier` 一起发给服务端。
- 服务端 `exchangeCode()` 把 `code_verifier` 放进换 token 的请求体，PKCE 下**先试不带 secret**的写法
  （带配错的 secret 会先报 1203，掩盖真正原因）。
- 新版 AGC 已经不再暴露「App secret / 应用密钥」，这也印证了移动端走公共客户端 + PKCE 的方向。

踩过的两个坑：

1. **只改代码没重新部署服务端**时，服务端仍按旧逻辑换 token，会继续报
   `1101 invalid code_verifier`，容易误判成客户端问题。
2. 换 token 的请求里忘了真正带上 `code_verifier`（只在选择重试顺序时用了它）——
   华为同样回 `1101 invalid code_verifier`。现在 `code/server/test/huawei.test.js` 有一条
   `PKCE：带 codeVerifier 时请求体里真的带上 code_verifier` 守着这一点。

排错时用**真 code** 验证，别用假 code 探 token 端点：华为先校验 code，假 code 一律
`1101 invalid code`，看不出 secret/verifier 对不对。