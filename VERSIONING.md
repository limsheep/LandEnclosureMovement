# 版本管理

版本单一来源是仓库根目录的 `version.json`：

```json
{
  "versionName": "1.1.1",
  "versionCode": 1001001,
  "buildNumber": 2,
  "updatedAt": "2026-12-03T15:04:47.356Z",
  "changelog": [{ "version": "1.1.1", "versionCode": 1001001, "date": "2026-12-03", "notes": ["..."] }]
}
```

## 每次构建必须 bump

```powershell
node scripts\version.mjs bump --note "本次改了什么"
```

或直接使用带 bump 的设备构建脚本：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-device.ps1 -Note "本次改了什么"
```

`bump` 会：

1. `versionName` 默认递增 patch，`versionCode` 按 `major*1000000 + minor*1000 + patch` 计算；
2. `buildNumber + 1`；
3. 追加一条 changelog（必须带 `--note`）；
4. 同步到：
   - `code/harmony/AppScope/app.json5`
   - `code/harmony/entry/src/main/ets/common/Version.ets`（客户端展示用）
   - `code/server/version.json`（`GET /v1/version`）
   - `code/server/package.json`
   - `CHANGELOG.md`

## 其它命令

```powershell
node scripts\version.mjs show
node scripts\version.mjs sync          # 只同步派生文件，不升版本
node scripts\version.mjs bump --minor --note "..."
node scripts\version.mjs bump --major --note "..."
```

## 使用位置

- 「我的」页底部展示 `圈地运动 1.1.1 (1001001)`；
- 反馈页展示版本和设备信息；
- `GET /v1/version` 返回版本与 changelog；
- 反馈后台顶部展示当前服务端版本；
- 每条反馈保存提交时的 `appVersion` / `versionCode`，便于按版本定位问题。

## 注意

- 不要手改 `Version.ets`、`app.json5` 的版本字段或 `server/version.json`，以 `version.json` 为准；
- `CHANGELOG.md` 由脚本重写，手写内容会被下一次 bump 覆盖；
- 版本号变更后需要重新构建/安装客户端；服务端 `version.json` 随部署包一起发布。

## 产品文档版本（PRD / UX）

App 版本与 PRD/UX 版本是两套编号：PRD v2.0 可以由 App 1.2.x–1.4.x 分批实现。

- 版本策略、历史归档与操作方式见 [prd/README.md](prd/README.md)；
- 当前 PRD/UX 在 [prd/PRD.md](prd/PRD.md)、[prd/UX.md](prd/UX.md)；
- 历史版本在 `prd/versions/`，每个快照包含 `PRD.md`、`UX.md`、`meta.json`；
- 归档命令：`node prd/tools/archive-version.mjs <version> --status "已评审" --note "..."`。
