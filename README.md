# Cosmic Singularity · FTC Team 8347

The website and editorial workspace for FTC Team 8347. Publish build stories, organize seasons and share resources without redeploying a frontend. A private roster and a separate public profile let a team keep its history without publishing every member’s details.

FTC 8347 官网与内容工作台。编辑可以发布工程故事、整理历届赛季、更新共享资料，无需重新部署前端。队员档案与公开简介分开管理，保留队史不等于公开每位队员的信息。

**[Reusable backend / 通用后端](apps/api) · [Portal service / 门户服务](apps/portal) · [Web clients / 前端](apps/web)**

[中文说明](#中文说明) · [OpenAPI 3.1](docs/backend/openapi.json) · [Configuration / 配置](apps/api/.env.example)

## Architecture / 架构入口

| Component / 组件 | Entry point / 入口 | Responsibility / 用途 |
| --- | --- | --- |
| [Core API / 通用后端](apps/api) | [Fastify application](apps/api/src/app.ts) · [Schema migrations](apps/api/migrations) | Identity, permissions, content revisions, publishing, files and private rosters. 账号权限、内容版本、发布、文件与队员档案，正式环境使用 PostgreSQL。 |
| [Portal / 轻量门户](apps/portal) | [HTTP](apps/portal/server.mjs) · [SQLite](apps/portal/store.mjs) | Website accounts, quick edits, forms and uploads. 管理网站账号、直接编辑、表单与上传，使用独立的 SQLite 数据库。 |
| [React clients / 前端](apps/web/src) | [Homepage](apps/web/src/landing.tsx) · [Workspace](apps/web/src/main.tsx) | Public site and editorial workspace. 访客官网和队员工作区分别构建。 |

For a custom frontend, start with the [API contract](docs/backend/openapi.json). Run `pnpm dev:api` after installation to try the API alone with a temporary local database. In combined mode the portal forwards `/api/v1` to the API. The [account bridge](apps/api/src/accounts/portal.ts) maps eligible portal sessions and roles to workspace access. Each service keeps its own content and invitations.

如果要另做前端，可直接对接 [API 契约](docs/backend/openapi.json)。安装依赖后运行 `pnpm dev:api`，即可用本机临时数据库单独试用通用后端。同站部署时，门户将 `/api/v1` 转给通用后端，[账号联动模块](apps/api/src/accounts/portal.ts) 把符合条件的网站登录会话和角色映射到工作区。两边的内容和邀请仍各自保存。

## Public portal / 公共站点

Publish team profiles, match results, robot comparisons, articles and downloadable engineering files. Each outreach event has a stable QR page for registration, videos and follow-up material. Visitors can try the belt geometry tool, export DXF outlines and submit a project idea. Staff can moderate messages, manage invitations and withdraw public content.

公开站点支持队员介绍、赛季与机器人对比、文章、工程资料、活动日历、课后资源和合作展示。访客可以扫码报名、在线试用皮筋工具并导出 DXF，还可以提出工程问题。管理员可以发出一次性邀请，分别授权编辑和收件。

Use Node.js 24.12+ and pnpm 11. Run the following in the repository root. Keep the first invitation private and open it after the portal starts.

使用 Node.js 24.12 以上版本和 pnpm 11。在仓库根目录运行以下命令。妥善保管首次开通链接，服务启动后打开链接创建管理员账号。

```sh
pnpm install --frozen-lockfile
pnpm portal:setup
pnpm portal
```

[Public portal / 访客站点](http://127.0.0.1:15174/) · [Manage / 网站管理](http://127.0.0.1:15174/manage)

- Edit the homepage for the team number, name, logo and background. Choose a season before adding robot versions, then link components to each version. Assign resources and videos to an event to populate its page. Navigation changes affect discoverability. Withdraw a record to remove public access.
- 在「首页口号与主图」设置队号、队名、队标和背景。添加赛季后选择所属赛季建立机器人版本，再为各版添加同名机构。发布视频或资料时选择对应活动，活动页会自动收录。调整导航仅改变入口，停止公开请使用「撤下」。
- The portal uses its own invitation accounts and SQLite store in `.data/portal`. Keep uploads and the database private. Only share approved content. Public messages require author consent and manual review. Inbox entries and public answers expire after 90 days. Merchandise is a showcase with inquiries.
- Click or tap the red mechanical ring, or focus it and press Enter to accelerate it. Pause and resume from the homepage. An uploaded cover or the system’s reduced motion setting replaces the animation with still artwork.
- Search the public site by keyword and section. Share a filtered resource list or a day on the calendar by copying its URL. Return from a detail page to the item you opened. Private team material stays in the authenticated workspace.
- Compare mechanisms within a season. When a published Intake, Transfer or Shooter entry has no engineering records, a labeled diagram explains the principle. Drag the right pulley or use the arrow keys to set the spacing, then download the two closed DXF outlines in millimeters. Press Escape to cancel a drag.
- Send each new member a private, single-use invitation. They can open it directly or paste it on the registration page. The portal signs them in after registration.
- Manage resource sections at `/manage?kind=resource`. Admins can rename and reorder sections, pin resources and move a whole section. Editors can assign new and unfiled resources. Public workspace entries appear under matching category or tag names.
- 点击或轻触首页机械环即可加速，也可以聚焦后按 Enter。使用暂停键可随时停住或继续播放。开启系统减动设置时显示静帧，上传自定义封面后优先展示原图。
- 站内搜索支持关键词与栏目组合筛选。可复制筛选后的资料列表或日历日期链接。打开详情再返回时，页面会定位到原条目。队内资料只向有队内权限的账号提供。
- 赛季页可对比各版机构。已发布的 Intake、Transfer、Shooter 暂无工程记录时，会显示标明用途的原理示意。皮筋工具支持拖动右轮或按方向键调整中心距，按 Esc 可取消本次拖动。导出的 DXF 含内外两条闭合轮廓，单位为毫米。
- 在「网站管理 → 账号与邀请」选择身份，单独分享一次性链接。收件人可以直接打开或在注册页粘贴链接。验证后刷新可继续，注册成功后自动登录。邀请未使用前请勿公开地址栏内容。
- 访问 `/manage?kind=resource` 管理门户资料。管理员可增删、排序和重命名分区，置顶、移动单条或整区资料。清空分区后才能删除，包括已撤下的资料。编辑可在发布时选择分区、给未分区的资料归类。资料页支持组合筛选和分享筛选后的地址。工作区公开资料按同名分类或标签显示，访问控制仍由工作区负责。
- 门户使用独立邀请账号与 SQLite 数据库，数据保存在 `.data/portal`。请保护数据库与附件，仅发布已获授权的资料。留言或问题须经提交者同意、队伍答复并审核后才能公开。来信与答复保留 90 天。周边栏目提供展示与咨询。
- If an update loses its response, select “核对结果” to read the latest records before trying again. This check sends no new edit or invitation.
- 若保存后网络中断，先点「核对结果」读取最新记录。核对只读取数据，避免重复发布或重复发出邀请。
- Run `pnpm test:portal` with Edge or Chrome to check registration, publishing and moderation. Local HTTP binds to loopback. Use HTTPS for public access.
- 运行 `pnpm test:portal` 测试发布、报名与审核流程。浏览器测试使用 Edge 或 Chrome。本地 HTTP 仅绑定回环地址，公开运行需启用 HTTPS。

### GitHub sign-in / 官网统一登录

On the combined HTTPS site, GitHub is the only sign-in method. First sign-in creates a visitor account with no team access. Website invitations grant the assigned portal role. Workspace invitations require administrator approval. Standalone local demos retain their own sign-in flows.

正式站点只接受 GitHub 授权。公开页面可匿名浏览。首次授权自动创建访客账号，访客可查看自己的账号详情，无法读取队内资料、内部档案或管理后台。身份由 GitHub 数字 ID 确定。每次授权更新用户名和公开姓名，头像从 GitHub 加载。网站不保存 GitHub 访问令牌。

在 `/manage?account` 打开「使用队伍邀请」，也可直接打开邀请链接。网站邀请由「网站管理 → 账号与邀请」签发，授权后获得指定角色。工作区邀请由 `/work/accounts` 签发，区分大小写，需管理员复核。已注册访客可用同一个 GitHub 账号接受邀请。请私下传递邀请码。

By default the portal and editorial service run independently. To combine them on one HTTPS origin, build with `pnpm build:landing` and `pnpm build:workspace`. Run the portal with TLS, `PORTAL_WORKSPACE=true`, `WORKSPACE_PORT=18347` and `WORKSPACE_WEB` pointing to the absolute path of `apps/web/dist/work`. Start the API on loopback with `PORT=18347`, `PORTAL_DATABASE` set to the initialized portal SQLite file and identical public HTTPS values for `API_ORIGIN` and `WEB_ORIGIN`. Use PostgreSQL and a durable revocation log in production. Keep both databases and uploads outside the web root.

默认两套应用独立运行。启用联动时，依次运行 `pnpm build:landing` 和 `pnpm build:workspace`。门户启用 TLS 和 `PORTAL_WORKSPACE=true`，将 `WORKSPACE_PORT` 设为 18347，`WORKSPACE_WEB` 指向 `apps/web/dist/work` 的绝对路径。API 仅在回环地址监听同一端口，`PORTAL_DATABASE` 指向门户已初始化的 SQLite 文件，`API_ORIGIN` 和 `WEB_ORIGIN` 都填公开的 HTTPS 源站地址。生产环境使用 PostgreSQL 和持久化撤销记录。数据库及原始附件必须放在公开目录之外。

Invite the first administrator through the portal. Manage local roles at `/manage`. Inbox staff have no editorial access. Members can read internal resources. Editors can publish directly in the portal and submit drafts in the workspace. Publishers review drafts and archivists maintain private records. Administrators can pause publication in `/work/accounts`. The two editors keep separate records. The portal lists approved public work through `/api/v1/public-index`. Configure GitHub OAuth before switching to combined HTTPS mode. Run `pnpm test:workspace` to check integration.

从门户邀请首位管理员，在 `/manage` 分配角色。收件员只处理来信，队员可读内部资料，编辑可直接更新门户或在工作区送审，审核发布员负责审核，档案员负责内部档案。管理员可在 `/work/accounts` 暂停发布。两套编辑器分别保存记录，门户通过 `/api/v1/public-index` 展示工作区已公开的内容。API 配置 `GITHUB_CLIENT_ID` 与 `GITHUB_CLIENT_SECRET`，回调为 `/api/v1/auth/github/callback`。旧站升级前确认管理员已绑定 GitHub。上线后旧密码登录和旧门户会话均不可用。运行 `pnpm test:workspace` 检查联动。


## Editorial API and client / 编辑系统与接口

- **Publish once, reuse across pages.** Assign a post to an event or season, then show it on the homepage and in relevant collections. Preview drafts, detect conflicting edits and restore an older revision without immediately replacing the live page.
- **Keep the roster private.** Record a member’s roles and contributions without creating a login. A public profile needs approval for its exact revision. Withdrawing that approval removes the profile from public listings and search.
- **Share the right version.** Publish files or HTTPS links with credits, terms of use, tags and an optional expiry. Resources default to team access. A stable download URL checks the current release and permissions on each request.
- **Change teams without changing authorship.** Sign in through GitHub OAuth or OpenID Connect. Bind multiple identities to one account, grant time-limited roles and revoke access without removing past work.

## Run the demo

Use **Node.js 24.12+** and **pnpm 11**. The demo uses an in-memory PGlite database with fictional data. No separate database or OAuth application is needed.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the [website](http://127.0.0.1:5173/). Choose 队员登录 → 管理者演示 to try the editor, then 我的账号 → 内容工作台.

Open the [API index](http://127.0.0.1:8347/) or try these GET requests:

| Endpoint | Result / 返回内容 |
| --- | --- |
| [`/api/v1/site`](http://127.0.0.1:8347/api/v1/site) | Navigation, categories and current season · 导航、分类与本季 |
| [`/api/v1/resolve?path=/`](http://127.0.0.1:8347/api/v1/resolve?path=/) | The homepage as ordered content blocks · 首页区块 |
| [`/api/v1/members`](http://127.0.0.1:8347/api/v1/members) | Approved public profiles · 获准公开的队员简介 |
| [`/api/v1/resources`](http://127.0.0.1:8347/api/v1/resources) | Public files and links · 公开资料 |
| [`/openapi.json`](http://127.0.0.1:8347/openapi.json) | API contract for the enabled modules · 已启用模块的接口契约 |

To try member access, send `POST /api/v1/auth/demo` with JSON `{"as":"member"}` and the `X-Site-Request: 1` header. Keep the returned cookie in the same client and request `GET /api/v1/team/resources`. The demo login is not registered in normal development or production. Keep the demo on loopback and use fictional data only. Stopping the process clears the database.

## Integrate and build

The API uses TypeScript, Fastify and Zod. Start with the [OpenAPI contract](docs/backend/openapi.json) to build a client without accessing the database. Browser clients should include cookies on authenticated requests. Non-browser clients without an `Origin` header must include `X-Site-Request: 1` on writes.

| Command | Purpose / 用途 |
| --- | --- |
| `pnpm verify` | Check formatting and types, compile and run tests · 格式、类型、构建和测试 |
| `pnpm openapi` | Regenerate the API contract · 重新生成接口契约 |
| `pnpm build` | Build the API and website · 构建前后端 |
| `pnpm start` | Start the configured persistent service · 启动已配置的持久服务 |
| `pnpm ops help` | List migration, export and recovery commands · 查看迁移、导出和恢复命令 |

For a persistent site, use the [configuration example](apps/api/.env.example) and supply real values outside version control. Register each provider’s callback as `{API_ORIGIN}/api/v1/auth/{provider}/callback`. Production requires HTTPS, PostgreSQL and durable storage for the revocation log. A standalone editorial service also requires GitHub OAuth, an independent OIDC provider and two initial administrators with distinct identity providers. Shared portal sign-in supports local invitations with an optional GitHub binding. Review file safety and usage rights before approval.

## 中文说明

### 使用场景

- **一篇文章，多处展示。** 将文章关联到活动或赛季，首页及对应列表自动收录。草稿可以预览和比较，遇到并发修改会提示冲突，恢复历史版本不会直接覆盖线上内容。
- **档案不等于公开资料。** 没有登录账号的校友也能入档。公开简介需要按稿件版本授权，撤销后从公开列表和搜索中移除。
- **资料更新不换链接。** 文件和外链均可标注作者、许可、版本及期限。资料默认为队内可见，下载时重新核对当前版本与访问权限。
- **换届不丢作品。** 通过 GitHub OAuth 或 OpenID Connect 登录，一个账号可绑定多个身份。设置角色和任期，离队时撤权，已有作品仍保留归属。

### 本机试用与正式运行

使用 Node.js 24.12 或更高版本及 pnpm 11。在仓库根目录依次运行 `pnpm install --frozen-lockfile`、`pnpm dev`，打开[官网](http://127.0.0.1:5173/)。右上角「队员登录 → 管理者演示」，再进「我的账号 → 内容工作台」。接口见 [API 入口](http://127.0.0.1:8347/)。演示使用内存数据库和虚构样例，无需额外配置。只在本机试用，不要录入真实资料，停止进程后数据清空。

要对比公开和队内资料，可在同一 HTTP 客户端向 `POST /api/v1/auth/demo` 发送 JSON `{"as":"member"}`，带上请求头 `X-Site-Request: 1`，保留返回的 Cookie，再请求 `GET /api/v1/team/resources`。普通开发与生产模式均不提供演示登录。

构建持久站点时，参考[配置样例](apps/api/.env.example)，不要提交真实配置。回调地址为 `{API_ORIGIN}/api/v1/auth/{provider}/callback`。正式运行需要 HTTPS、PostgreSQL 和持久化的撤销清单。独立运行编辑服务时还需要 GitHub OAuth、独立 OIDC 来源和两位使用不同身份来源的初始管理员。与门户共用登录时，可以使用网站邀请账号并按需绑定 GitHub。配置完成后依次运行 `pnpm build`、`pnpm start`。发布附件前请复核文件安全和使用许可。

### Website hosting / 前端托管

Serve `apps/web/dist` with an index.html fallback for frontend routes. Proxy `/api` to the API service without caching and set `WEB_ORIGIN` and `API_ORIGIN` to the public HTTPS origin. `pnpm start` only runs the API. Never publish the demo server.

构建后托管 `apps/web/dist`，前端路由回退至 `index.html`；优先将 `/api` 原样转发给 API 服务并关闭缓存。`WEB_ORIGIN` 和 `API_ORIGIN` 均设置为同一公开 HTTPS 源。`pnpm start` 仅启动 API，不要把演示服务暴露到公网。

Run `pnpm test:web` for an isolated browser smoke test with installed Edge (Windows) or Chrome (other platforms). 浏览器测试另起临时数据库和 15173 端口，不改动开发数据。

### FIRST 官方赛事数据

门户进程读取服务端环境变量 `FTC_USERNAME` 和 `FTC_TOKEN`。通过进程管理器的私密配置注入，勿使用 VITE 前缀。更新凭据后重启门户。首次启动在 `PORTAL_DATA` 中创建 `first.sqlite`，后台自动同步 [FIRST FTC API](https://ftc-api.firstinspires.org/v2.0/) 至本地快照。备份 SQLite 应使用在线备份或停机备份。

`GET /portal/first` 始终读取本地快照。默认显示当前参赛赛事、下一站或最近一站。按照赛事当地日期，比赛日每 10 秒同步赛程、官方比分和排名，赛前每 5 分钟检查。官方名单与淘汰赛联盟独立更新。站点没有访客时同步照常运行。请求失败会继续提供最近可用快照，页面显示上次同步时间。

`/matches?team=8347` 可直接查队号。接口的 `full` 参数附带场次、官方排名、淘汰联盟和本站实力分析，`search` 配合 `offset` 分页检索目录，`history` 返回队伍档案和已归档的逐站数据。可通过 `season` 和 `event` 选择赛季与赛事。后台分批归档当前及之前两个赛季的赛事，优先更新本队赛事与同赛区近期赛事，档案会显示归档进度。

实力指数使用已结束赛事的官方名次和联盟得分拟合的单队贡献。当前和上一赛季的估分分别在各自赛季内比较，当前赛季数据增加时，上一赛季的影响会降低。本站有效比分逐步更新实力，已公布对阵中的胜平负和剩余场次胜率会参与名次预估。奖励积分、官方同分细则和未公布对阵会影响实际排名。预估在后台使用已有快照计算，低样本队伍留空或标注样本较少。赛前注册顺位不会显示为官方名次，也不会计入历史战绩。

队内侦察在 `/matches?view=scout`。队员可从对阵表选择队伍和场次，保存单机估分、运行情况及观察备注。结果可按队伍浏览或导出 CSV。每位观察员可编辑自己的记录，队内记录由登录权限保护并存储在 `PORTAL_DATA/scouting.sqlite`，应纳入数据备份。

`/matches?view=schedule` 默认显示所选赛事的全部场次，`matches=ours`、`qual`、`playoff` 可指定范围。队伍档案按赛季汇总已出分的资格赛和淘汰赛，依 FIRST 赛事分类展示中国国赛、世锦赛及其他锦标赛成绩。晋级依据由独立后台任务同步 FIRST advancement 名单并落盘，分区名次和父赛事的晋级名单分别显示。

BIOBUZZ 中国资格赛公布淘汰赛联盟和国赛名额后，队伍档案会显示预计国赛资格顺位、剩余淘汰赛可能达到的区间、积分构成及官方晋级状态。淘汰赛阶段后端每 10 秒检查赛果、奖项和晋级数据，递补已从前站晋级的队伍。预测纳入已公布的评审奖项，后续奖项可能改变顺位。完整官方积分公布后使用官方积分排序。

「淘汰赛联盟」用分叉图显示 8347 联盟从下一场开始的胜负路线、可能对手和最终名次。官方赛果公布后，路径推进到下一场。各联盟卡片显示现有阵容和已确认赛况。

`/matches?view=simulate` 可从本站名单自选四队，也可以从对阵表带入红蓝双方。胜率在浏览器中即时计算，与后端资格赛预测使用同一概率模型。队伍缺少样本时概率会更接近五五开，双方各需至少一支有样本的队伍才能显示预测。队伍档案并列显示按实力的排序和结合赛程的预估名次，并汇总尚未出分、可估算场次的预计胜场。

世界排名使用 [FTCScout](https://ftcscout.org/) 的赛季 Quick Stats，显示队伍在该赛季的总分、自动、手动和终局 OPR 及其全球名次。赛事中心为本站参赛队分批同步，并在队伍档案中展示已取得的赛季数据。本站正式名次由 FIRST 提供。

运行 `node --test apps/portal/first.test.mjs apps/portal/practice.test.mjs` 可离线检查赛事快照、实力估算、练习赛和侦察权限。使用 `node scripts/first-backtest.mjs <快照文件> 2024,2025,2026` 可用本地 SQLite 快照或压缩 JSONL 导出回测胜率和排名预测。可追加旧版 `apps/portal` 目录作为对照。
