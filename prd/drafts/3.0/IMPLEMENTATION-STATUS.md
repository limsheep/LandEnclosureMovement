# 3.0 实现状态（2026-12-09）

> 状态：**暂停**。新版本已烧录到 Pura 90 Pro（`6YB0226305000003`，MLN-AL00）。
> 暂停原因：产品决定 3.0 暂不接华为 IAP，后续先接 **微信账号登录**，支付改为 **微信支付**，完成后再继续。

## 已完成

### 服务端
- `GET /v1/member`：会员、权益、墨水、作品列表。
- `POST /v1/member/dev/activate`：仅开发环境支付联调。
- `GET /v1/member/orders`、`GET /v1/member/ink`。
- `POST /v1/member/ink/claim`、`POST /v1/member/ink/redeem`。
- `POST /v1/member/subscription/cancel`、`POST /v1/member/subscription/resume`。
- CORS 支持 WebView；会员接口保持向后兼容。
- 测试：103 / 103 通过。

### 鸿蒙
- `MemberPage` + `MemberBridge`：加载 H5 会员页，处理会员/墨水/支付/导航消息。
- 会员中心、支持页、墨水、订阅管理、订单、作品列表、城市灯光图/周报详情可运行。
- 已用真机验证：登录、会员状态、开发支付、订阅、墨水、作品列表。
- 正式包已构建并安装；`ALLOW_DEV_LOGIN=false`、`DEV_PAYMENT=false`，只保留华为账号登录。

### Android
- `MemberWebScreen` 使用 WebView 加载同一套 H5。
- `MineScreen` 增加“会员与作品”，`MainNav` 增加会员路由。
- Gradle 直接引用 `code/h5/member`，不维护第二套页面。
- H5 `bridge.js` 支持 WebView token/api 模式。
- 已在 `land` 模拟器完成：本地登录 → 我的 → 会员与作品 → 会员中心 H5。
- 已在 Honor 真机完成本地联调验证：本地登录 → 我的 → 会员与作品 → 会员中心 H5（免费态/空态正常）。
- 线上 API 正式 APK 已重新安装到 Honor 真机并清空数据，停在登录页；设备无 HMS Core，华为账号走浏览器登录。

## 外部阻塞

1. **鸿蒙真实 IAP/华为账号**：需 AGC 应用、商品 ID、签名和账号授权；当前只能验证到登录页。
2. **Honor 真机正式账号登录**：设备未登录华为账号，正式登录后的会员页与 IAP 仍需账号授权后验证。

## 构建产物

- 鸿蒙：`code/harmony/entry/build/default/outputs/default/entry-default-signed.hap`
- Android：`code/android/app/build/outputs/apk/debug/app-debug.apk`

## 暂停后的下一步

1. 接入微信账号登录（开放平台移动应用 AppID / Universal Links / 回调）。
2. 支付改为微信支付（统一下单、回调验签、订单对账），不再推进华为 IAP。
3. 微信登录与支付在鸿蒙/Android 验证通过后，恢复 3.0 会员闭环，再补发布检查与灰度。
