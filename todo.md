# Todo

## 后续优化项

- [ ] 相册只读限时分享链接（原 V3-B 延后项）
  - 支持为相册生成对外只读分享链接，可选访问密码与有效期，以及独立的免登录只读浏览页与仅限该相册媒体的签名访问校验。

## 待整改

- [x] 相册照片归属改为多对多（`album_media` 关联表）
  - 新增 `AlbumMedia` 实体与幂等迁移 `AddAlbumMediaJoinTable1797400000000`（自动回填历史 `media.album_id`）；联合主键 + `orIgnore` 保证幂等；`AlbumsService` 同步统计 `_count` 与自动封面、`MediaService.findAll({ albumId })` 改走 `album_media` 关联查询；前端相册候选列表取消 `!m.albumId` 过滤，同一照片可同时归属多个相册。
- [x] 图片多尺寸输出
  - 上传时生成 200/400/800/1600 四档缩略图（`thumbnails` jsonb），卡片挂 `srcset`，灯箱/详情走高档；删除媒体时清理全部档位。老数据无多档，前端回退 `thumbnailPath` / `originalPath`。
- [x] 孤儿文件定时清扫任务
  - 新增 `OrphanCleanupService`（`MaintenanceModule`），启动后延迟首次执行并每 24h 定期扫描 `uploads/` 与 `thumbnails/`，比对 `media`（含 `thumbnails` 多档）/ `users.avatarUrl` / `albums.coverPath` 引用，保留 30 分钟宽限期内的新文件，清理孤儿文件并回收空子目录；同时提供管理员手动触发接口 `POST /admin/maintenance/cleanup-orphans?dryRun=true|false`。
- [x] 登录限流 / 密码强度 / reset token 不下发
  - 登录按账号+IP 滑动窗口限流（5 次锁定 15 分钟，429）；忘记密码响应不再下发 token；密码统一 8 位含字母数字；改密后递增 tokenVersion 使旧 token 失效。
- [x] 上传并发限流
  - `ConcurrencyLimit` 同时处理 2 个、排队上限 20，队列满返回 429，避免 sharp/ffmpeg 并发打满 CPU。
- [x] 批量收藏改用 `setFavorite`
  - 后端幂等 `PATCH /media/:id/favorite/state`；前端批量收藏改为显式设置珍藏（true），重试不会反转状态。

## 已修复

### 并发与数据一致性

- [x] 收藏切换并发丢更新
  - 根因：`findOne → 取反 → save`，两个并发请求读到同一旧值各自取反写回；且 toggle 本身非幂等，前端 `Promise.all` 批量调用 + 重试会反转状态。
  - 修复：改为单条 SQL `SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END` 原子翻转；新增 `setFavorite(id, value)` 供批量场景使用。

- [x] 相册加照片可被并发「抢走」
  - 根因：`findOne` 校验 `album_id` 为空与后续 `UPDATE` 之间存在 `await` 窗口，两个用户同时加入不同相册会双双通过校验、后写者覆盖。
  - 修复：把校验条件写进 `WHERE id = :mid AND (album_id IS NULL OR album_id = :aid)`，用 `affected` 判冲突（0 → 409/404）。

- [x] 同一媒体可产生多条备注
  - 根因：`notes.media_id` 无唯一约束，`findOne → 无则 insert` 并发下插入两条，`findByMedia` 的 `findOne` 可能读到旧记录。
  - 修复：新增迁移 `AddNoteUniqueIndex`（先去重再建 `UQ_notes_media_id` 唯一索引）；`upsert` 改用 `repository.upsert(note, { conflictPaths: ['mediaId'] })`。

- [x] 删除相册两步操作不原子
  - 根因：先解绑媒体、再删相册，两步之间失败会留下空相册。
  - 修复：两步包进 `manager.transaction()`，且事务内统一用 `manager` 而非 `this.repository`。

- [x] 并发双删返回 500
  - 根因：`findOne → remove`，第二个请求 `remove` 抛 `EntityNotFound`。
  - 修复：`media.remove` / `users.remove` 改为 `delete({ id })` + `affected` 判断，已被删则按幂等成功返回。

- [x] 用户资料/角色/密码整行回写覆盖并发修改
  - 根因：`findOne → 改字段 → save`，TypeORM 生成全字段 UPDATE，会覆盖并发请求改的其他列。
  - 修复：`updateProfile` / `updateRole` / `changePassword`（users 与 auth 两处）改为只 update 提交的字段。

- [x] reset token 可被重放
  - 根因：校验 token 与清除 token 之间无原子性，同一 token 并发提交两次都能成功。
  - 修复：改为 `UPDATE ... WHERE id = :id AND reset_token = :token`，用 `affected` 判定谁消费成功。

- [x] 注册并发未映射唯一约束异常
  - 根因：前置 `findOne` 在并发下会漏判，后插入者被唯一索引拦下后抛出 `QueryFailedError`，前端看到 500。
  - 修复：`auth.register` / `users.create` 捕获 `SQLITE_CONSTRAINT_UNIQUE` 并转 `ConflictException`（409）。

- [x] SQLite 未开启 WAL / busy_timeout / 外键
  - 根因：默认 `DELETE` journal 模式读写互斥；`busy_timeout` 未设置；SQLite 默认不校验外键，实体上的 `onDelete: CASCADE` 不生效。
  - 修复：`app.module.ts` 与 `data-source.ts` 增加 `prepareDatabase`，设置 `journal_mode=WAL`、`busy_timeout=5000`、`foreign_keys=ON`。

- [x] 上传失败残留临时/原图文件
  - 根因：`sharp`/`ffmpeg` 缩略图失败或入库失败时无清理，`tmpPath`、原图、`file.path` 全部泄漏。
  - 修复：两处失败路径都补 `unlinkSync` 清理。

- [x] 媒体删除路径硬编码 Windows 分隔符
  - 根因：`path.replace(/\//g, '\\')`，Linux 下 `existsSync` 恒为 false，文件永远删不掉。
  - 修复：改用 `join(process.cwd(), ...p.split('/'))`。

- [x] `ensureDir` 的 TOCTOU
  - 根因：`existsSync` + `mkdirSync`，并发下第二个 mkdir 抛 `EEXIST`。
  - 修复：直接 `mkdirSync(dir, { recursive: true })`（本身幂等）。

- [x] 头像更新顺序导致头像丢失
  - 根因：先删旧文件再写库，写库失败会让用户头像直接断链。
  - 修复：改为「先更新库 → 成功后再删旧文件」；用户不存在时清理刚上传的新文件。

### P0 安全与配置

- [x] 静态资源无鉴权（家庭照片可被任何人访问）
  - 根因：`useStaticAssets` 由 express.static 直接吐磁盘文件，完全绕过 Nest 管道。
  - 修复：新增 `StaticAuthGuard`，在挂载静态目录**之前**插入守卫，校验 `Authorization` 头或 `?token=` 查询参数。
  - 注意：本版本 `platform-express@12` 的 `useStaticAssets` 会丢弃 `before` 选项（`express-adapter.js:268`），因此不能用官方 `before` 钩子，必须用 `app.use` 前置中间件。
  - 前端：`stores/media.js#getMediaUrl` 改为走 `api/index.js#fileUrl`，自动追加 token。
  - 验证：无 token 访问 `/thumbnails/**` 返回 401，带 token 返回 200 + `image/jpeg`。

- [x] CORS 允许任意来源
  - 原配置 `origin: true` + `credentials: true`，任意站点可带凭据调用 API。
  - 修复：改为 `CORS_ORIGIN` 白名单（`.env` 逗号分隔），未配置时仅放行 5173/5174。
  - 验证：`Origin: http://evil.example.com` 不回 `Access-Control-Allow-Origin`；`http://localhost:5173` 正常回显。

- [x] 端口硬编码、启动异常无处理
  - `main.ts` 改为读 `PORT` 环境变量；`bootstrap()` 增加 `.catch` 并 `process.exit(1)`；启用 `enableShutdownHooks()`。

- [x] 生产环境 `synchronize: true`（会自动改表甚至丢数据）
  - 改为 `NODE_ENV !== 'production' && DB_SYNC !== 'false'`，生产默认关闭。
  - 新增 `data-source.ts` + `src/migrations/`，表结构纳入版本管理。
  - 已生成并执行两个迁移：`InitSchema`（基线）、`AddMediaIndexes`（媒体表索引）。

### P0 功能

- [x] 相册详情页「添加照片」不生效
  - 根因 1：`AlbumDetailView.vue` 按钮写的是 `@click="showAdd = true"`，未调用负责加载候选照片的 `openAdd()`，候选列表恒为空。
  - 根因 2：`addSelected()` 把后端的 `album` 对象 `push` 进媒体列表，类型错误；且串行 `await`，N 张照片 N 次往返。
  - 根因 3：`mediaApi.findAll({ albumId })` 的 `albumId` 后端 DTO 里不存在，被 `whitelist` 剔除，导致列表实际返回**全部**照片。
  - 修复：按钮改调 `openAdd()`；`addSelected()` 改用 `Promise.allSettled` 并于成功后 `loadAlbumMedia()` 重新拉取；`QueryMediaDto` 增加 `albumId`（UUID 校验），`MediaService.findAll` 增加 `album_id` 过滤。

- [x] 添加照片会静默抢走其他相册的照片
  - `AlbumsService.addMedia` 补充校验：媒体不存在返回 404；已属于其他相册返回 409；已在目标相册幂等返回。
  - 前端候选列表同步过滤掉已归属其他相册的照片。
  - 验证：加入 → 201；重复加入 → 201（幂等）；加入另一相册 → 409；移除后可再次加入 → 201。

### 已修复（历史）

- [x] 登录后循环跳回登录页
  - 现象：登录成功后立即被踢回 `/login`，无法进入系统。
  - 根因：后端存在两份独立的 `JwtModule.register`，签发与验签密钥不一致。
    - 签发（`AuthService` → `JwtConfigModule`）：硬编码 `family-memoir-jwt-secret-dev-2024`，不读 env。
    - 验签（`AuthGuard` → `GuardsModule` 自带的 `JwtModule`）：读 `process.env.JWT_SECRET`，即 `.env` 中的 `family-memoir-jwt-secret-change-in-production-2024`。
    - 两者不一致 → 所有 token 被判无效 → 接口 401 → 前端 axios 401 拦截器清登录态并跳回登录页。
  - 修复：`JwtConfigModule` 改为读 `process.env.JWT_SECRET`（有兜底）；`GuardsModule` 不再自己注册 `JwtModule`，改为导入 `JwtConfigModule`，使签发/验签共用同一 `JwtService`。
  - 验证：`/auth/login` 后请求 `/users/me`、`/media` 均返回 200。
