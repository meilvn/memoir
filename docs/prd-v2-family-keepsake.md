# 家庭回忆录 V2 产品需求文档（PRD）

> **目标**：让「家庭回忆录」从一款好用的个人相册工具，升级为家人敢把一辈子照片存进来、愿意反复打开、共同记录的**家庭传家宝**。
> **设计原则**：延续「温暖档案馆（Editorial Memoir）」红陶土 + 暖纸/暖墨视觉体系；保留登录页 4 个互动小角色、首页拍立得轮播与小陶陪伴；所有数据库变更使用幂等迁移，确保历史数据零丢失。

---

## 阶段总览与交付节奏

| 阶段 | 主题 | 核心交付 | 验收与推送 |
| :--- | :--- | :--- | :--- |
| **Phase 1** | 数据安全感底座 | 回收站（软删除 + 30 天自动清理）、SHA-256 上传去重、ZIP 一键导出备份（含故事 Markdown） | 后端 Vitest + 编译 + 迁移编译 + 前端构建 + 浏览器实测 → 推送 GitHub |
| **Phase 2** | 记忆仪式感与家庭共创 | 家庭一次性邀请码/链接、照片家人接龙留言、年度回忆报告（家庭年鉴） | 后端 Vitest + 编译 + 迁移编译 + 前端构建 + 浏览器实测 → 推送 GitHub |
| **Phase 3** | 更聪明的「找回忆」 | 全站 `Ctrl/Cmd + K` 快捷搜索与命令面板、家庭足迹/城市回忆视图（`/places`） | 后端 Vitest + 编译 + 前端构建 + 浏览器实测 → 推送 GitHub |
| **Phase 4** | Electron 桌面端原生体验 | 图标三端同步、系统托盘常驻、往年今日桌面通知、本地文件夹快捷导入 IPC | Electron 模块自检 + 前后端构建 + 回归测试 → 推送 GitHub |

---

## Phase 1：数据安全感底座

### 1.1 回收站（软删除 + 30 天反悔期）
- **用户痛点**：误删珍贵家庭老照片不可挽回，导致用户不敢放手整理。
- **数据模型**：
  - `media` 表新增 `deleted_at`（`datetime`, nullable）及索引 `IDX_media_deleted_at`。
  - 默认所有列表、时间线、统计、随机轮播、历史上的今天、详情、相册统计均过滤 `deleted_at IS NULL`。
- **API 设计**：
  - `DELETE /media/:id`：改为软删除（写入 `deleted_at = NOW()`），不删磁盘文件，返回 `{ message, softDeleted: true, retentionDays: 30 }`。
  - `GET /media/trash`：分页返回当前用户可管理的已删除媒体（附 `daysLeft` 剩余保留天数）。
  - `POST /media/:id/restore`：将 `deleted_at` 置空恢复，原相册归属与备注自动保留。
  - `DELETE /media/:id/permanent`：彻底删库并清理磁盘原图 + 四档缩略图。
  - `DELETE /media/trash`：一键清空当前用户回收站。
- **定时清理联动**：
  - `OrphanCleanupService.sweep()` 在扫描孤儿文件前，先彻底清理 `deleted_at < NOW() - 30 天` 的过期媒体记录及磁盘文件；未过期的回收站媒体依然计入「合法引用集」，不会被孤儿清扫误删。
- **前端体验**：
  - 新增 `/trash` 回收站页面，头像下拉菜单与移动端抽屉新增「回收站」入口。
  - 展示每张照片的剩余恢复天数，支持单张「恢复 / 彻底删除」与「清空回收站」（二次确认）。
  - 画廊与详情页删除成功 Toast 更新为「已移入回收站，30 天内可恢复」。

### 1.2 上传重复检测（SHA-256）
- **用户痛点**：家人把微信群里的合照反复上传，导致画廊满屏重复图。
- **数据模型**：`media` 表新增 `content_hash`（`varchar(64)`, nullable）及索引 `IDX_media_content_hash`。
- **后端逻辑**：
  - 上传处理阶段计算文件 SHA-256；在同一家庭组/本人未删除媒体中查重（`deleted_at IS NULL`）。
  - 命中重复且未携带 `?force=true` 时，立即清理临时文件并返回 `409 Conflict`（结构化返回 `code: 'DUPLICATE_MEDIA'`、`existingId`、`filename`）。
- **前端体验**：
  - `UploadView` 与画廊/相册拖拽上传识别重复响应，标记「已存在（跳过）」并汇总提示，不打断同批其他照片上传。

### 1.3 一键打包导出 ZIP（数据可携性）
- **用户痛点**：担心照片锁死在系统里，且画廊批量下载多张照片容易被浏览器拦截。
- **后端实现**：
  - 实现轻量零压缩（ZIP Store，无损原图且 CPU 极低、UTF-8 文件名标记）打包工具 `ZipBuilder`。
  - 新增 `POST /media/export`：支持传 `{ mediaIds?: string[], albumId?: string }`（均空时导出当前用户可见的全部回忆），打包为 `YYYY/MM/原文件名` + `stories.md`（可读故事集）+ `metadata.json`，以 `application/zip` 附件流返回。
- **前端体验**：
  - 画廊批量操作栏下载按钮改为一键 ZIP 打包下载；
  - 相册详情页新增「导出 ZIP」按钮；
  - 设置页新增「数据备份：导出我的全部回忆（ZIP）」入口。

---

## Phase 2：记忆仪式感与家庭共创

### 2.1 家庭邀请码与邀请链接
- **用户痛点**：新家人注册后需管理员进后台手动拉入家庭组，上手门槛太高。
- **数据模型**：`families` 表新增 `invite_code`（`varchar(16)`, unique, nullable）与 `invite_expires_at`（`datetime`, nullable）。
- **API 设计**：
  - `POST /families/me/invite`（OWNER / ADMIN）：生成或刷新 8 位易读邀请码（7 天有效），返回 `{ inviteCode, inviteExpiresAt }`。
  - `POST /families/join`（任意已登录用户）：凭 `{ code }` 校验有效期并加入对应家庭组（已有家庭组则返回清晰冲突提示），自动更新 `users.current_family_id`。
- **前端体验**：
  - 设置页「家庭组」区域：已入组（群主/管理员）可一键生成并复制邀请码或 `/join?code=XXXX` 链接；未入组可直接输入邀请码加入。
  - 新增 `/join` 快捷落地页，打开邀请链接即可确认加入；`FamilyStatusBar` 引导文案直达入组。

### 2.2 家人故事接龙（多媒体补充留言）
- **用户痛点**：一张老照片背后往往有多位家人的共同记忆，单条备注不够表达。
- **数据模型**：新增 `media_comments` 表（`id`, `media_id` FK CASCADE, `user_id` FK CASCADE, `content`, `created_at`）。
- **API 设计**：
  - `GET /notes/:mediaId/comments`：按时间正序返回该照片的家人留言（附带作者昵称与头像）。
  - `POST /notes/:mediaId/comments`：校验媒体可见性后发表补充记忆（1~500 字）。
  - `DELETE /notes/comments/:id`：作者本人或管理员可删除。
- **前端体验**：
  - `MediaDetailView` 在「回忆备注」下方新增温暖手账风「家人补充记忆」区块，支持随时写一句接龙，提交成功后触发小陶庆祝。

### 2.3 年度回忆报告（家庭年鉴 `/year-review`）
- **用户痛点**：缺乏年度级的仪式感回顾，用户节假日想回看一整年时需要手动翻找。
- **API 设计**：`GET /media/year-review?year=YYYY` 返回可选年份列表、当年照片/视频/珍藏/故事数、最活跃月份、热门 AI 标签与场景、精选故事（最多 4 条）与高光照片九宫格（最多 9 张）。
- **前端体验**：
  - 新增 `/year-review` 杂志风年度报告页（支持顶部年份胶囊切换、灯箱浏览高光照片、直达对应故事），在首页与洞察页提供自然入口。

---

## Phase 3：更聪明的「找回忆」

### 3.1 全站 `Ctrl/Cmd + K` 快捷搜索面板
- **API 设计**：`GET /media/quick-search?q=...` 单次并发检索照片、相册、故事与地点，每类返回 Top 5 命中。
- **前端体验**：
  - 全局 `CommandPalette.vue`：任意页面按 `Ctrl+K` / `Cmd+K`（或点击顶栏精巧搜索按钮）唤起；
  - 空输入时展示常用快捷指令（上传回忆、切换深浅模式、年度回忆报告、家庭足迹、回收站）；
  - 输入关键词 220ms 防抖实时展示分组结果，支持 `↑` / `↓` 键盘选择与 `Enter` 跳转。

### 3.2 家庭足迹 / 城市回忆视图（`/places`）
- **API 设计**：`GET /media/places` 聚合 `media.location`（`country / city / lat / lon`），返回每个城市的照片数、最新封面、坐标与时间跨度。
- **前端体验**：
  - 新增 `/places` 足迹页：顶部为暖纸风极简坐标星图（有经纬度时可视化展示足迹点），下方为城市回忆卡片墙；点击城市直达 `/gallery?place=<城市名>`；
  - 补齐 `GalleryView` 对 `place` URL 参数与清除提示条的完整支持；洞察页增加前往足迹页入口。

---

## Phase 4：Electron 桌面端原生体验打磨
- **图标同步**：将定稿的「相纸与落日」同步至 `electron/assets/icon.ico` 与 `electron/assets/icon.png`。
- **系统托盘常驻**：`electron/main.js` 增加 `Tray` 图标与右键菜单（显示窗口、查看历史上的今天、前往上传、退出应用），支持关闭窗口最小化到托盘（可配置）。
- **往年今日桌面提醒**：应用就绪后静默查询 `/media/on-this-day`，若往年今天有珍藏照片，弹出原生 `Notification` 温馨提醒，点击直接唤起窗口并定位首页。
- **本地文件夹一键导入 IPC**：通过 `preload.js` 扩展安全 `window.electronAPI` 桥接（选择本地文件夹并按目录白名单安全读取媒体文件 + 托盘与每日通知偏好持久化），设置页在 Electron 环境下自动显现「桌面端体验」设置卡片，上传页自动提供「选择本地文件夹批量导入」入口。
