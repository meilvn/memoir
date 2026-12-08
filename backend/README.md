# Memoir Backend

个人回忆录应用的后端 REST API，基于 NestJS 和 TypeScript 构建。后端负责用户认证与管理、照片/视频媒体管理、相册和回忆笔记，并将结构化数据保存到 SQLite、媒体文件保存在本地目录。

## 技术栈

- NestJS 12、Node.js、TypeScript
- SQLite（`better-sqlite3`）+ TypeORM
- Passport/JWT 与 bcrypt 密码哈希
- Multer 文件上传；Sharp 图片处理；Fluent-FFmpeg 视频缩略图；ExifR 元数据读取
- `class-validator` / `class-transformer` 请求参数校验
- Vitest / Supertest 测试

## 架构与目录

```text
src/
  main.ts             Nest 应用启动、CORS、全局 DTO 校验、静态文件服务
  app.module.ts       配置、SQLite/TypeORM、业务模块和全局 Guard 注册
  auth/               注册、登录、密码重置、JWT 配置和策略
  users/              用户资料与用户管理
  media/              媒体上传、查询、元数据、收藏与删除
  media/tagging/      本地 AI 打标编排与 provider（ollama / pyimgtag），图片不出本机
  albums/             相册与媒体关联
  notes/              媒体相关回忆、标签和心情
  admin/              管理员用户管理 API
  common/
    decorators/       @Public、@Roles、@CurrentUser 等装饰器
    guards/           JWT 身份验证和角色授权
uploads/              上传的原始媒体文件
thumbnails/           生成的缩略图
seed-media.js         媒体数据初始化脚本
```

每个业务域通过 NestJS Module 组合 Controller 和 Service；Controller 定义 HTTP 路由并接收 DTO，Service 实现业务逻辑，TypeORM Entity/Repository 负责持久化。`AppModule` 注册 `User`、`Media`、`Note`、`Album` 实体，并将 `AuthGuard`、`RolesGuard` 作为全局 Guard。除标记为 `@Public()` 的认证接口外，请求应携带 JWT；管理员路由通过 `@Roles('ADMIN')` 限制。

媒体上传由 Multer 接收，服务层负责文件落盘和媒体元数据处理；图片/视频缩略图存于 `thumbnails/`。`main.ts` 将 `uploads/` 和 `thumbnails/` 分别映射到 `/uploads/`、`/thumbnails/`。

## 本地运行

```bash
cd backend
npm install
npm run start:dev
```

默认服务地址为 `http://localhost:3000`。生产构建与启动：

```bash
npm run build
npm run start:prod
```

测试和媒体初始化脚本：

```bash
npm test
npm run test:e2e
npm run test:cov
npm run seed
```

### 配置

应用从当前目录的 `.env` 读取配置。已使用的主要设置：

| 变量 | 默认值/用途 |
| --- | --- |
| `DATABASE_PATH` | SQLite 文件路径，默认 `./family_memoir.db` |
| `JWT_SECRET` | JWT 签名密钥 |
| `JWT_REFRESH_SECRET` | Refresh Token 密钥配置；当前控制器未提供刷新令牌 API |
| `REFRESH_TOKEN_EXPIRY` | Refresh Token 有效期配置 |
| `UPLOAD_DIR` | 上传目录配置 |
| `MAX_FILE_SIZE` | 上传大小配置 |
| `PORT` | `.env` 中有此变量，但当前 `src/main.ts` 将监听端口写死为 `3000`，修改环境变量不会改变监听端口 |
| `TAG_PROVIDER` | 本地打标提供方：`ollama`（直连本地 Ollama，默认）/ `pyimgtag`（子进程调脚本）/ `none`（不打标） |
| `OLLAMA_HOST` | 本地 Ollama 地址，默认 `http://127.0.0.1:11434` |
| `VISION_MODEL` | Ollama 视觉模型名，默认 `minicpm-v`；模型不可用时媒体标记 `FAILED`，不影响上传浏览 |

生产环境请为 JWT 配置独立且强随机的密钥，不要使用仓库中的开发用 `.env` 默认值；同时应使用可靠的持久化卷保存数据库、上传文件和缩略图。TypeORM 当前启用了 `synchronize: true`，部署前应评估并改用显式数据库迁移。

## REST API

基址：`http://localhost:3000`。以下路由根据当前 Controller 实现整理。除注明“公开”外，接口受全局 JWT 认证保护；需要管理员身份的接口另有标记。请求体为 JSON，文件上传除外。DTO 会通过全局 `ValidationPipe` 校验并转换类型。

### 认证 `/auth`

| 方法 | 路径 | 权限 | 请求体 / 说明 |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | 公开 | `{ "username": "...", "email": "...", "password": "..." }`。成功后创建 `MEMBER` 用户并直接返回 `access_token` 和用户信息。 |
| `POST` | `/auth/login` | 公开 | `{ "identifier": "用户名或邮箱", "password": "..." }`。返回 `access_token` 和用户信息。 |
| `POST` | `/auth/forgot-password` | 公开 | `{ "email": "..." }`。目前不发送邮件；存在的账号会将重置 token 写入后端日志，并在响应中返回 token（仅用于当前实现/测试）。 |
| `POST` | `/auth/reset-password` | 公开 | `{ "token": "...", "password": "新密码" }`。重置 token 有效期为 24 小时。 |

注册用户名长度为 3–50，密码长度为 6–100；登录标识至少 3 字符，密码至少 6 字符。

登录或注册后，在需要认证的请求中发送：

```http
Authorization: Bearer <access_token>
```

### 用户 `/users`

| 方法 | 路径 | 权限 | 请求体 / 说明 |
| --- | --- | --- | --- |
| `GET` | `/users/me` | 已登录 | 获取当前用户资料。 |
| `PATCH` | `/users/me` | 已登录 | 可更新 `{ "nickname": "...", "avatarUrl": "https://..." }`。 |
| `POST` | `/users/me/change-password` | 已登录 | `{ "currentPassword": "...", "newPassword": "..." }`。新密码至少 6 字符。 |
| `GET` | `/users` | 管理员 | 列出用户。 |
| `POST` | `/users` | 管理员 | 创建用户：`{ "username": "...", "email": "...", "password": "...", "role": "MEMBER" }`。 |
| `PATCH` | `/users/:id/role` | 管理员 | `{ "role": "MEMBER" }`，更新用户角色。 |
| `DELETE` | `/users/:id` | 管理员 | 删除用户。 |

### 管理员 `/admin`

这些路由整体要求 `ADMIN` 角色，与 `/users` 中相应的管理员操作是不同的路由入口。

| 方法 | 路径 | 请求体 / 说明 |
| --- | --- | --- |
| `GET` | `/admin/users` | 列出用户。 |
| `POST` | `/admin/users` | 使用创建用户 DTO 创建用户。 |
| `PATCH` | `/admin/users/:id/role` | `{ "role": "MEMBER" }`，更新用户角色。 |
| `DELETE` | `/admin/users/:id` | 删除用户。 |

### 媒体 `/media`

| 方法 | 路径 | 权限 | 请求体 / 查询参数 / 说明 |
| --- | --- | --- | --- |
| `POST` | `/media/upload` | 已登录 | `multipart/form-data`，文件字段名为 `file`。 |
| `GET` | `/media` | JWT | 支持下列媒体筛选和分页参数。 |
| `GET` | `/media/years` | JWT | 获取媒体年份列表。 |
| `GET` | `/media/on-this-day` | JWT | 获取“历史上的今天”媒体。 |
| `GET` | `/media/timeline` | JWT | 获取媒体时间线。 |
| `GET` | `/media/stats` | JWT | 获取媒体统计数据。 |
| `GET` | `/media/:id` | JWT | 获取单个媒体详情。 |
| `PATCH` | `/media/:id/favorite` | JWT | 切换媒体收藏状态。 |
| `POST` | `/media/:id/retag` | JWT | 手动重试本地 AI 打标；仅上传者本人或管理员可操作。 |
| `DELETE` | `/media/:id` | JWT | 删除媒体。 |

`GET /media` 查询参数（均可选）：

| 参数 | 含义 / 约束 |
| --- | --- |
| `year` | 年份，整数且至少为 1 |
| `month` | 月份，1–12 |
| `day` | 日期，1–31 |
| `mediaType` | `PHOTO` 或 `VIDEO` |
| `favorite` | `true`、`false` 或 `1` 等布尔值表示；传 true 时只查询收藏项 |
| `keyword` | 搜索关键词，最长 100 字符；匹配文件名、备注内容、标签和心情 |
| `tag`、`mood` | 按人工标签或心情筛选 |
| `aiTag` | 按本地 AI 标签精确匹配（与人工标签分开存储） |
| `sceneCategory` | 按场景分类等值匹配 |
| `emotionalTone` | 按情绪基调等值匹配 |
| `place` | 按地点模糊匹配城市/国家 |
| `page` | 页码，整数且至少为 1 |
| `limit` | 每页数量，1–500 |
| `startDate`、`endDate` | 日期范围字符串 |

### 相册 `/albums`

以下接口均要求 JWT，并在业务服务中按当前用户处理访问权限。

| 方法 | 路径 | 请求体 / 说明 |
| --- | --- | --- |
| `POST` | `/albums` | 创建相册：`{ "name": "...", "description": "...", "isPublic": false }`。名称 1–120 字符，描述最多 500 字符。 |
| `GET` | `/albums` | 获取当前用户可见的相册。 |
| `GET` | `/albums/:id` | 获取相册详情。 |
| `PATCH` | `/albums/:id` | 更新相册，字段遵循更新相册 DTO。 |
| `DELETE` | `/albums/:id` | 删除相册。 |
| `POST` | `/albums/:albumId/media/:mediaId` | 将媒体加入相册。 |
| `DELETE` | `/albums/:albumId/media/:mediaId` | 从相册移除媒体。 |

### 回忆笔记 `/notes`

| 方法 | 路径 | 权限 | 请求体 / 说明 |
| --- | --- | --- | --- |
| `POST` | `/notes` | 已登录 | 新建或更新媒体笔记：`{ "mediaId": "...", "content": "...", "mood": "...", "tags": ["..."], "extraMediaIds": ["..."] }`。 |
| `GET` | `/notes/my` | 已登录 | 获取当前用户的笔记。 |
| `GET` | `/notes/tags` | JWT | 获取所有标签及使用次数。 |
| `GET` | `/notes/:mediaId` | JWT | 查询指定媒体的笔记。 |
| `DELETE` | `/notes/:id` | 已登录 | 删除笔记（Service 根据当前用户 ID 执行）。 |

### 静态媒体资源

```text
GET /uploads/<文件名>
GET /thumbnails/<文件名>
```

`main.ts` 当前直接挂载本地目录作为静态资源；这些路径不属于业务 Controller 路由。

## 当前实现说明

- `AuthController` 暴露注册、登录、忘记密码、重置密码；虽然配置中存在 Refresh Token 相关变量，当前 API 没有刷新令牌端点，也没有在登录响应中返回 refresh token。
- 密码重置尚未集成邮件发送，token 会记录到服务端日志，且当前实现将 token 返回给调用方；上线前应实现安全的邮件流程并避免向未授权调用方泄露 token。
- CORS 当前允许任意来源（`origin: true`）并允许凭据；面向生产环境时应限制来源白名单。
- 路由清单与请求字段以 `src/**/**.controller.ts` 和对应 DTO 为准；业务返回字段会随模块实现演进。
