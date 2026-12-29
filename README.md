<div align="center">

# Solis-Panel

基于 Cloudflare Workers 免费额度构建的轻量全栈导航面板，灵感源自 [Sun-Panel](https://github.com/hslr-s/sun-panel)，融合 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 风格的 **Cloudflare 网页端零命令行部署**、**主题商店与第三方主题反代预览** 以及 **服务器探针集成**。

[![Workers](https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Hono](https://img.shields.io/badge/Hono-4.x-ff5a1f?style=flat-square)](https://hono.dev/)
[![License](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)](#开源协议)

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/xwq220/solis-panel)

</div>

## 项目简介

**Solis-Panel** 是面向 Cloudflare Serverless 免费额度原生重构的导航面板与数字仪表盘，采用 **Hono + TypeScript + Vue 3 + Vite + Cloudflare D1** 架构，全栈部署在单个 Cloudflare Worker 中，零服务器成本即可稳定运行。

参考 `huilang-me/CF-Server-Monitor` 的成熟实践，本项目针对 Cloudflare 免费版做了深度优化：

- **真正零命令行网页部署**：在 Cloudflare Dashboard 导入 GitHub 仓库或点击「一键部署」即可上线；首次访问自动在 D1 中建表并初始化默认数据，无需本地安装 Wrangler 或手动执行 SQL 迁移。
- **可选 R2 / KV 弹性降级**：默认只需绑定 D1 数据库即可完整运行（无需绑卡开通 R2）；如后续在 Cloudflare 控制台绑定 R2（图床上传）或 KV（边缘缓存），Worker 会自动识别并启用。
- **完整主题商店生态**：内置 8 套精选深/浅色主题、樱花飘落动态背景与毛玻璃调节；兼容 `CFSM-Theme-Store` 清单格式，支持按 Star 排序、版本/Commit 选择、自定义商店源以及第三方 GitHub 前端主题反代与安全预览。
- **CF-Server-Monitor 探针集成**：原生对接 `huilang-me/CF-Server-Monitor` 接口，在导航主页直接查看多台服务器实时 CPU、内存、网络与三网延迟状态。

## 系统架构

```mermaid
flowchart LR
  Browser["浏览器 / 移动端"] <--> Worker["Cloudflare Worker (Hono)"]
  Worker --> Assets["Workers Static Assets<br/>Vue 3 前端"]
  Worker --> D1["Cloudflare D1 (必填)<br/>自动建表 / 数据持久化"]
  Worker -.-> R2["Cloudflare R2 (可选)<br/>/uploads/* 图标与壁纸"]
  Worker -.-> KV["Cloudflare KV (可选)<br/>会话 / 探针 / 主题缓存"]
  Worker -.-> GitHub["GitHub Theme Proxy<br/>主题商店清单与反代"]
  Worker -.-> Probe["CF-Server-Monitor<br/>服务器实时状态探针"]
```

| 层级 | Cloudflare 资源 | 是否必需 | 说明 |
| --- | --- | --- | --- |
| 前端界面 | **Workers Static Assets** (`dist/client`) | 必需（自动托管） | Vue 3 + Vite 6 + Tailwind CSS + Pinia |
| 后端 API | **Cloudflare Workers + Hono** (`worker/index.ts`) | 必需（自动托管） | Solis-Panel REST API、OpenAPI v1、Remote MCP、探针适配器与主题商店 |
| 数据库 | **Cloudflare D1** (`DB`) | 必需（自动创建） | 首次访问自动建表并写入种子数据，免费版 5 GB |
| 图床存储 | **Cloudflare R2** (`BUCKET`) | 可选 | 绑定后支持本地上传图标/壁纸至 `/uploads/*`；未绑定时可使用外链与文字图标 |
| 边缘缓存 | **Cloudflare KV** (`KV`) | 可选 | 绑定后加速会话与探针/主题缓存；未绑定时自动降级为内存与 D1 存储 |
| 定时同步 | **Cron Trigger** (`*/5 * * * *`) | 可选 | 每 5 分钟自动预热 CF-Server-Monitor 探针快照 |

## 快速部署

> 建议优先使用 **方式一（Cloudflare 控制台连接 GitHub 仓库）** 或 **方式三（GitHub Actions 自动部署）**，后续同步更新更方便。

### 方式一：Cloudflare 控制台连接 GitHub 仓库（推荐，零命令行）

1. 点击右上角 **Fork** 将本仓库复刻到你的 GitHub 账号下。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，进入 **Workers & Pages** → **创建（Create）** → **导入 Git 存储库**，选择你 Fork 后的 `solis-panel` 仓库。
3. 填写构建配置：
   - **构建命令（Build command）**：`npm run build:frontend`（或 `npm run build`）
   - **部署命令（Deploy command）**：`npx wrangler deploy`
4. 点击 **保存并部署**。Wrangler v4 会自动读取 `wrangler.jsonc` 并创建/绑定名为 `solis-panel-db` 的 D1 数据库。
5. 部署完成后，建议在 Worker 的 **Settings → Variables and Secrets** 中添加环境变量：
   - `JWT_SECRET`（强烈建议）：32 位以上随机字符串，用于签发登录令牌。
   - `ADMIN_PASSWORD`（可选）：自定义首次初始化的管理员密码（未设置时默认为 `12345678`）。
6. 打开你的 Worker 域名即可访问面板，**首次请求会自动完成 D1 建表与默认数据初始化**。

### 方式二：一键部署到 Cloudflare Workers

点击下方按钮直接通过 Cloudflare 网页向导部署：

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/xwq220/solis-panel)

部署时请确认：
- 构建命令保持 `npm run build:frontend`
- 部署后尽快在 Cloudflare 控制台设置 `JWT_SECRET`，并登录面板修改默认密码

### 方式三：GitHub Actions 自动部署

适合希望完全通过 GitHub Actions 托管构建与发布的用户（已内置 `.github/workflows/deploy.yml`）：

1. Fork 本仓库。
2. 在 Cloudflare 控制台创建一个 D1 数据库（建议命名 `solis-panel-db`），记录其 **Database ID**。
3. 在 Cloudflare 获取 **Account ID**，并创建一个具备 **Workers 编辑** 与 **D1 编辑** 权限的 **API Token**。
4. 在你的 GitHub 仓库中进入 **Settings → Secrets and variables → Actions**，添加以下 Secrets：

| Secret 名称 | 必填 | 说明 |
| --- | --- | --- |
| `CF_API_TOKEN` | 是 | Cloudflare API Token |
| `CF_ACCOUNT_ID` | 是 | Cloudflare Account ID |
| `D1_DATABASE_ID` | 否 | D1 数据库 ID（留空时由 Wrangler v4 自动按名称匹配/创建） |
| `WORKER_NAME` | 否 | 自定义 Worker 名称（默认 `solis-panel`） |
| `KV_NAMESPACE_ID` | 否 | 可选 KV 命名空间 ID（启用边缘缓存加速） |
| `R2_BUCKET_NAME` | 否 | 可选 R2 存储桶名称（启用本地图片上传） |
| `THEME_STORE_URL` | 否 | 可选自定义主题商店 `themes.json` 地址 |

推送代码到 `main` 分支或在 **Actions** 页面手动触发 `Deploy to Cloudflare Workers` 即可自动完成构建与上线。

### 方式四：本地开发与 Wrangler CLI 部署

```bash
# 1. 安装依赖
npm install

# 2. 复制本地环境变量模板
cp .dev.vars.example .dev.vars

# 3. 本地开发预览（首次访问自动初始化本地 D1）
npm run build:frontend
npm run dev:worker

# 4. 手动部署到 Cloudflare
npm run deploy
```

## 首次使用

### 默认管理员账号

首次自动初始化后，默认管理员凭据如下（若你在初始化前设置了 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 环境变量，则以环境变量为准）：

| 项目 | 默认值 |
| --- | --- |
| 用户名 | `admin@solis.panel` |
| 密码 | `12345678` |

> **安全提示**：首次登录后请立即在右上角 **设置 → API & 密码** 中修改管理员密码，并在 Cloudflare 控制台配置强随机 `JWT_SECRET`。

### 可选开启 R2 图床与 KV 缓存

本项目默认仅依赖 D1 即可完整运行。如果你希望启用本地图标/壁纸上传或 KV 缓存加速，可在 Cloudflare 控制台完成绑定（无需修改代码）：

1. 进入 Worker → **Settings → Bindings → Add**：
   - 添加 **R2 bucket**，变量名（Variable name）填 `BUCKET`，选择你的 R2 存储桶。
   - 添加 **KV namespace**，变量名（Variable name）填 `KV`，选择你的 KV 命名空间。
2. 由于 `wrangler.jsonc` 已开启 `"keep_vars": true`，控制台配置的变量不会在下次重新部署时丢失。

## 主题商店与自定义外观

参考 `CF-Server-Monitor` 的主题生态设计，点击顶栏 **主题图标** 即可打开主题商店：

### 1. 内置 8 套精选主题与氛围特效
- 内置 **Aurora Glass 极光玻璃**、**Cloud Daylight 晴空极简**、**CF Obsidian 黑曜橙**、**Sakura Breeze 樱花微风**、**Ocean Deep 深海蔚蓝**、**Emerald Forest 翡翠极光**、**Nebula Violet 星云紫韵**、**Graphite Pro 石墨专业** 共 8 套离线主题，支持实时预览、个人独立切换或管理员全局生效。
- 内置 **樱花飘落动态背景**、**紧凑卡片风格** 与 **毛玻璃模糊度（0–32px）** 快捷调节。

### 2. 社区主题商店与自定义清单源
- 兼容 `CFSM-Theme-Store` 清单规范（`{ "schema": 1, "themes": [...] }`），支持搜索、按 Star 排序、GitHub Commit 历史版本拉取与更新日志查看。
- 管理员可在主题商店底部折叠区 **自定义远程商店清单源（`themes.json`）**，接入自己维护的 Solis-Panel 主题仓库。

### 3. 第三方 GitHub 前端主题反代与防锁死机制
- 管理员可在主题商店中输入任意 GitHub 主题目录地址（格式：`https://github.com/作者/仓库/tree/分支或CommitID`，根目录需含 `index.html` 与 `assets/`），通过 Cloudflare Worker 边缘缓存反代加载。
- 支持 **管理员安全预览**：点击「预览」会签发短期 HttpOnly 预览会话 Cookie 并在新标签页打开 `/?theme_url=...`，不影响其他访客。
- **一键防锁死回退**：若第三方主题出现异常，随时在浏览器访问：
  ```text
  https://你的域名/?builtin=1
  ```
  即可强制绕过外部主题，直接进入内置原皮并在主题商店点击 **恢复默认主题**。

## CF-Server-Monitor 探针集成

你可以在面板 **设置 → 探针设置**（或通过 Cloudflare 环境变量）配置你的 `CF-Server-Monitor` 地址：

| 环境变量 | 说明 |
| --- | --- |
| `CFSM_BASE_URL` | CF-Server-Monitor 访问地址，例如 `https://status.example.com` |
| `CFSM_APP_PASSWORD` | 推荐使用 CFSM 后台生成的 `APP Password`（通过 `X-App-Password` 请求头认证，可绕过 Turnstile） |
| `CFSM_BEARER_TOKEN` | 可选替代方案：Bearer JWT 令牌 |

已对接接口：`/api/servers`、`/api/server?id=`、`/api/history/all?id=&hours=`，支持缓存与 5 分钟 Cron 自动刷新。

## 核心功能清单

- **分组与导航卡片**：完整 CRUD、分组编辑与上下排序、私有分组严格鉴权隐藏（访客模式不可见且接口级拦截）、文字 / 图片 / Favicon / **Iconify（20 万+ 矢量图标）**、自定义强调色。
- **可变尺寸卡片与 V2 微应用小部件**：支持 `1×1` / `2×1` / `2×2` 混排网格，内置 **CF-Server-Monitor 探针迷你卡**、**免 API Key 实时天气（Open-Meteo）** 与 **云端同步便签**。
- **智能网选与内外网切换**：支持手动一键切换 `WAN` / `LAN`，也支持在设置中开启**纯浏览器端智能网选**（并发探测内网地址可达性并自动切换）。
- **多种打开方式与快捷检索**：支持当前标签页、新标签页、站内弹窗（iframe），以及 `Ctrl+K` 全局命令面板检索站内卡片与公网卡片在线可达性检测。
- **无限搜索引擎**：解除免费版数量限制，支持任意增删与默认引擎切换。
- **站点品牌与动态壁纸定制**：支持自定义站点标题/Favicon（`HTMLRewriter` 边缘动态注入）、登录页自定义背景图、页脚/ICP、静态背景图与 **MP4/WebM 动态视频壁纸**。
- **多账号、图库与安全加固**：零配置自动生成强随机 `JWT_SECRET`（存入 D1）、`token_version` + 吊销表实现无 KV 登出/改密/禁用即时失效、登录防爆破锁定、可选 **Cloudflare Turnstile** 人机验证、公共图库与 `/uploads/*` CSP 沙箱防 SVG XSS。
- **配置备份与浏览器书签导入**：支持完整 JSON 备份导出、兼容 **Sun-Panel 原版备份 JSON** 导入，以及 **Chrome / Edge / Firefox 书签 HTML** 本地解析一键导入。
- **V2 代码片段管理器**：支持独立增删与启停多条自定义 CSS / JS 片段，自动聚合输出至 `/custom/index.css` 与 `/custom/index.js`。
- **OpenAPI v1 与 AI Remote MCP Server**：复用 OpenAPI 令牌即可在 `/mcp` 通过标准 Streamable HTTP MCP 协议让 AI 助手（Claude / Cursor / Antigravity）直接管理分组、增删卡片与查询探针状态。
- **版本化 D1 自迁移与首屏零 N+1**：内置 `schema_migrations` 增量自迁移引擎，老用户更新仓库后自动平滑升级表结构；通过聚合接口 `/api/panel/bootstrap` 将首屏请求压降至 1 次。

## 常见问题

**Q：部署完成后首次打开提示数据库错误怎么办？**  
A：请检查 Cloudflare 控制台 Worker 的 **Settings → Bindings** 中是否已绑定名为 `DB` 的 D1 数据库。只要存在 `DB` 绑定，首次访问会自动建表并写入默认账号。

**Q：没有绑定信用卡开通 R2 可以部署吗？**  
A：完全可以。R2 与 KV 均为可选绑定，未绑定时所有导航、分组、主题商店、自定义 CSS/JS 和探针功能均可正常使用；卡片图标可直接使用外链图片 URL、网站 Favicon 或文字图标。

**Q：切换第三方 GitHub 主题后页面空白怎么办？**  
A：直接在地址栏访问 `https://你的域名/?builtin=1` 即可强制加载内置原皮，登录后在主题商店点击「恢复默认主题」。

## 项目结构

```text
solis-panel/
├── .github/workflows/deploy.yml   # GitHub Actions 自动部署工作流
├── migrations/                    # D1 SQL 迁移与种子脚本（本地参考）
├── public/                        # 静态图标与 Logo
├── src/                           # Vue 3 + TypeScript + Tailwind 前端源码
│   ├── api/client.ts              # 统一 API 客户端
│   ├── components/                # 主题商店、探针抽屉、设置、微应用与卡片/分组编辑弹窗
│   ├── composables/               # 智能网选探测等组合式函数
│   ├── stores/app.ts              # Pinia 全局状态管理
│   ├── themes/applyTheme.ts       # CSS 变量与樱花/毛玻璃主题引擎
│   ├── utils/                     # 浏览器书签 HTML 解析工具
│   └── views/                     # 主页与登录页
├── worker/                        # Cloudflare Worker (Hono) 后端源码
│   ├── index.ts                   # Worker 入口、安全头、HTMLRewriter 与主题反代
│   ├── lib/cache.ts               # 内存 / KV / Cache API 三级统一缓存适配层
│   ├── lib/dbInit.ts              # 版本化零命令行 D1 自动迁移与种子数据
│   ├── lib/themeStore.ts          # 内置 8 套主题与远程商店清单服务
│   ├── lib/themeProxy.ts          # 第三方 GitHub 主题反代与安全预览
│   ├── lib/probeAdapter.ts        # CF-Server-Monitor 探针适配器
│   └── routes/                    # 系统、面板、主题、探针、小部件、OpenAPI 与 MCP 路由
└── wrangler.jsonc                 # Cloudflare Workers 网页部署配置
```

## 开源协议

本项目基于 [MIT License](LICENSE) 开源，致敬原版项目 [hslr-s/sun-panel](https://github.com/hslr-s/sun-panel) 与参考项目 [huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor)。
