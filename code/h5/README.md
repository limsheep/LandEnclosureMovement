# 会员 H5（3.0 / H5Pro）

会员中心、付费墙、墨水与权益页的跨端 H5 实现。原生容器只负责登录、支付、导航和业务代理，页面不接触支付凭证。

## 本地预览

```powershell
cd code/h5
python -m http.server 8123
# http://127.0.0.1:8123/member/
# 免费态：http://127.0.0.1:8123/member/?state=free
```

没有 `window.H5ProNative` 时自动使用 `js/mock.js`，可独立检查交互和视觉。

## 与原生桥

```js
native.call(requestId, 'member.get', '{}') // -> '{"pending":true}'
window.H5ProResolve(requestId, '{"ok":true,"data":{...}}')
```

当前支持：`member.get`、`entitlement.get`、`ink.get`、`ink.claim`、`ink.redeem`、`purchase.start`、`nav.back`、`nav.to`、`share.open`、`toast.show`。

## 同步到鸿蒙

`code/tools/verify-build.ps1` 构建前会把本目录同步到：

`code/harmony/entry/src/main/resources/rawfile/member/`

不要直接改 rawfile 下的副本。

## 状态

- 会员中心/付费墙/墨水页已接真实 `member.get`，免费态可渲染。
- 付费墙套餐、墨水任务、兑换、订阅管理的视觉已就绪。
- 作品页 `#/works` 已接 `member.get.works`：按自然月列出灯光图/月报元数据，空态可渲染。
- 本地联调时 `Config.DEV_PAYMENT` 打开，`purchase.start` 走 `/member/dev/activate` 模拟支付；正式版必须改回华为 IAP。
- 首页统计已接 `member.get.stats`（天数/城市/里程），无作品时显示空态。
