# NasAtlas

> 探索你的 NAS、自托管与开源工具

面向 NAS 玩家、开发者与运维工程师的开源工具导航站。收录自托管应用、数据库、存储、缓存、开发框架、中间件与学习资料，一站式找到、看懂、用上你需要的工具。

**在线地址**：https://nasatlas.halo26812.eu.org/

---

## 站点特性

- **8 大板块、135 个工具**：NAS 与自托管为核心特色板块，覆盖影音、下载、相册、监控、网络工具等场景
- **卡片式目录**：每条含中文简介、开源协议、GitHub / 官网 / 文档入口，70 条附带可直接复制的 Docker 部署命令
- **全局搜索**：支持名称、简介、标签、分类检索，⌘K / Ctrl+K 快速聚焦
- **标签筛选与排序**：按 Docker部署、NAS必备、国产、AI相关等标签筛选，支持按 Star 数、更新时间排序
- **深色模式**：一键切换，偏好保存在本地，首次访问跟随系统主题
- **6 个站内小工具**：JSON 格式化、时间戳转换、IP 地址分析、正则测试、Base64 编解码、二维码生成，全部本地运行
- **学习资料库**：NAS 入门、自托管实战、技术文档与优质博客导航
- **每日自动更新**：GitHub Actions 定时刷新 Star 数与最近更新时间，并写入更新日志
- **投稿入口**：访客可生成 GitHub Issue 提交新工具，站长审核后收录

## 技术栈

零依赖静态站点：原生 HTML + CSS + JavaScript，数据存于 JSON。无需构建、无需后端，任何静态托管都能跑。

## 目录结构

```
NasAtlas/
├── index.html                  # 页面入口
├── assets/
│   ├── favicon.svg
│   ├── css/style.css           # 样式（浅色 / 深色主题）
│   └── js/
│       ├── app.js              # 渲染、搜索、筛选、小工具逻辑
│       └── qrcode.js           # 本地二维码编码器
├── data/
│   ├── parts/                  # 原始数据（人工维护，按板块分文件）
│   │   ├── nas.json
│   │   ├── infra.json
│   │   └── dev.json
│   ├── catalog.json            # 合并后的站点数据（自动生成）
│   └── update-log.json         # 每日更新审计日志（自动生成）
├── scripts/
│   ├── build.py                # 合并 parts → catalog 并校验
│   ├── update_metadata.py      # GitHub API 刷新元数据
│   └── validate.py             # 数据质量校验
└── .github/workflows/
    └── daily-update.yml        # 每日定时任务
```

## 本地运行

因为页面通过 `fetch` 读取 JSON，需要用本地服务器打开（直接双击 HTML 会被浏览器的同源策略拦截）：

```bash
python3 -m http.server 8000
```

然后访问 <http://localhost:8000>。

## 数据维护

数据源文件在 `data/parts/`，按板块分成三个 JSON 文件。每个条目结构：

```json
{
  "id": "jellyfin",
  "name": "Jellyfin",
  "desc": "完全开源的媒体服务器，把本地影视音乐整理成片库并推送到电视、手机等设备播放。",
  "license": "GPL-2.0",
  "github": "jellyfin/jellyfin",
  "website": "https://jellyfin.org/",
  "docs": "https://jellyfin.org/docs/",
  "docker": "docker run -d --name jellyfin -p 8096:8096 ... jellyfin/jellyfin",
  "tags": ["Docker部署", "NAS必备", "开源免费", "影音"],
  "featured": true
}
```

- `id` 必须全局唯一；`name` / `desc` 必填
- `github` 只写 `owner/repo`，`website` / `docs` 必须是 https 完整地址
- 不确定的字段直接省略，不要编造
- 改完源文件后重新生成并校验：

```bash
python3 scripts/build.py
python3 scripts/validate.py
python3 scripts/validate.py --links   # 可选：HEAD 请求检查所有链接是否失效
```

## 每日自动更新

`.github/workflows/daily-update.yml` 配置了每天 UTC 02:00（北京时间 10:00）执行：

1. 校验 `catalog.json` 数据完整性
2. 调用 GitHub API 拉取每个项目的 Star 数与最近推送时间
3. 写回 `data/parts/`，重新构建 `catalog.json`，记录 `data/update-log.json`
4. 若有变化，自动提交到仓库

也可以在 GitHub 仓库的 Actions 页面手动触发（`workflow_dispatch`）。

本地手动执行（推荐带 token，避免匿名 60 次/小时限流）：

```bash
GITHUB_TOKEN=ghp_xxxx python3 scripts/update_metadata.py
```

### 每日工具收录（新增内容）

与上面对比：GitHub Actions 只刷新 Star / 更新时间，**不新增工具**。新增条目由本机的 WorkBuddy 定时任务「NasAtlas 每日工具收录」完成，每天 10:15（北京时间）跑一次：发现候选 → HTTP/GitHub 实探验证 → 去重 → 写入 `data/parts/*.json` → 重建 `catalog.json` → 提交推送 → Vercel 自动上线。依赖用户级 skill `~/.workbuddy/skills/nasatlas-daily/`。

完整提示词单独存于 [`docs/daily-prompt.md`](docs/daily-prompt.md)，可脱离定时任务独立执行：

> 读取 `docs/daily-prompt.md`，按里面的提示词完整执行一次 NasAtlas 每日收录。

## 部署

站点是纯静态文件，任选其一：

- **GitHub Pages**：仓库 Settings → Pages → Source 选 `main` 分支根目录
- **Cloudflare Pages**：连接 GitHub 仓库，构建命令留空，输出目录填 `/`
- **自己的 NAS**：用 Nginx / Caddy 托管仓库根目录，或临时用 `python3 -m http.server 8000`

GitHub Actions 的定时更新会直接提交数据变更到仓库，静态托管拉取最新版本即可（Pages 通常几分钟内生效）。

## 收录规则

1. 优先收录开源、可自托管项目；商业闭源工具会明确标注
2. NAS 相关工具优先提供 Docker 部署命令
3. 每个条目附简短中文说明，不堆砌英文介绍
4. 定期校验链接，标记停止维护项目

## 免责声明

本站仅提供导航与信息整理，不托管、不分发任何第三方软件。所有链接归原作者所有。Docker 命令为快速上手示例，部署前请根据自身环境调整端口、路径与环境变量。

## 投稿

点击站点右侧「提交工具」卡片，填写表单后会自动打开 GitHub Issue 编辑页，确认提交即可，站长审核后收录。

## License

[Apache-2.0](LICENSE) © ohalo
