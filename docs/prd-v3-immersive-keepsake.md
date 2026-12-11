# 家庭回忆录 V3 产品需求文档（PRD）

> **愿景**：在 V2 完成「数据安全感、家庭共创、智能检索、桌面端常驻」的基础上，V3 聚焦**全年龄段可访问性（长辈友好）、客厅大屏团聚仪式感（电视放映室）、外部分享与纪念册冲印、家庭纪念日与人物维度整理**，让家中从长辈到孩子都能毫无门槛地重温家庭故事。
> **设计原则**：延续「温暖档案馆（Editorial Memoir）」红陶土 + 暖纸/暖墨视觉体系；绝不改动登录页 4 个互动小角色与 `@tsparticles` 粒子动画；新增模式（长辈模式、放映室）保持零侵入、可随时一键切换。

---

## 阶段总览

| 阶段 | 主题 | 核心交付 | 验收与推送 |
| :--- | :--- | :--- | :--- |
| **V3-A（已完成）** | 长辈友好模式 & 客厅电视放映室 + 全站视觉验收 | 长辈大字版/高对比度开关、`/slideshow` 16:9 电视沉浸放映室（环境光模糊背板 + 故事字幕 + 遥控器/键盘控制 + 防息屏 + 投屏指南）、V2+V3-A 全站多端深浅色视觉验收与细节精修 | 前端构建 + 后端回归测试 + 桌面/移动深浅色真实渲染验收 → 推送 GitHub |
| **V3-B（已完成）** | 纪念册杂志级 PDF 打印排版 | 年度回忆报告与相册详情 `@media print` 杂志级 PDF 打印排版（高清预加载、防断页、暖纸高对比刊头刊尾；*相册只读限时分享延后至后续优化项*） | 前端构建 + 后端回归 + 打印媒体预览验收 → 推送 GitHub |
| **V3-C1（已完成）** | 3D 中国旅行地图 & 老照片日期地点补录 | 上传 4 级自动日期兜底（EXIF/视频/微信文件名时间戳/`lastModified`）、单张与批量拍摄日期/城市补录（含中国 100+ 城市离线坐标库）、黑曜石鎏金 `Three.js` 3D 中国旅行地图（`/travel-map`，含实景拍立得牵引浮标、贴地坐标钉、流星航线、重走旅途飞行回放、黑金足迹卡）与城市图文视频页（`/travel-map/:city`） | 后端 Vitest + 编译 + 前端构建 + 浏览器 3D 地图与城市图文视频实测 → 提交推送 |
| **V3-C2（已完成）** | 家庭纪念日与全离线自动人脸识别人物墙 | 家庭重要纪念日倒计时与历年同日照片自动聚合（`/milestones`）、基于本地内置模型的全离线人脸识别/自动聚类人物墙（`/people`、`/people/:id`）与按人物检索 | 后端迁移 + Vitest + 前端构建 → 推送 GitHub |
| **V3-D** | 工程化发布与数据长久保障 | Electron 安装包构建与启动迁移自检、SQLite 本地快照备份与健康度巡检 | 全量回归 + 打包自检 → 推送 GitHub |

---

## V3-A 详细设计（本阶段实施）

### 1. 长辈大字版 / 极简关怀模式（Elder-Friendly Mode）

- **用户痛点**：父母和长辈在电脑或手机上浏览时，常规 13–14px 辅助文字偏小、对比度偏柔、图标按钮不易点中。
- **状态管理**：
  - 在 `useSettingsStore` 的 `prefs` 中新增 `elderMode: false`（持久化于 `memoir-prefs`）。
  - 开启时在根节点挂载 `html[data-elder="on"]`，退出页面或刷新自动保持。
- **视觉与交互增强**：
  - 根字号提升（桌面 `18px` / 移动 `17px`），行高放宽至 `1.75`。
  - 浅色与深色两套主题同步强化 `--text-secondary` 与 `--text-muted` 对比度，确保说明文字、日期、故事清晰锐利。
  - 交互按钮与导航触控区最小高度 `44px`，增大表单输入框字号与间距。
  - 自动收敛非核心装饰性英文眉标（`.eyebrow`）与键盘快捷键脚标，减少视觉干扰。
- **快捷入口**：
  - `SettingsView` 新增「长辈大字版」开关卡片；
  - `AppNavbar` 头像下拉菜单与 `CommandPalette`（`Ctrl/Cmd+K`）提供一键切换。

### 2. 客厅照片墙 / 电视放映室（`/slideshow`）

- **使用场景**：过年家庭聚会、生日晚餐或日常客厅陪伴，将精选家庭回忆以影院级画报风格在电视/大屏上全屏自动播放。
- **路由与沉浸画布**：
  - 新增路由 `/slideshow`（`meta: { requiresAuth: true, fullscreen: true }`）。
  - `App.vue` 识别 `route.meta.fullscreen` 自动隐藏顶栏、状态条、面包屑、页脚与小陶悬浮挂件，提供纯净 `100vw × 100vh` 画布。
- **播放源与参数**：
  - 支持 `?source=favorites | all | album | year | otd`，配套 `?albumId=...`、`?year=...`、`?shuffle=1`、`?interval=8`。
  - 若默认「珍藏精选」为空，自动平滑降级为「全部照片」，保证打开即有画面。
  - 播放界面内可直接切换播放源、切换顺序/随机模式、调整切图速度（5s / 8s / 12s / 20s）。
- **电视级视觉与遥控交互**：
  - **环境光模糊背板（Ambient Backdrop）**：底层渲染当前照片的低透明度高斯模糊放大图，让竖屏手机照片在 16:9 电视上也能自然融合，彻底消除生硬黑边。
  - **柔和动效**：淡入淡出切图 + 轻缓 Ken Burns 微推镜（尊重 `prefers-reduced-motion` 与关闭动画偏好）。
  - **远距可读字幕**：左下角半透明暖墨渐层承载大号衬线日期、拍摄城市胶囊、对应故事/场景摘要（按需懒加载当前照片故事并内存缓存）。
  - **自动隐身控栏（Auto-hide HUD）**：3.5 秒无鼠标或按键操作自动淡出顶底控栏与鼠标指针，移动鼠标或按键即刻唤醒。
  - **电视遥控器 & 键盘友好**：`← / →` 切图、`Space / Enter` 暂停继续、`F` 进入/退出全屏、`Esc` 退出放映室。
  - **防息屏（Wake Lock API）**：播放期间自动调用 `navigator.wakeLock.request('screen')`，暂停或离开页面时释放。
  - **内置「电视投屏指引」弹窗**：一键复制当前放映室局域网链接，清晰说明「电视浏览器直连」「手机/电脑无线投屏（AirPlay / 投屏）」「HDMI 有线连接」三种方式。
- **全站自然入口**：
  - `AlbumDetailView` 头部「电视放映」按钮（直接放映当前相册）；
  - `YearReviewView` 头部「放映这一年」按钮（直接放映所选年份）；
  - `AppNavbar` 头像下拉菜单与 `CommandPalette`（`Ctrl/Cmd+K`）全局入口。

### 3. 全站 V2 + V3-A 多端视觉验收与精修

- 在桌面端（1280px）与移动端（375px）的浅色暖纸 / 深色暖墨双主题下，实测核查：
  - `/year-review`（年度回忆报告）
  - `/places`（家庭足迹坐标星图与城市墙）
  - `/trash`（回收站）
  - `/slideshow`（家庭放映室 + 投屏指引弹窗）
  - `CommandPalette`（`Ctrl+K` 搜索面板）与长辈大字模式（`data-elder="on"`）
- 排查并修复任何溢出、裁切、对比度不足或交互细节问题后推送 GitHub。

---

## V3-B 详细设计（纪念册冲印 / 杂志级 PDF 打印排版）

> 注：原 V3-B 规划中的「相册只读限时分享链接（可选密码与有效期）」已归入后续优化项（见 `todo.md`），本阶段专注杂志级 PDF 打印排版。

### 1. 全局打印底座（`_print.scss`）
- 纸张统一为 A4 竖版（`14mm / 14mm / 16mm / 14mm` 页边距），打印态强制回落为暖白纸质刊物配色并重置根字号，避免深色暖墨模式耗墨或长辈大字模式破坏分页。
- 开启 `print-color-adjust: exact`，保留月度柱状图、红陶土点缀色与胶囊标签色彩。
- 彻底隐藏导航栏、家庭提示条、面包屑、页脚、小陶悬浮挂件、搜索面板、Toast、弹窗与交互按钮，显示打印专用刊头（`.print-masthead`）与刊尾落款（`.print-colophon`）。

### 2. 打印前高清准备（`usePrintBook.js`）
- 点击打印按钮时自动预签 `s800` 高清缩略图（缺失时回退）、解除 `loading="lazy"` 并等待图片解码就绪，防止长相册后半页打印空白。
- 打印期间临时将 `document.title` 设为对应中文纪念册名，浏览器「另存为 PDF」自动获得语义化文件名，打印结束后自动复原。

### 3. 页面杂志排版
- **年度回忆报告（`/year-review`）**：新增「打印 / PDF」入口；按「第 1 页封面综述 + 月度柱状图 + 关键词足迹 → 第 2 页 3×3 九宫格高光 → 第 3 页 2 列完整故事（解除 3 行省略号截断）+ 刊尾落款」三段式分章排版。
- **相册详情页（`/albums/:id`）**：新增「打印纪念册」入口；打印态由 3 列瀑布流切换为防断页 2 列相纸网格（`4:3` 暖米相纸盒内 `object-fit: contain` 不裁切人物构图），附相册时间跨度封面头、每张图底部拍摄日期/城市/珍藏/视频图注与刊尾落款。

---

## V3-C1 详细设计（3D 中国旅行地图 & 老照片日期地点补录）

### 1. 老照片 / 微信转发图日期自动兜底与手动/批量补录
- **上传 4 级自动日期兜底**（`backend/src/common/utils/media-date.ts` + `MediaService#doUpload`）：
  1. 照片 EXIF 拍摄时间（`dateTimeOriginal` / `createDate` / `modifyDate`）；
  2. 视频 `ffprobe` 的 `creation_time` 元数据；
  3. 文件名日期与微信时间戳（如 `微信图片_YYYYMMDDHHmmss`、`mmexport<13位毫秒>`、`wx_camera_<13位毫秒>`、`IMG_YYYYMMDD_HHmmss`）；
  4. 前端上传透传的 `file.lastModified` 本地修改时间；
  5. 兜底回落至当前上传时间。
- **中国 100+ 城市离线坐标字典**（`backend/src/common/utils/china-cities.ts` + `frontend/src/data/chinaCities.js`）：
  - 覆盖全国 34 个省级行政区的主要城市与热门旅行目的地，自动归一城市后缀（如「北京市」→「北京」）并匹配经纬度与省份，无需联网反查即可点亮 3D 地图。
- **单张与批量补录接口与交互**：
  - 后端新增 `PATCH /media/:id/metadata` 与 `PATCH /media/batch-metadata`（校验修改权限；更新 `takenAt` 时自动同步重算 `year / month / day`，不动磁盘路径；更新城市时自动补全经纬度与国家）；
  - 增强 `GET /media/places` 返回 `photoCount`、`videoCount`、`province`、`isChina` 并按归一城市名聚合；
  - 前端新增通用弹窗 `MediaMetadataModal.vue`，接入详情页（`MediaDetailView.vue` 地点胶囊与「补录/修正时间/地点」入口）及画廊多选工具栏（`GalleryBatchBar.vue`「补录时间/地点」）。

### 2. 黑曜石鎏金 3D 中国旅行地图（`/travel-map`）
- **视觉定位**：「方案 3 黑曜石鎏金 3D 版图 + 方案 2 实景照片与飞行回放 + 高德风贴地锚点」融合风格，与全站红陶土/暖墨体系协调统一。
- **离线 3D 渲染底座**（`ChinaMap3D.vue` + `frontend/src/assets/geo/china.json`）：
  - 基于 `Three.js` 挤出式立体中国地图 + 96KB 离线标准中国 35 行政区轮廓（含台湾、海南及南海诸岛），无外部地图 Key 依赖，桌面端离线可用；
  - 深暖黑曜石星空舞台 + 底部缓缓旋转的鎏金罗盘刻度圈 + 省份表面程序化等高线暗纹；
  - 未到访省份呈哑光深墨浮雕，已点亮省份**整体向上浮高一层并泛出红陶鎏金暖光 + 细金发光省界**。
- **贴地城市锚点与防遮挡牵引线**：
  - 摒弃浮空棱镜与粗光柱，改为紧贴地表的金属底座环 + 暖金亮星圆顶 + 克制单圈呼吸细金涟漪；
  - **实景照模式（默认）**：每座城市上方悬浮白边实景拍立得封面卡（含视频角标与数量），并通过纤细 SVG 鎏金牵引线牢牢锚在地表真实星点上，邻近城市（如上海/杭州）自动错位防遮挡；
  - **纯标点模式**：右上角一键切换为高德风贴地指针胶囊，邻近错位时自动切换牵引线，无重叠。
- **动态交互与仪式感**：
  - **流星航线**：按时间先后以 3D 金色抛物线连接城市，动态光珠拖尾沿线飞行；
  - **重走旅途（一键飞行回放）**：点击后 3D 镜头按年份顺序自动一站站飞越去过的城市，底部弹出电影感进度卡片，支持上下站切换与直达该城；
  - **黑金足迹数据卡**：左下角毛玻璃卡片实时展示点亮省份环形进度、点亮城市数、估算旅行总里程与图文视频总数；
  - **点击俯冲跳转**：点击任意城市标点先执行 3D 镜头拉近过渡，随后进入专属城市旅行页；海外城市同步收纳在地图下方「海外及其他足迹」。

### 3. 城市旅行照片与视频专题页（`/travel-map/:city`）
- 新增 `TravelCityView.vue`，按城市聚合展示该趟旅行的全部照片与视频，顶部呈现省份、时间跨度、照片与视频计数及返回 3D 地图入口；
- 支持「全部 / 照片 / 视频」筛选与正倒序切换，点击照片进灯箱浏览、点击视频直接播放，支持直达媒体详情页；
- 配套幂等演示种子脚本 `backend/seed-travel-demo.js`（`npm run seed:travel`），内置 9 座中国代表城市（北京、上海、杭州、青岛、成都、西安、三亚、丽江、拉萨）的实景照片、短视频、多档缩略图与旅行故事。

---

## V3-C2 详细设计（家庭纪念日 & 全离线自动人脸识别人物墙）

### 1. 家庭重要纪念日倒计时与照片自动聚合（`/milestones`）
- **数据模型**：新增 `family_milestones` 表（幂等迁移 `1797700000000-AddMilestonesAndFaces.ts`），字段含 `id`、`family_id`、`created_by`、`title`、`milestone_date`（`YYYY-MM-DD`）、`kind`（`birthday` / `anniversary` / `custom`）、`repeat_yearly`、`note`、`cover_media_id`。
- **后端能力**（`MilestonesModule`）：
  - `GET /milestones`：按距下次纪念日天数升序返回，自动计算 `daysUntilNext`（兼容跨年与闰年 2 月 29 日）、`nextOccurrenceDate`、`yearsCount`（周年/岁数），并自动匹配同月日前后 ±3 天窗口（非循环项匹配精准日期）的可见未删除照片计数与封面。
  - `GET /milestones/:id/media`：返回该纪念日历年聚合照片，支持在纪念日页直接预览与一键进入 `/slideshow?source=milestone&milestoneId=...` 电视放映。
  - `POST /milestones`、`PATCH /milestones/:id`、`DELETE /milestones/:id`：校验家庭组/创建者或管理员权限。
- **前端体验**：
  - 首页（`HomeView.vue`）展示克制温暖的「即将到来的纪念日」卡片条，提示最近 30 天内的家庭生日/纪念日并一键跳转；
  - 新增 `/milestones` 纪念日页：倒计时卡片墙、新增/编辑/删除弹窗、展开浏览历年同日照片集与灯箱/电视放映。

### 2. 全离线自动人脸识别、聚类与人物墙（`/people`）
- **核心隐私与免手动原则**：
  - **100% 本地离线**：基于 `@vladmandic/face-api` 将轻量模型权重（`ssd_mobilenetv1` + `face_landmark_68_tiny` + `face_recognition`，约 12MB）直接内置于 `frontend/public/models/face/`，运行时零外网请求、原图永不离开本机。
  - **只命名一次，后续自动归类**：浏览器/Electron 本地提取每张脸的归一化坐标框 `box` 与 128 维特征向量 `descriptor`（数学指纹，不可逆还原原图），提交至本地后端与同家庭组已有 `Person` 均值特征做欧氏距离比对（阈值 `< 0.52` 自动归入同一人，否则生成待命名人物分组）；用户只需为每个头像分组点一次「起名」，新上传照片自动识别归类。
- **数据模型**：
  - `people` 表：`id`、`family_id`、`owner_id`、`name`（空串表示待命名分组）、`cover_media_id`、`cover_box`（归一化头像裁剪框）、`avg_descriptor`（128 维聚类均值）、`is_hidden`（一键隐藏路人）；
  - `media_faces` 表：`id`、`media_id`（级联删）、`person_id`（置空删）、`box`、`descriptor`、`confidence`、`source`（`auto` / `manual`）；
  - `media` 表新增 `face_scanned_at`（`datetime`, nullable），实现增量扫描（已扫照片包括风景照不重复扫描）。
- **后端能力**（`PeopleModule` + `MediaService` 扩展）：
  - `GET /people`：列出全部未隐藏人物（已命名优先、照片数倒序）及 `unscannedCount` / `totalPhotos`；
  - `GET /people/unscanned`：分页拉取待扫描的可见未删除照片；
  - `POST /people/scan/:mediaId`：接收本地提取的人脸框与特征向量，自动欧氏距离聚类归人并更新均值特征与 `face_scanned_at`；
  - `PATCH /people/:id`：重命名人物或隐藏/恢复路人；
  - `POST /people/merge`：事务级合并多个相似人物分组并重算均值特征；
  - `POST /people/media/:mediaId/assign` & `DELETE /people/media/:mediaId/person/:personId`：少量侧脸/背影照片的手动补标与移除兜底；
  - `GET /media?personId=...` 与 `GET /media/quick-search` 同步打通按人物检索。
- **前端体验**：
  - 新增 `/people` 人物墙页：顶部增量离线扫描条（显示待扫数量、进度条、开始/暂停/继续，绝不阻塞页面）、已命名家人头像墙、待命名分组一键命名、人物合并模式与路人隐藏；
  - 新增 `/people/:id` 人物专题页：展示该家人全部出镜照片，支持灯箱、一键电视放映、重命名与直达画廊；
  - `MediaDetailView.vue` 展示该照片识别/标记的出镜家人胶囊并支持顺手补标；上传完成的照片在后台静默尝试本地识别归人。

---

## V3-D 详细设计（数据长久保障 & Electron 工程化发布）

### 1. SQLite 在线热备与健康巡检
- **统一数据根目录**：新增 `backend/src/common/utils/data-dir.ts` 的 `resolveDataDir()`，优先读取 `DATA_DIR`，未配置时回退 `process.cwd()`。桌面端由 Electron 把 `DATA_DIR` 指向系统 `userData`；Web 端行为完全不变。`main.ts` 静态资源、`media.service.ts`、`media.module.ts`、`tagging.service.ts`、`users.controller.ts`、`users.service.ts`、`orphan-cleanup.service.ts` 与备份服务统一走此入口，解决打包后「上传写在 A 处、静态服务读 B 处」导致图片 404 的问题。
- **在线热备**：`BackupHealthService`（归入 `MaintenanceModule`）调用 `better-sqlite3` 的 `db.backup()`，把 WAL 中尚未 checkpoint 的事务一并完整写入临时文件后原子改名，避免直接复制主库造成的残缺快照。文件名 `memoir-年月日-时分秒-{auto|manual|pre-migrate}.db`，后台启动 10 分钟后首备、之后每 24 小时一次，按时间滚动保留最近 7 份（可用 `BACKUP_KEEP_COUNT` 调整）。
- **一键巡检**：`PRAGMA integrity_check`、数据库/日志体积、最新迁移版本、媒体/故事/相册/家庭/人物/纪念日计数；逐条核对未删除媒体的原图与多档缩略图是否存在（最多返回 20 条缺失样例）；统计原图/缩略图/数据库/快照各自占用空间；输出「健康 / 需留意 / 异常」三档结论与大白话提示（如「已 4 天未备份」「发现 2 个缩略图缺失」）。
- **管理员接口**：`GET /admin/maintenance/health`、`POST /admin/maintenance/backup`、`GET /admin/maintenance/backups`、`GET /admin/maintenance/backups/:filename`、`DELETE /admin/maintenance/backups/:filename`，类级 `@Roles('ADMIN')` 隔离，下载/删除用文件名正则白名单防 `../` 路径穿越，写操作记入审计日志。
- **前端体验**：`SettingsView.vue` 新增仅管理员可见的「数据健康与本地快照」卡片（红陶土 + 暖纸/暖墨风格，兼容深浅色与长辈大字模式）：健康状态与大白话提醒、核心指标、空间账本、立即热备、快照下载/删除、孤儿文件「预检 → 确认清理」两步；桌面端额外显示数据目录并提供「打开文件夹」按钮，便于插 U 盘做异地冷备。

### 2. Electron 打包发布修复与启动迁移自检
- **五个打包隐患一次性根治**：① 生产态持久化 64 位随机 `JWT_SECRET` 到 `jwt.secret`，避免缺密钥拒启；② 拉起后端时注入 `ELECTRON_RUN_AS_NODE=1`，不再弹第二个窗口；③ 静态目录统一到 `DATA_DIR`，图片不再 404；④ 打包态改用 `127.0.0.1` 随机端口的极简静态服务托管 `frontend/dist`（含 SPA 路由回退），并把该源加入后端 `CORS_ORIGIN` 白名单，`fetch()` 离线人脸模型不再被 `file://` 拦截；⑤ 启动自动执行幂等迁移。
- **端口与密钥**：后端端口由系统分配空闲端口，避免与用户已占用的 3000 冲突；真实地址经同步 IPC 在模块加载前注入前端 `window.electronAPI.apiBase`，前后端端口分离，不与 `/albums`、`/people` 等同名路由撞车。
- **升级保底**：`src/migrations/index.ts` 集中导出 11 份幂等迁移，`app.module.ts` 与 `data-source.ts` 共用（不再依赖 glob 匹配）；`MigrationBootstrapService` 在生产或 `DB_AUTO_MIGRATE=true` 时检查待执行迁移，**若库中已有数据先生成 `pre-migrate` 快照再升表**，失败直接终止进程，绝不带着旧表结构继续服务。
- **构建脚本**：`npm run dist:dir` 产出免安装绿色目录版（`release/win-unpacked/`，不提交 Git）；`npm run verify:desktop` 用真实 Electron（NODE 模式）拉起生产态后端，验证空库建表、老库升级与保底快照、管理员健康检查、路径穿越与权限隔离、6 个离线模型文件齐备，并检出 `better-sqlite3` / `sharp` / `bcrypt` 的 Electron 兼容性。
