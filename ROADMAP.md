# Roadmap

## 微信登录（挂起，待后续启动）

状态：**暂挂起**，当前版本只保留华为账号登录。

启动前需要先定账号模型，否则会出现“华为一个账号、微信一个账号”，领地/记录/榜单分裂。

### 计划架构

```text
User      id, nickname, avatarUrl, shortCode, createdAt
Identity  id, userId, provider, subject, unionId?, appId?
```

- `provider=huawei`，subject 为华为 sub；
- `provider=wechat`，subject 为微信 openid，unionId 用于同开放平台多端识别；
- 登录先按 `(provider, subject)` 找身份，再按微信 unionId 找；
- 已登录用户可绑定微信；冲突时不允许静默建新号。

### 平台链路

- HarmonyOS：微信 Open SDK for HarmonyOS Next（`wxopensdk`）拿 code → `POST /v1/auth/wechat`；
- iOS / Android：微信 OpenSDK 拿 code → 同一接口；
- Web / PC：微信开放平台网站应用扫码 → 服务端换 token → 一次性 ticket 换应用 token。

### 阻塞项

1. 微信开放平台 **移动应用** AppID / AppSecret，HarmonyOS 包名与签名证书；
2. 微信开放平台 **网站应用**，以及已 ICP 备案的授权回调域名（当前 `sslip.io` 临时域名不满足）；
3. 应用审核通过；
4. 账号合并/绑定策略确认。

### 启动顺序

1. 服务端 `User + Identity` 与老数据迁移；
2. 微信 provider + mock 测试；
3. 资质到位后接 HarmonyOS SDK / 网站扫码；
4. 真机与网页联调后打开入口。

## 其他后续项

- 多账号/换绑（微信接入后评估，不早于账号合并）。
- 反馈后台按版本/设备维度统计（当前已保存 versionCode/deviceModel/osVersion，可后续加图表）。
