# Todo

## 待整改

- [ ] 相册照片归属改为多对多（`album_media` 关联表）
  - 现状：`media.album_id` 是单值外键，一张照片只能属于一个相册；添加时已加「已在其他相册」的冲突校验（409），但产品语义上多对多更合理。
- [ ] 图片多尺寸输出
  - 现状：缩略图固定 400px，灯箱直接加载原图（可能 10MB+）。建议生成 200/400/800/1600 多档并配 `srcset`。
- [ ] 后台任务与文件一致性
  - 删除媒体/用户时先删库再删文件，步骤间失败会产生孤儿文件；建议补定时清扫任务。
- [ ] 登录限流 / 密码强度 / reset token 不下发
  - `forgotPassword` 目前把 token 直接放在响应里；密码仅校验长度 ≥6；登录无失败次数限制。

## 已修复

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
