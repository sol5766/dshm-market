# DSHM 专属插件目录（dshm-market）

> **这不是 dshmarket 的替代品，也不是一个插件市场应用。**
>
> 它是一份 `plugins.json` **附加目录**：挂在现有 [dshmarket](https://github.com/dsh-market/dsh-market) 插件之上，只收录 **DSHM 专属插件**。市场应用本体仍是上游 dshmarket，公共插件目录照旧使用。

## 它是怎么工作的

DSHM 里的插件市场是 dshmarket（上游 `dsh-market/dsh-market`）。从 **dshmarket 1.78.0** 起支持「附加插件目录」：在设置里添加一个 `plugins.json` 地址，或通过 `policy.json` 的 `catalogs` 下发。市场会把这个目录和公共目录合并展示，条目带来源标签（如「DSHM 专属插件」）。

本仓库只维护这个附加目录（`plugins.json`）、一个 `policy.json` 模板和离线校验脚本，**不替换 dshmarket、不修改它的代码，也不影响公共目录**。

在 DSHM 里，宿主启动时会在 `<DSH_HOME>/dsh-market/policy.json` 自动补上 `dshm-exclusive` 附加目录（只在缺失时追加，不覆盖用户已有的 `policy.json` 字段或其他目录），所以装好 dshmarket 后市场里就会自带「DSHM 专属插件」来源，公共目录仍照常显示。其他平台或手动部署时，仍可用下面的方式 A / 方式 B 自行登记。

## 当前收录（3）

| 包名 | 仓库 | 分类 | 版本 | 说明 |
|---|---|---|---|---|
| `dsh-official-brand` | [sol5766/origin_dshm](https://github.com/sol5766/origin_dshm) | 主题与外观 `theme` | 1.0.1 | 还原上游 dsh 官方品牌面（品牌标、字标、会话 Hero、标题与页面图标）。**仅限 DSHM** |
| `dsh-hachimi` | [sol5766/dsh-hachimi](https://github.com/sol5766/dsh-hachimi) | 娱乐 `fun` | 0.1.1 | 桌面猫咪桌宠：跟随 Agent 活动抬爪甩尾，支持 `/hachimi` 命令与工具互动；复用 DSHM 桌宠透明浮窗通道 |
| `dshm-pet` | [sol5766/dshm-pet](https://github.com/sol5766/dshm-pet) | 娱乐 `fun` | 0.4.14-dshm.2 | 基于 dsh-pet 的 DSHM 专属桌宠，适配原生浮窗与 DSH 页面，切显示位置无需重启。**安装前先卸载旧 `dsh-pet`**；仅限 DSHM |

## 使用方法

### 前置条件

- **dshmarket ≥ 1.78.0**。更早的版本没有「附加插件目录」功能：先在 DSHM 的插件市场里把 dshmarket 更新到最新（或安装 `dshmarket@latest`），再添加本目录。
- 不要求关闭公共目录；两者可以同时存在。

### 方式 0：DSHM 宿主自动登记（推荐，装好 dshmarket 即生效）

DSHM 启动时自动创建或合并 `<DSH_HOME>/dsh-market/policy.json`，追加如下目录：

```json
{
  "catalogs": [
    {
      "id": "dshm-exclusive",
      "label": { "zh": "DSHM 专属插件", "en": "DSHM Exclusive" },
      "file": "<DSH_HOME>/dsh-market/catalogs/dshm-exclusive.json"
    }
  ]
}
```

**为什么是本地文件、不是远端 URL（2026-12-19 真机证据）**：原先条目直接指向
`cdn.jsdelivr.net/gh/sol5766/dshm-market@main/plugins.json`。真机上该主机时通时断
——同一时刻连打 4 次只有 1 次 200，其余 `read ECONNRESET`，市场日志因此留下
`catalog source "dshm-exclusive" … could not be read — network: read ECONNRESET`，
界面表现为「DSHM 专属插件」整个目录读不出来。所以宿主把目录**落到磁盘**：
dshmarket 读绝对路径 `file:`（1.88 起支持，且与 `url` 二选一），不受网络抖动影响。

- `<DSH_HOME>/dsh-market/catalogs/dshm-exclusive.json` 是本目录的一份本地副本：
  全新安装用随包快照兜底，宿主启动后 1.5s 在后台依次尝试
  `raw.githubusercontent.com` → `cdn.jsdelivr.net` → `testingcf.jsdelivr.net` →
  `gcore.jsdelivr.net`，第一个成功即原子替换；全挂时保留上一次好副本。
  Raw 排第一是因为 jsDelivr 的 `@main` 地址有独立 CDN 缓存：实测推送后
  `gcore.jsdelivr.net` 仍回旧版本，连 purge 也清不掉，放在前面会把目录写回旧版。
- 目录文件损坏会被随包快照重建；`DSHM_MARKET_CATALOG_REFRESH=off` 可关掉后台刷新（离线门禁用）。
- 已有合法 `policy.json` 时只追加缺失条目，原有字段和其他目录保留；文件损坏时不覆盖。
- 旧版本写下的远端 `url` 条目（同 `id` 或同 `url`）会**就地迁移**成 `file` 条目，不会出现两份目录。
- 显式设置了 `DSH_MARKET_POLICY` 环境变量（优先级更高）或 `DSHM_MARKET_DEFAULT_CATALOG=off` 时跳过自动登记。
- 装好 / 更新 dshmarket 后重新打开插件市场即可看到来源为「DSHM 专属插件」的卡片；改 policy 后无需重启 DSHM。

### 方式 A：在 dshmarket 设置里添加（手动，或非 DSHM 宿主）

1. 打开 DSHM 内的插件市场（dshmarket）→ **设置 → 高级 → 插件目录（Plugin catalogs）→ 添加目录**。
2. 填入目录地址（二选一）：
   - **jsDelivr Gcore（国内推荐，实测最稳）**
     `https://gcore.jsdelivr.net/gh/sol5766/dshm-market@main/plugins.json`
   - **jsDelivr 主站**（真机偶发 `ECONNRESET`，可作备选）
     `https://cdn.jsdelivr.net/gh/sol5766/dshm-market@main/plugins.json`
   - **GitHub Raw**
     `https://raw.githubusercontent.com/sol5766/dshm-market/main/plugins.json`
3. 保存（市场会先读取一次，确认条目数）。回到发现页即可看到来源为「DSHM 专属插件」的卡片，与公共目录并存；安装后按提示重启 DSHM 生效。

### 方式 B：用 `policy.json` 下发（手动、锁定、适合批量分发）

复制 `policy.example.json` 为 `policy.json`，放到 dshmarket 读取的位置（按优先级，第一个存在者生效）：

1. 环境变量 `DSH_MARKET_POLICY`（绝对路径）
2. `/etc/dsh-market/policy.json`（PC/2in1 上有管理员权限时可用；DSHM 沙箱不适用）
3. `cordis` 插件配置项 `policy`（绝对路径）
4. `<DSH_HOME>/dsh-market/policy.json`

模板只做两件事：追加 `dshm-exclusive` 附加目录；`publicCatalog: true` **保留公共目录**。不要把 `publicCatalog` 设为 `false`——本仓库的定位是附加目录，不是替代市场或公共目录。

### 手动安装（不经市场界面）

在 DSHM 的插件安装入口粘贴 spec，或使用 `dsh plugin --profile <profile> add <spec>`：

- `github:sol5766/origin_dshm`
- `github:sol5766/dsh-hachimi`
- `github:sol5766/dshm-pet`（安装前先卸载旧 `dsh-pet`，避免 `/dsh-pet-7340` 与 `/dsh-pet-native` 路由冲突）

说明：`origin_dshm` 现为**一仓一插件、仓库根目录即包**（当前 `main` 为 1.0.1，补上了 `dsh.bundle` 声明；旧 tag `dsh-official-brand-v1.0.0` 是 1.0.0，不要用该 tag 安装）。旧文档里带 `&path:/plugins-external/dsh-official-brand` 的 spec 属于旧 monorepo 布局，现行安装不要带 `&path:`。

## 收录标准

- **DSHM 专属**：依赖 DSHM 壳层 / Web 品牌垫片 / 桌宠浮窗通道等 DSHM 特性，只对 DSHM 有意义；其他平台不适用或有副作用的，描述里必须明确「仅限 DSHM」。
- **标准 dsh 插件包**：`"type": "module"`，主入口按 ESM 导出 `apply`；仓库根目录即包（或 `url` 用 `/tree/<ref>/<subpath>` 指向明确子目录）。
- **DSHM 端侧可直装**：条目只用 GitHub 仓库 `url`，`npm` 必须为 `null`，**不要写 `git` 字段**。原因：dshmarket 会把附加目录里的 `git` 标准化为 `git+https://…` 原样交给包管理器，而 DSHM 端侧安装器 `parseGitHub()` 只认 `github:owner/repo[#ref][&path:/sub]`、GitHub 页面地址与 `owner/repo`，`git+https://…` 会直接报无法识别。
- **许可与行为清晰**：MIT 等兼容许可；不内置凭据、无未说明的联网/提权行为；仓库 README 写清安装、卸载与能力边界。
- 同一安装身份（仓库 + 子路径）与包名不得重复。

## 新增 / 更新插件

向 `plugins.json` 提交 PR，条目结构如下（与 dshmarket 私有目录格式一致）：

```json
{
  "name": "dsh-example",
  "owner": "owner",
  "url": "https://github.com/owner/dsh-example",
  "category": "tools",
  "description": { "zh": "中文说明", "en": "English description" },
  "npm": null,
  "version": "0.1.0",
  "install": "dsh plugin --profile web add github:owner/dsh-example",
  "added": "2026-12-16"
}
```

- `category` 必须在顶层 `categories` 中有双语声明；未声明的新分类请先补上（键只用小写字母、数字、连字符），能复用公共目录同名键的优先复用（`theme` / `ui` / `tools` / `fun` 等）。
- `install` 是展示用命令，其目标必须与市场按 `url` 推出的安装目标一致：`github:<owner>/<repo>`，子目录时为 `github:<owner>/<repo>#path:/<subpath>`。
- `updated` 更新为当天（且不早于最新 `added`）；`count` 必须等于 `plugins.length`。
- 提交前本地运行：

```bash
node scripts/validate-catalog.mjs            # 离线门禁（零依赖）
node scripts/validate-catalog.mjs --probe    # 联网额外核对各仓库 package.json 的 name / version / repository
```

CI（`.github/workflows/validate-catalog.yml`）会在 push / PR 时运行离线校验。请不要向上游 `dsh-market/dsh-market` 提 DSHM 专属条目的 PR——本目录不需要改它的代码或公共目录。

## 仓库结构

```
plugins.json                         # 目录本体（dshmarket 读取的附加目录文档）
policy.example.json                  # 挂载本目录的 policy.json 模板
scripts/validate-catalog.mjs         # 离线校验门禁（可选 --probe）
.github/workflows/validate-catalog.yml
LICENSE
```

## 说明

- **缓存**：jsDelivr 的 `@main` 分支地址有缓存延迟（分钟到小时级），且各入口不保证同步；DSHM 宿主的后台刷新已把 GitHub Raw 放在首位。第三方模板如需更快更新可优先用 Raw；`raw.githubusercontent.com` 在部分网络下不可达时再退回 jsDelivr。
- **免责**：本仓库只提供索引与安装地址，不托管插件代码；插件由各自仓库作者提供并自行维护，安装前请阅读对应仓库的 README 与许可。
- **来源与许可**：本仓库历史 fork 自 [dsh-market/dsh-market](https://github.com/dsh-market/dsh-market)（MIT，Copyright (c) 2026 fkysly and dsh-market contributors），现重构为纯目录数据仓库，不再包含 dshmarket 源码；`plugins.json` 的私有目录格式沿用 dshmarket 的 `catalogs` 约定，`LICENSE` 保留原许可与版权声明。
