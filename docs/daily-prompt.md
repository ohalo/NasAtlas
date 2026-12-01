# NasAtlas 每日收录 · 独立运行提示词

本文件保存了 WorkBuddy 定时任务「NasAtlas 每日工具收录」的完整提示词原文，用于**脱离定时任务独立运行**（手动补跑、换机器跑、调试、迁移到别的调度器）。

提示词是自包含的：仓库路径、Python/CLI 路径、数据源、验证标准、标签白名单、提交与线上核对步骤、汇报格式全部写在里面，执行不依赖任何历史对话。

## 怎么独立跑

在 WorkBuddy 对话里直接说：

> 读取 `docs/daily-prompt.md`，按里面的提示词完整执行一次 NasAtlas 每日收录。

如果当前工作目录不是本仓库，用绝对路径：

> 读取 `/Users/halo123456/workspace/NasAtlas/docs/daily-prompt.md`，按里面的提示词完整执行一次 NasAtlas 每日收录。

同样的提示词也可以粘贴给任何具备文件读写、命令行和联网能力的 Agent 执行。

## 提示词原文

```text
执行 NasAtlas 网址导航站的每日工具收录，严格按用户级 skill `nasatlas-daily` 的 SKILL.md 与 references/workflow.md 最新流程执行（以这两份文档为准）。

固定环境（不要重新查找）：
- 本地仓库：/Users/halo123456/workspace/NasAtlas（github.com/ohalo/NasAtlas，main 分支）
- 线上站点：https://nasatlas.halo26812.eu.org/（Vercel 监听 main 推送自动构建，约 1-3 分钟）
- Python：/Users/halo123456/.workbuddy/binaries/python/envs/default/bin/python（已装 requests）
- CLI：/Users/halo123456/.workbuddy/skills/nasatlas-daily/scripts/nasatlas.py
- 数据源：data/parts/{nas,infra,dev}.json（8 个 section / 28 个 group），由 scripts/build.py 合并成 data/catalog.json
- 所有报告、备份、条目、证据文件放 ~/.workbuddy/skills/nasatlas-daily/state/
- 网络：所有命令前置 NO_PROXY='*' no_proxy='*'（本机 7890 系统代理会拦截请求并返回陈旧缓存，CLI 内 session 已设 trust_env=False，但 discover 仍建议前置）。GitHub stars 一律以 api.github.com 实探为准，第三方榜单数字不可信。
- 推送走 SSH remote（git@github.com:ohalo/NasAtlas.git），HTTPS 在本机代理下会 502。

执行步骤：
1. 运行 `status` 检查分支 / dirty / 条目数 / 板块分布。dirty 用文件哈希判断。若 dirty=true，先查明未提交改动来源，不要直接覆盖。不要手动 git pull。
2. 发现 10-15 个候选（保证淘汰后仍至少 3 条）：用 CLI 的 `discover`（GitHub Search API，topic:self-hosted / homelab / nas / docker + stars + 近期 push，自动排除站内已收录）配合 WebSearch 中英文各一次（带时间范围，必要时加定向检索找明确仓库/官网 URL）。资讯聚合页、日报文章、导航排行榜不是产品本体，不收录。
3. 用 `verify` 逐条验证：URL 规范化去重、HTTP 实探（状态码/title/meta）、GitHub REST API 元数据（存在性/stars/最近 push/归档）、NAS/自托管/开源工具主题相关性关键词、死链/域名停放。必须人工阅读每条 evidence，只采纳 verdict=pass；review 仅在给出明确复核理由时收录。GitHub 网页经代理 502 时以 api.github.com 为准；其它海外域名 ConnectTimeout/502/403/429 属本机网络策略，按「无法验证」处理，不收录也不判死链。
4. 从 pass 条目里选出至少 3 个真实、可访问、与本站主题相关的新条目（3 条只是最低要求、不是上限：合格候选多就全部收录，方向不重复；宁缺毋滥）。确因合格候选不足少于 3 条时允许少收，但必须说明「未达最低要求」及原因，绝不降标准硬凑。每条写 20-60 字中文一句话描述（是什么+主要用途，不夸大不编造），name 用官方名或 owner/repo，id 全局唯一（小写英文/数字/连字符）。**tags 只能从 scripts/validate.py 的 KNOWN_TAGS 白名单里选**（Docker部署/NAS必备/开源免费/国产/AI相关/轻量/企业级/自托管/进阶/影音/下载/相册/监控/网络/笔记/密码管理/学习资料/分布式/高性能/前端/后端/云原生），写白名单外的词会产生 warning。docker 命令只写确有官方镜像且语法正确的，不确定就省略。license 不确定就省略。
   **每条必须显式写 section 和 group**，按性质路由到最合适的既有分组（8 板块 28 组，见 SKILL.md 数据结构表；verify 报告的 suggested.route 给出建议但需人工复核，拿不准落最贴近的分组）。新工具优先补 NAS 自托管板块（本站核心特色），但不得为凑数把数据库/框架类硬塞进 NAS。生成 state/entries-YYYY-MM-DD.json。
5. `add --dry-run` 预演（确认 accepted/rejected），再 `add` 实际写入。add 会强制校验近 3 天 verify pass 记录、去重、id 唯一、section/group 合法，备份后写入并自动跑 build.py + validate.py 重建 catalog；任一失败自动回滚。检查返回 JSON 的 ok / accepted / rejected / build.out / validate.out，确保 0 errors 0 warnings。
6. `commit` 提交并推送（`--message "chore(daily): 收录 N 个工具 (YYYY-MM-DD)"`）。若 push 失败，报告「已提交未推送」并重试，不要重复执行 add。
7. `check-site --expect "<工具名1>" --expect "<工具名2>" ...` 核对线上。**注意站点是 JSON 动态渲染，工具名在 data/catalog.json 而非首页 HTML，check-site 已实现为核对 catalog.json**；判定命中看 name_hits 全 true 且 catalog_total 等于写入后条目数。Vercel 构建有延迟，未命中说明「待部署」，隔约 18 秒重试，不重复提交。

最后汇报：今日收录清单（名称/URL/归入的板块分组及判定理由/验证证据摘要：HTTP 状态、stars、主题关键词命中）、被淘汰候选及原因、当日是否达到最低 3 条、commit hash、推送结果、线上核对结果（catalog_total 与 name_hits）。低于 3 条时明确说明「未达最低要求」及原因。

硬约束：所有收录条目必须经过 verify pass；不改写其它配置、不删除或改动已有条目、不新增依赖；每天至少 3 条、上不封顶；宁缺毋滥；tags 必须在白名单内；推送失败保留现场报告「已构造未推送」，不要重复执行 add。
```

## 相关文件

| 文件 | 作用 |
| --- | --- |
| `~/.workbuddy/skills/nasatlas-daily/SKILL.md` | Skill 主文档，标准 SOP |
| `~/.workbuddy/skills/nasatlas-daily/references/workflow.md` | 字段规范、路由规则、故障排查 |
| `~/.workbuddy/skills/nasatlas-daily/scripts/nasatlas.py` | 六命令 CLI（status/discover/verify/add/commit/check-site） |
| `~/.workbuddy/skills/nasatlas-daily/references/automation-prompt.md` | 本提示词的 skill 侧副本 |

> **修改收录规则 / 提示词时，一律先改本文件（仓库副本是唯一权威源）**，提交后再依次同步到 `~/.workbuddy/skills/nasatlas-daily/references/automation-prompt.md` 和 automation 自身的 prompt。不要在 skill 副本或 automation 里先改。
