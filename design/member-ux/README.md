# 圈地运动 3.0 会员高保真（v0.3）

深色移动端高保真，390×844。对应 PRD：[MEMBER-UX.md](../../prd/drafts/3.0/MEMBER-UX.md)、[MEMBER-POINTS.md](../../prd/drafts/3.0/MEMBER-POINTS.md)。

## 页面

| 页面 | 文件 | 关键状态 |
| --- | --- | --- |
| 会员中心 | `member-center.html` | 有效会员：状态、本月 1 张/4 份、作品、年度档案、9 项入口 |
| 付费墙 | `paywall.html` | ¥3/月、¥30/年、首月 ¥1；年付不默认 |
| 权益详情 | `entitlements.html` | 9 项分作品/表达/效率/身份，标注配额与下一步 |
| 墨水钱包 | `ink-wallet.html` | 免费版 260；200/800/60 三档；任务、过期、互斥 |
| 兑换 | `redeem.html` | 260→60；7 天体验；确认与失败回退 |
| 订阅管理 | `subscription.html` | 月付状态、切换年付、恢复购买、取消 |
| 到期召回 | `expired.html` | 免费版；作品只读；续费 CTA |
| 订单/帮助 | `orders.html` | 3 笔订单、8 条 FAQ、联系支持 |
| 城市灯光图 | `lightmap.html` | 4:5 全国地图、12 城光点、4K、6 风格、数据/隐私、额外生成 |
| 创意周报 | `weekly.html` | 第 49 周封面、轨迹、本周之最、本周一句、分享卡 |
| 创意月报 | `monthly.html` | 11 月月报 6 页、Top 3 天、月度故事、下月挑战 |
| 创意季报 | `quarterly.html` | Q4 12 页、季节地图、Top 10、领地变迁、季度诗 |
| 年度地图册 | `atlas.html` | 封面、目录/第一章跨页、12 城、四章、印刷版 |
| 会员徽章 | `badges.html` | 年度编号 000128、4 已得/4 待解锁、规则、分享角标 |
| 分享作品 | `share.html` | 6 类作品；9:16 / 1:1 / 16:9；去水印；保存/分享入口 |
| 全部作品 | `works.html` | 全部/作品/档案/身份筛选；本月与往期作品 |
| 城市档案 | `city.html` | 12 城数据；市级区县地图 + 已圈地片区；到访、领地、里程、首次/最近、3 条记录 |
| 支付确认 | `checkout.html` | 月付/年付/首月 ¥1；支付方式、协议、支付 CTA |
| 支付成功 | `payment-success.html` | 会员生效、有效期、下次续费、接下来三件事 |
| 印刷版 | `print.html` | 年度地图册/季报按需印刷；规格、地址、合计 |
| 取消续费 | `cancel.html` | 权益保留至到期；取消原因；确认/继续保留 |

## 主路径

- 非会员：我的 → 会员中心（免费版）→ 墨水钱包 → 200 换 7 天 → 体验到期 → 付费墙 ¥3/月。
- 付费闭环：会员中心/付费墙 → `checkout.html` → `payment-success.html` → 会员中心；月付、年付、首月 ¥1 都走同一条。
- 会员：会员中心 → 看本月灯光图/周报 → 灯光图/周报/月报/季报详情 → 年度地图册/徽章。
- 作品闭环：会员中心「全部」→ `works.html` → 任一作品；灯光图城市格 → `city.html`（市级地图 + 已圈地片区）→ 回全国灯光图。
- 分享闭环：灯光图/周报/月报/季报/年度/徽章 → `share.html` → 保存/分享。
- 到期/取消：订阅管理 → `cancel.html` → 订阅管理（已取消）；到期页 → 付费墙；印刷版 → `print.html` → 订单页。

## 视觉

“制图局档案”：深绿黑底（`#10120F`）、暖纸白（`#F2EBDD`）、赤陶橙（`#E36C3D`）、墨水青（`#7DB8A6`）；标题宋体、数字等宽；不用黑金卡、不用倒计时/假名额。

共享 `tokens.css`、`app.css`、`features.css`、`flows.css`、`icons.svg`、`assets/china-lightmap.svg`、`assets/city-maps/`；`check_design` 21 屏通过，页内跳转均可打开。原型里的支付、保存、分享只演示状态与跳转，不产生真实扣款或第三方调用。

## 素材与许可

- 中国省界几何来自 [@svg-maps/china](https://www.npmjs.com/package/@svg-maps/china)（CC BY 4.0），在 `assets/china-lightmap.svg` 中做暗色化、城市光点与排版处理；仅用于本原型。
- 市级区县边界来自阿里云 DataV.GeoAtlas 公开接口缓存（`assets/city-maps/*.svg`），仅用于本原型；上线前需确认商用授权并替换为已授权底图。市级页只显示区县/片区聚合，不显示街道、门牌或精确坐标。
