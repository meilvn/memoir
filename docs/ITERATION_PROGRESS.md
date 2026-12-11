# 家庭回忆录 · 迭代进展总览（Agent 交接手册）

> **用途**：本文件是「家庭回忆录（Family Memoir）」的**跨版本迭代进度权威账本**，供所有后续 AI Agent 与开发者在接手任务前第一时间读取，快速对齐已完成能力、最新代码基线、工程红线与下一阶段目标。
> **关联文档**：
> - V2 PRD：`docs/prd-v2-family-keepsake.md`
> - V3 PRD：`docs/prd-v3-immersive-keepsake.md`
> - 历史整改与延后优化项：`todo.md`

---

## 1. 当前状态速览（TL;DR）

| 字段 | 当前值 |
| :--- | :--- |
| **最新已完成阶段** | **V3-D**（SQLite 在线热备与健康巡检 + Electron 打包发布修复与启动迁移自检） |
| **最新主干提交** | V3-D（见最新提交，前序基线 `f4a7f44`） |
| **下一阶段任务** | 延后优化项（相册只读限时分享链接，见 `todo.md`） |
| **后续规划阶段** | 暂无新的 V3 阶段；如需新增请从 V3-E 起编号 |
| **最新数据库迁移** | `1797700000000-AddMilestonesAndFaces.ts`（V3-D 仅集中导出迁移，未新增表结构变更；后续新增迁移时间戳请递增至 `1797800000000+`） |
| **后端测试套件** | 12 个 Vitest 测试文件，60 项测试（`backend/test/*.spec.ts`，新增 `v3d-backup-health.spec.ts`） |
| **技术栈** | Frontend: Vue 3 + Vite + Pinia + SCSS + GSAP + tsparticles + Three.js + `@vladmandic/face-api`（全离线本地模型）；Backend: NestJS 12 + TypeORM + better-sqlite3；Desktop: Electron |

---

## 2. 工程红线与关键约束（Agent 必读）

在修改或新增任何代码前，请务必遵守以下项目约定：

1. **视觉与核心动画保护**
   - 保持全站「温暖档案馆（Editorial Memoir）」红陶土（`#C96F4A`）+ 暖纸/暖墨视觉体系。
   - **严禁破坏或简化** `frontend/src/views/LoginView.vue` 的 4 个眼球追踪互动角色与 `@tsparticles` 漂浮粒子背景；保留 `gsap` 与 `@tsparticles`。
2. **数据库与 TypeORM 规范**
   - SQLite 已在 `backend/src/app.module.ts` 与 `backend/data-source.ts` 开启 `journal_mode=WAL`、`busy_timeout=5000`、`foreign_keys=ON`。
   - 任何表结构变更**必须**提供幂等迁移（`backend/src/migrations/`），并将新实体同时注册到 `backend/src/app.module.ts` 和 `backend/data-source.ts`。
   - **关键避坑**：实体字段为 TypeScript 联合类型（如 `string | null`、`Date | null`）时，**必须**在 `@Column(...)` 中显式声明 `type: 'varchar'` / `type: 'datetime'` 等，否则 `better-sqlite3` 会报 `DataTypeNotSupportedError: Data type "Object"`。
3. **数据可见性与回收站隔离**
   - 所有面向用户的媒体查询（列表、统计、年报、足迹、搜索、时间线、放映室、纪念日/人物聚合等）均须过滤 `deleted_at IS NULL` 并复用 `applyVisibility(qb, 'm', user)`，严禁泄露回收站或他人家庭组数据。
4. **NestJS 路由声明顺序**
   - 静态路径（如 `trash`、`year-review`、`quick-search`、`places`、`batch-metadata`、`comments/:id`）必须声明在参数路由（如 `:id`、`:mediaId`）**之前**。
5. **仓库清洁约束**
   - 工作区存在用户个人未追踪文件 `design/insight-ai-tags.html`，**切勿** `git add .` 将其误提交，也不要提交 `backend/dist-db/` 等构建产物。
6. **测试与构建验收命令**（Windows PowerShell 5.1 环境请用 `;` 串联而非 `&&`）
   - 后端测试：`npm --prefix backend test`
   - 后端编译与迁移编译：`npm --prefix backend run build`、`npm --prefix backend run migration:build`
   - 前端构建：`npm --prefix frontend run build`
   - Electron 语法自检：`node --check electron/main.js`、`node --check electron/preload.js`、`node --check electron/static-server.js`
   - 桌面端发布自检：`npm run verify:desktop`（真实 Electron 拉起生产态后端，验空库建表/老库升级/健康检查）
   - 绿色目录版打包：`npm run dist:dir`（产物 `release/win-unpacked/`，不提交 Git）

---

## 3. 全版本迭代总表

| 版本 | 阶段 | 状态 | 提交哈希 | 核心主题 |
| :--- | :--- | :---: | :--- | :--- |
| **V1 精修** | Step 1–3 | ✅ 已完成 | `2653a49` / `5161af3` / `7bebd32` | 前端 P0 修复、顶栏重构与杂志风页头、胶囊面包屑、画廊 `KeepAlive`、并发上传与包体瘦身 |
| **V1 架构** | Stage A/B/C | ✅ 已完成 | `6f9cb35` / `1202192` | 全屏拖拽上传、小陶正向庆祝与贴边收起、三端「相纸与落日」图标统一、`album_media` 多对多迁移、孤儿文件定时清扫 |
| **V2** | Phase 1 | ✅ 已完成 | `8e2b87c` | V2 PRD + 30 天回收站（软删除/恢复/过期自动清理）、SHA-256 上传去重、无损 ZIP 打包导出 |
| **V2** | Phase 2 | ✅ 已完成 | `4745b3d` | 家庭 8 位邀请码与 `/join` 链接、照片「家人补充记忆」故事接龙留言、杂志风年度回忆报告 `/year-review` |
| **V2** | Phase 3 | ✅ 已完成 | `2ce0a9a` | 全站 `Ctrl/Cmd+K` 快速搜索与命令面板、家庭足迹坐标图与城市墙 `/places`、画廊 `place`/`year` 筛选 |
| **V2** | Phase 4 | ✅ 已完成 | `9830256` | Electron 图标同步、系统托盘常驻与右键菜单、每日「历史上的今天」原生通知、本地文件夹安全导入 IPC |
| **V3** | **V3-A** | ✅ 已完成 | `13dc4d9` | V3 PRD + 长辈大字版（关怀模式）、16:9 客厅电视放映室 `/slideshow`（含投屏指南）、多端深浅色视觉验收与修复 |
| **V3** | **V3-B** | ✅ 已完成 | `24d2e90` | 年度回忆报告与相册详情 `@media print` 杂志级 PDF 打印排版 + `usePrintBook` 高清预加载 |
| **V3** | **V3-C1** | ✅ 已完成 | `28cf4fe` | 上传 4 级自动日期兜底、单张与批量拍摄时间/城市补录、黑曜石鎏金 `Three.js` 3D 中国旅行地图 `/travel-map` 与城市专题页 `/travel-map/:city` |
| **V3** | **V3-C2** | ✅ 已完成 | `f4a7f44` | 家庭重要纪念日倒计时与照片自动聚合（`/milestones`）、全离线内置模型自动人脸识别聚类人物墙（`/people`、`/people/:id`） |
| **V3** | **V3-D** | ✅ 已完成 | 见最新提交 | SQLite 在线热备与健康巡检（管理员设置卡片）、统一 `DATA_DIR`、启动迁移自检 + 升级前保底快照、Electron 打包发布修复（本机静态服务 / 持久化密钥 / 空闲端口 / 自动迁移） |
| **后续优化** | Backlog | ⬜ 延后 | — | 相册只读限时分享链接（可选密码与有效期、免登录只读浏览页与范围签名校验，见 `todo.md`） |

---

## 4. 已完成迭代明细（代码级索引）

### V3-D：数据长久保障与 Electron 发布修复（2026-12-11）
- **统一数据目录**：
  - `backend/src/common/utils/data-dir.ts` 新增 `resolveDataDir()`（优先 `DATA_DIR`，回退 `process.cwd()`）；`main.ts` 静态资源、`media.service.ts`、`media.module.ts`、`tagging.service.ts`、`users.controller.ts`、`users.service.ts`、`orphan-cleanup.service.ts` 与备份服务全部收口，Web 端行为不变。
- **备份与健康巡检**：
  - `backend/src/common/maintenance/backup-health.service.ts`：`better-sqlite3` 在线 `db.backup()` 热备（临时文件 + 原子改名），按时间滚动保留最近 7 份；`auto` / `manual` / `pre-migrate` 三类来源；健康巡检覆盖 `PRAGMA integrity_check`、媒体/故事等计数、原图与缩略图缺失核对（最多 20 条样例）、磁盘账本与快照时效，输出「健康 / 需留意 / 异常」三档结论。
  - 管理员接口（`AdminController`，类级 `@Roles('ADMIN')`）：`GET /admin/maintenance/health`、`POST /admin/maintenance/backup`、`GET /admin/maintenance/backups`、`GET /admin/maintenance/backups/:filename`（文件名白名单防路径穿越）、`DELETE /admin/maintenance/backups/:filename`，写操作全部 `@AuditLog`。
  - 前端 `SettingsView.vue` 新增仅管理员可见的「数据健康与本地快照」卡片：健康总览、重新体检、立即热备、快照下载/删除、孤儿文件「预检 → 确认清理」两步、桌面端「打开数据文件夹」；`api/index.js` 新增 `maintenanceApi` 并优先使用 `window.electronAPI.apiBase`。
- **迁移与启动自检**：
  - `backend/src/migrations/index.ts` 集中导出 11 份幂等迁移，`app.module.ts` 与 `data-source.ts` 共用；`migrationsRun: false` 交由 `MigrationBootstrapService` 调度。
  - `MigrationBootstrapService`：生产或 `DB_AUTO_MIGRATE=true` 时检查待执行迁移；库里已有数据则先生成 `pre-migrate` 保底快照再升表，失败直接抛出让进程退出。
- **Electron 打包修复**：
  - `electron/static-server.js`：`127.0.0.1` 随机端口托管 `frontend/dist`，带 SPA 回退，解决 `file://` 下资源/路由/离线人脸模型加载失败；`main.js` 打包态改走本机地址，启动失败弹友好错误框。
  - `electron/backend.js`：`ELECTRON_RUN_AS_NODE=1`、系统空闲端口、`jwt.secret` 持久化、`DATA_DIR` 与 `CORS_ORIGIN` 注入；`preload.js` 同步暴露 `apiBase` / `dataDir` / `openDataFolder`。
  - `package.json` 移除自引用依赖，新增 `dist:dir`（绿色目录版）与 `verify:desktop`。
- **验证**：`backend/test/v3d-backup-health.spec.ts`（6 项：迁移幂等、在线热备与滚动清理、缺失文件识别、路径穿越防护、管理员隔离、老库升级保底）；`npm run verify:desktop` 全通过；`npm run dist:dir` 产出 `release/win-unpacked/`，隔离 userData 启动冒烟通过。

### V3-C2：家庭纪念日 & 全离线自动人脸识别聚类人物墙（2026-12-11）
- **数据库与迁移**：
  - `backend/src/migrations/1797700000000-AddMilestonesAndFaces.ts`：幂等创建 `family_milestones`、`people`、`media_faces` 表及索引，为 `media` 新增 `face_scanned_at` 增量扫描水位列。
  - 新增实体 `FamilyMilestone`、`Person`、`MediaFace`，均已注册至 `app.module.ts` 与 `data-source.ts`。
- **后端能力**：
  - `MilestonesModule`（`GET/POST/PATCH/DELETE /milestones`、`GET /milestones/:id/media`）：倒计时计算（兼容跨年与闰年 2 月 29 日）、同月日前后 ±3 天未删除照片自动聚合与家庭组权限校验。
  - `PeopleModule`（`GET /people`、`GET /people/unscanned`、`POST /people/scan/:mediaId`、`POST /people/merge`、`GET/PATCH/DELETE /people/:id`、`GET/POST/DELETE /people/media/:mediaId/...`）：128 维欧氏距离自动聚类归人（阈值 `< 0.52`）、增量均值特征更新、事务级人物合并、路人隐藏与背影/侧脸手动补标兜底。
  - `MediaService`：`findAll` 与 `exportZip` 支持 `personId` 筛选；`quickSearch` 支持按已命名出镜家人检索。
  - 测试：`backend/test/v3c2-milestones-people.spec.ts`（覆盖迁移幂等、纪念日闰年/窗口聚合/权限隔离、人脸自动聚类/增量扫描/合并/手动补标/画廊与快搜联动）。
- **前端与全离线人脸引擎**：
  - 依赖新增 `@vladmandic/face-api`（懒加载拆包）；6 个离线模型权重（`ssd_mobilenetv1` + `face_landmark_68_tiny` + `face_recognition`，约 12.1MB）内置于 `frontend/public/models/face/`，运行时 100% 离线零外网请求。
  - `frontend/src/composables/useFaceScanner.js`：离线模型懒加载、1024px 缩放提速、支持随时暂停/继续的分批增量扫描器，以及 `UploadView.vue` 上传后后台静默认人。
  - 新增 `PersonAvatar.vue`（归一化人脸框居中放大裁切头像）、`MilestonesView.vue`（`/milestones`）、`PeopleView.vue`（`/people`）、`PersonDetailView.vue`（`/people/:id`）；联动 `HomeView.vue`（即将到来的纪念日提示条）、`MediaDetailView.vue`（出镜家人胶囊与手动补标）、`GalleryView.vue`（`personId` 筛选）、`SlideshowView.vue`（支持按家人/纪念日电视放映）、`AppNavbar.vue`、`StatsView.vue`、`CommandPalette.vue`。

### V3-C1：3D 中国旅行地图 & 老照片日期地点补录（`28cf4fe`，2026-12-10）
- **后端能力**：
  - `backend/src/common/utils/media-date.ts`：上传 4 级自动日期兜底（EXIF → `ffprobe` 视频创建时间 → 微信/相机文件名时间戳 → 前端 `lastModified` → 当前时间）。
  - `backend/src/common/utils/china-cities.ts`：中国 34 省级行政区 100+ 城市离线坐标与省份归一字典。
  - `backend/src/media/dto/update-media-metadata.dto.ts` + `MediaController` / `MediaService`：新增 `PATCH /media/:id/metadata`（单张补录）与 `PATCH /media/batch-metadata`（批量补录，位于 `:id` 之前）；增强 `GET /media/places` 返回 `photoCount` / `videoCount` / `province` / `isChina`。
  - 演示种子：`backend/seed-travel-demo.js`（`npm --prefix backend run seed:travel`），9 座代表城市图文视频演示数据。
  - 测试：`backend/test/v3c1-travel-metadata.spec.ts`。
- **前端能力**：
  - 依赖新增 `three`；离线地图数据 `frontend/src/assets/geo/china.json` 与城市字典 `frontend/src/data/chinaCities.js`。
  - `frontend/src/components/ChinaMap3D.vue` + `frontend/src/views/TravelMapView.vue`（`/travel-map`）：黑曜石鎏金 3D 中国版图、已点亮省份抬升发光、贴地星点与拍立得实景浮标（支持纯标点切换与防遮挡错位）、流星航线、一键「重走旅途」飞行回放、黑金足迹数据卡。
  - `frontend/src/views/TravelCityView.vue`（`/travel-map/:city`）：城市图文视频专题页（全部/照片/视频筛选、正倒序、灯箱与视频直播）。
  - `frontend/src/components/MediaMetadataModal.vue`：接入 `MediaDetailView.vue` 与 `GalleryBatchBar.vue` / `GalleryView.vue`。

### V3-B：纪念册杂志级 PDF 打印排版（`24d2e90`，2026-12-10）
- `frontend/src/assets/styles/_print.scss`：A4 竖版边距、打印态暖白纸刊配色、强制重置深色/长辈字号、隐藏全部导航/挂件、显示刊头与刊尾落款。
- `frontend/src/composables/usePrintBook.js`：打印前预签 `s800` 高清图、解除 `loading="lazy"` 等待解码完成、临时设置语义化 `document.title` 便于另存 PDF。
- `YearReviewView.vue`（「打印 / PDF」三段式分章）与 `AlbumDetailView.vue`（「打印纪念册」防断页 2 列相纸网格）。

### V3-A：长辈友好模式 & 16:9 客厅电视放映室（`13dc4d9`，2026-12-10）
- 长辈大字版：`settings.js` 新增 `prefs.elderMode`（`html[data-elder="on"]`），`global.scss` 放大字号、增强双主题对比度、触控区 ≥ 44px；接入 `SettingsView.vue`、`AppNavbar.vue`、`CommandPalette.vue`。
- 电视放映室：`frontend/src/views/SlideshowView.vue`（`/slideshow`，`meta.fullscreen: true`），支持环境光高斯模糊背板、Ken Burns 微推镜、3 米可读故事字幕、3.5s 自动隐身 HUD、遥控器/键盘快捷键、Wake Lock 防息屏与内置「投屏指南」弹窗；在 `AlbumDetailView.vue`、`YearReviewView.vue`、`AppNavbar.vue`、`CommandPalette.vue` 挂载入口。
- 同步修复视觉验收问题：`TrashView` `s400` 预签与容错、深色模式 `.btn-secondary` 对比度、`PlacesView` 移动端标题折行。

### V2（Phase 1–4：`8e2b87c` → `4745b3d` → `2ce0a9a` → `9830256`）
- **Phase 1**：`1797500000000-AddMediaTrashAndHash.ts`、`TrashView.vue`（`/trash`）、30 天软删除/恢复/清空与 `OrphanCleanupService` 过期自动清扫、SHA-256 上传去重（409 `DUPLICATE_MEDIA`）、零依赖 `zip-builder.ts` + `POST /media/export`。测试：`phase1-safety.spec.ts`。
- **Phase 2**：`1797600000000-AddInvitesAndComments.ts`、`POST /families/me/invite` + `POST /families/join`、`JoinFamilyView.vue`（`/join`）、`MediaComment` 实体与 `/notes/:mediaId/comments`、`GET /media/year-review` + `YearReviewView.vue`（`/year-review`）。测试：`phase2-family.spec.ts`。
- **Phase 3**：`GET /media/quick-search` + `CommandPalette.vue`（`Ctrl/Cmd+K`）、`GET /media/places` + `PlacesView.vue`（`/places`）、`GalleryView.vue` 支持 `place`/`year` URL 筛选。测试：`phase3-discovery.spec.ts`。
- **Phase 4**：`electron/assets/icon.{ico,png}` 同步统一图标；`electron/main.js` & `preload.js` 扩展 `window.electronAPI`（系统托盘、关闭最小化到托盘、每日一次「历史上的今天」原生通知、目录白名单校验的本地文件夹批量导入 IPC）；联动 `App.vue`、`SettingsView.vue`、`UploadView.vue`。

---

## 5. 当前前端核心路由清单

| 路由 | 视图 | 说明 |
| :--- | :--- | :--- |
| `/` | `HomeView.vue` | 首页（未登录为 `GuestHome`，登录后含轮播、时光之旅、历史上的今天/今日拾忆、故事墙） |
| `/gallery` | `GalleryView.vue` | 回忆画廊（`KeepAlive`，支持关键词/标签/AI 标签/地点/年月/类型/珍藏筛选、全屏拖拽上传、批量补录与 ZIP 导出） |
| `/albums`、`/albums/:id` | `AlbumsView.vue`、`AlbumDetailView.vue` | 相册列表与详情（多对多归属、灯箱、电视放映、ZIP 导出、打印纪念册） |
| `/media/:id` | `MediaDetailView.vue` | 媒体详情（故事编辑、家人接龙留言、时间/地点补录、AI 重打标、软删除） |
| `/stories` | `StoriesView.vue` | 回忆故事集 |
| `/timeline` | `TimelineView.vue` | 按年懒加载时间线 |
| `/stats` | `StatsView.vue` | 回忆洞察（含年度报告与足迹入口） |
| `/year-review` | `YearReviewView.vue` | 杂志风年度回忆报告（含 PDF 打印与电视放映） |
| `/places` | `PlacesView.vue` | 2D 家庭足迹与城市墙 |
| `/travel-map`、`/travel-map/:city` | `TravelMapView.vue`、`TravelCityView.vue` | 3D 黑曜石鎏金中国旅行地图与城市图文视频专题页 |
| `/milestones` | `MilestonesView.vue` | 家庭重要纪念日倒计时与历年同日照片自动聚合 |
| `/people`、`/people/:id` | `PeopleView.vue`、`PersonDetailView.vue` | 全离线自动人脸识别人物墙、一键命名/合并与单人回忆相册 |
| `/slideshow` | `SlideshowView.vue` | 16:9 全屏客厅电视放映室 |
| `/upload` | `UploadView.vue` | 3 并发队列上传（可选归入相册；Electron 端支持本地文件夹导入） |
| `/trash` | `TrashView.vue` | 30 天回收站 |
| `/join` | `JoinFamilyView.vue` | 邀请码加入家庭组 |
| `/settings` | `SettingsView.vue` | 个人资料、家庭组邀请码、长辈模式、外观、数据备份、Electron 桌面端偏好 |
| `/admin/{users,families,logs}` | `admin/*` | 管理员后台 |

---

## 6. 下一阶段任务指引：**延后优化项（V3-E 候选）**

V3-D 已完成，当前无强制排期的新阶段。后续如需继续迭代，从下列候选中选择并编号为 V3-E：

1. **相册只读限时分享链接**（见 `todo.md`）
   - 为单个相册生成带访问密码与有效期的只读链接；后端按范围签名校验，免登录只读浏览页不得访问未授权媒体；到期自动失效。
2. **桌面端增量体验**
   - 系统级开机自启、全局快捷键唤起、外部照片拖拽直接导入等（需在 `electron/` 内新增安全 IPC 并保持白名单校验）。
3. **继续沿用 V3-D 的工程约束**
   - 任何落盘路径必须走 `resolveDataDir()`；新增表结构必须提供幂等迁移并在 `src/migrations/index.ts` 导出；桌面端改动后必须跑 `npm run verify:desktop` 与 `npm run dist:dir` 冒烟。

---

## 7. Agent 更新规范

每完成一个新阶段并推送至 GitHub 后，请按顺序更新本文件：
1. 更新 **第 1 节（当前状态速览）** 的最新阶段、提交哈希、下一阶段、最新迁移与测试计数；
2. 将 **第 3 节（全版本迭代总表）** 对应阶段状态改为 `✅ 已完成` 并填上提交哈希；
3. 在 **第 4 节** 顶部追加该阶段的「代码级索引」（关键文件路径、迁移、API、前端路由、测试文件）；
4. 将 **第 6 节** 替换为新的下一阶段任务指引。
