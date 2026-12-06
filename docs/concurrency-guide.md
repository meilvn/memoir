# 常见并发冲突问题与解决方案

> 面向本项目的实战笔记。每个问题都对应 `backend/` 里的真实代码，给出「错误写法 → 为什么错 → 正确写法」。
>
> 技术栈前提：NestJS + TypeORM + better-sqlite3（同步驱动、单连接、单进程）。

---

## 0. 先建立一个心智模型

在 Node.js 里，**「单线程」不等于「不会并发」**。

```ts
async function handler() {
  const a = await repo.findOne(...)   // ← 这里让出事件循环
  a.count = a.count + 1               // ← 此时别的请求可能已经改过 a
  await repo.save(a)                  // ← 把旧值基础上的结果写回去
}
```

任何一个 `await` 都是一个**交错点（interleaving point）**。两个请求的代码段可以在任意 `await` 处交错执行。

所以判断一段代码有没有并发问题，只需要问三个问题：

1. 这段逻辑是「读 → 计算 → 写」吗？（read-modify-write）
2. 读和写之间有 `await` 吗？
3. 两个请求同时进来，会不会产生错误结果？

三个都是「是」，基本就是 bug。

### 交错示意图

假设两个请求同时把收藏从 `false` 翻到 `true`：

```
时间 →
请求A:  读 isFavorite=false ───────────────→ 写 isFavorite=true  ✓
请求B:        读 isFavorite=false ───────────────→ 写 isFavorite=true  ✗（应为 false）
```

用户点了两次“收藏”，本应回到未收藏，结果仍是已收藏。这叫 **lost update（更新丢失）**。

---

## 1. Check-then-Act（先检查后执行）

**最经典、最常见的并发 bug。** 「检查条件成立」和「执行动作」是两条语句，中间有窗口。

### 项目中的例子：相册添加照片（旧代码）

```ts
// ❌ 旧实现 backend/src/albums/albums.service.ts
const media = await manager.findOne(Media, {
  where: { id: mediaId },
  select: { id: true, albumId: true },
})
if (media.albumId && media.albumId !== albumId) {
  throw new ConflictException('该照片已属于其他相册')   // 检查
}
if (media.albumId === albumId) return album

await manager.createQueryBuilder()
  .update('media')
  .set({ albumId })
  .where('id = :mid', { mid: mediaId })                // 执行（无条件！）
  .execute()
```

`media.album_id` 是单值外键，一张照片只能属于一个相册。并发场景：

```
时间 →
请求A: findOne → album_id=null ✓校验通过
请求B:        findOne → album_id=null ✓校验通过
请求A:                    UPDATE album_id = '相册A'
请求B:                              UPDATE album_id = '相册B'   ← 静默抢走
```

注释里明明写了「防止静默抢走」，但因为检查和执行之间有 `await`，窗口没堵住。

### 解决方案：把条件放进 UPDATE 的 WHERE

**核心思想：让「检查」和「执行」变成同一条 SQL 语句，由数据库的原子性保证。**

```ts
// ✅ 现在的实现
const res = await manager.createQueryBuilder()
  .update('media')
  .set({ albumId })
  .where('id = :mid AND (album_id IS NULL OR album_id = :aid)', { mid: mediaId, aid: albumId })
  .execute()

if (!res.affected) {
  // 没更新到 → 说明条件不成立（照片不存在，或已属于其他相册）
  throw new ConflictException('该照片已属于其他相册，请先从原相册移除')
}
```

要点：
- `WHERE` 条件里包含**所有前置校验**，等价于 CAS（Compare-And-Swap）。
- 用 `res.affected`（影响行数）判断是否真的执行了。`0` 就是不满足条件。
- 不需要显式事务——单条 `UPDATE` 本身就是原子的。

### 一个更简单的判断口诀

> 「如果我这个操作没生效，`WHERE` 里缺了什么条件？」

把缺失的条件补进 `WHERE`，通常问题就解决了。

### 同类的其他 form

| 场景 | 错误写法 | 正确写法 |
|---|---|---|
| 库存扣减 | `if (stock > 0) stock--` | `UPDATE SET stock = stock - 1 WHERE id = ? AND stock > 0` |
| 余额提现 | `if (balance >= x) balance -= x` | `UPDATE SET balance = balance - x WHERE id = ? AND balance >= x` |
| 抢座位 | `if (seat.free) seat.owner = me` | `UPDATE SET owner = ? WHERE id = ? AND owner IS NULL` |
| 一次性 token | `if (token 存在) 消费` | `UPDATE SET token = NULL WHERE token = ?` |

---

## 2. 更新丢失（Lost Update）：读整行 → 改字段 → 写整行

**比 Check-then-Act 更隐蔽**，因为结果是「看起来成功了，但数据被覆盖」。

### 项目中的例子：用户资料更新（旧代码）

```ts
// ❌ 旧实现
async updateProfile(userId: string, dto: UpdateProfileDto) {
  const user = await this.usersRepository.findOne({ where: { id: userId } })
  if (dto.nickname !== undefined) user.nickname = dto.nickname
  if (dto.avatarUrl !== undefined) user.avatarUrl = dto.avatarUrl
  return this.usersRepository.save(user)     // save 会把整行所有列都写回
}
```

TypeORM 的 `save()` 对已存在的实体会生成 **全字段 UPDATE**。什么后果？

```
时间 →
请求A（改昵称）: findOne → {nickname: '老王', avatarUrl: '/old.jpg'}
请求B（换头像）:        findOne → {nickname: '老王', avatarUrl: '/old.jpg'}
请求A:                   UPDATE SET nickname='新名字', avatar_url='/old.jpg'  ← 头像被写回旧值
请求B:                            UPDATE SET nickname='老王', avatar_url='/new.jpg'  ← 昵称被写回旧值
```

两个操作都「成功」了，但昵称和头像各丢一个。用户会看到“我明明改了昵称怎么又变回去了”。

### 解决方案 A：只更新提交的字段（推荐）

```ts
// ✅ 现在的实现
async updateProfile(userId: string, dto: UpdateProfileDto) {
  const patch: Partial<User> = {}
  if (dto.nickname !== undefined) patch.nickname = dto.nickname
  if (dto.avatarUrl !== undefined) patch.avatarUrl = dto.avatarUrl

  const res = await this.usersRepository.update({ id: userId }, patch)
  if (!res.affected) throw new NotFoundException('用户不存在')
  return this.findOne(userId)
}
```

`UPDATE SET nickname = ?` 只碰 nickname 一列，另一个请求改 `avatar_url` 不会互相干扰。

> 同样的改法已应用到 `updateRole`、`changePassword`（`users.service.ts` 和 `auth.service.ts`）。

### 解决方案 B：乐观锁（版本号）

如果两个请求**改的是同一个字段**，A 方案也没用了——后写者覆盖先写者。这时需要乐观锁：

```ts
@Entity('media')
class Media {
  @VersionColumn()
  version: number
}

// TypeORM save 会自动生成：
// UPDATE media SET ..., version = version + 1 WHERE id = ? AND version = ?
// affected = 0 时抛 OptimisticLockVersionMismatchError
```

或者用条件更新模拟：

```ts
const res = await repo.update({ id, version, }, { content, version: version + 1 })
if (!res.affected) throw new ConflictException('数据已被他人修改，请刷新后重试')
```

代价是要多一个 `version` 列，收益是能明确检测冲突而不是静默覆盖。

### 解决方案 C：悲观锁

```ts
await manager.transaction(async (m) => {
  const row = await m.findOne(Media, { where: { id }, lock: { mode: 'pessimistic_write' } })
  // ... 修改
})
```

> ⚠️ **SQLite 不支持行级锁**（`SELECT ... FOR UPDATE` 会报错）。乐观锁是 SQLite 上唯一实用方案。

---

## 3. 非幂等的“切换”操作

### 项目中的例子：收藏切换（旧代码）

```ts
// ❌ 旧实现
async toggleFavorite(id: string) {
  const media = await this.findOne(id)
  media.isFavorite = !media.isFavorite     // 读 → 取反 → 写
  return this.mediaRepository.save(media)
}
```

两个问题叠加：

1. **并发丢更新**：同第 2 节。
2. **语义上就不幂等**：前端「批量收藏」用 `Promise.all` 并发调用（`GalleryView.vue:462`）。请求一次用户点了两次，或者网络重试，状态就会乱——toggle 两次等于没点。

```
用户点收藏 → 请求1 toggle → false→true
网络抖动重试 → 请求2 toggle → true→false   ← 用户以为收藏了，实际没有
```

### 解决方案 A：单条 SQL 原子翻转

```ts
// ✅ 现在的实现
await this.mediaRepository.createQueryBuilder()
  .update(Media)
  .set({ isFavorite: () => 'CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END' })
  .where('id = :id', { id })
  .execute()
```

读和写都在数据库里一句完成，不存在窗口。

### 解决方案 B：改成「显式设置目标值」（更推荐）

toggle 的根源问题是**调用方不表达目标状态**。改成 `setFavorite(id, true/false)`：

```ts
// ✅ 新增的 setFavorite，幂等
async setFavorite(id: string, isFavorite: boolean) {
  const res = await this.mediaRepository.update({ id }, { isFavorite })
  if (!res.affected) throw new NotFoundException('媒体不存在')
  return { id, isFavorite }
}
```

- 调用 N 次结果相同 → **天然幂等**，可以安全重试。
- 批量场景（`Promise.all([...ids].map(id => setFavorite(id, true)))`）不会互相干扰。

> **经验法则**：凡是「切换 / 递增 / 递减」这类基于当前值的操作，在 API 设计上都要警惕。能表达成「目标值」就表达成目标值。

---

## 4. 重复插入（Check-then-Insert）

### 项目中的例子：备注 upsert（旧代码）

```ts
// ❌ 旧实现 backend/src/notes/notes.service.ts
const existing = await this.notesRepository.findOne({ where: { mediaId } })
if (existing) {
  // ...修改
  return this.notesRepository.save(existing)
}
const note = this.notesRepository.create({ mediaId, ... })
return this.notesRepository.save(note)     // ← 两处并发都会走到这里
```

`note.entity.ts` 里 `media_id` **没有唯一约束**，所以：

```
时间 →
请求A: findOne(mediaId) → null
请求B:        findOne(mediaId) → null
请求A:                INSERT 一条
请求B:                          INSERT 又一条   ← 同一媒体两条备注
```

之后 `findByMedia` 用的是 `findOne`，拿到的可能是旧的那条，用户看到「刚写的故事不见了」。

### 解决方案：唯一索引 + 原子 upsert

**第一步，数据库层加约束**（这是根本，应用层判断只能作为友好提示）：

```ts
// backend/src/notes/entities/note.entity.ts
@Entity('notes')
@Index('UQ_notes_media_id', ['mediaId'], { unique: true })
export class Note { ... }
```

配套迁移：`backend/src/migrations/1796543800000-AddNoteUniqueIndex.ts`（会先清理历史重复数据再建索引）。

**第二步，用 `INSERT ... ON CONFLICT DO UPDATE`**：

```ts
// ✅ 现在的实现
await this.notesRepository.upsert(note, {
  conflictPaths: ['mediaId'],
  skipUpdateIfNoValuesChanged: true,
})
return this.notesRepository.findOneOrFail({ where: { mediaId } })
```

SQLite 生成的是 `INSERT ... ON CONFLICT("media_id") DO UPDATE SET ...`，插入和冲突处理在一条语句内完成，原子。

> **三层防线，缺一不可**的道理：
> 1. 前端：按钮防抖 / 禁用 — 减少概率
> 2. 服务层：前置查询 — 友好提示
> 3. **数据库：唯一索引 — 真正的保证**
>
> 只有第 3 层是可靠的。前两层都是为了体验，不是为了正确性。

### 项目中的另一个例子：注册

`auth.service.ts#register` 也是「先 findOne 再 save」。这里**允许**保留前置查询，因为：

- `users.username` / `users.email` 上已经有 `unique: true`（唯一索引兜底）。
- 并发时后插入者会被索引拦下，需要把 `SQLITE_CONSTRAINT_UNIQUE` **翻译成 409** 而不是 500。

```ts
// ✅ 现在的实现
try {
  saved = await this.usersRepository.save(user)
} catch (err: any) {
  const code = String(err?.driverError?.code || err?.code || '')
  if (code.startsWith('SQLITE_CONSTRAINT_UNIQUE')) {
    throw new ConflictException('用户名或邮箱已被注册')
  }
  throw err
}
```

**关键点**：只要加了唯一索引，就必须处理唯一约束异常的映射，否则并发场景用户看到的是 500。

---

## 5. 一次性资源 / Token 的重放

### 项目中的例子：重置密码（旧代码）

```ts
// ❌ 旧实现
const user = await this.usersRepository.findOne({ where: { resetToken: dto.token } })
if (!user || user.resetTokenExpires < new Date()) throw new BadRequestException(...)

user.passwordHash = await bcrypt.hash(dto.password, 10)
user.resetToken = null
await this.usersRepository.save(user)
```

同一个 reset token 被提交两次（用户狂点、或攻击者截获后重放），两次都会成功——因为「token 是否已被消费」的检查和清除之间存在窗口。

### 解决方案：条件更新消费 token

```ts
// ✅ 现在的实现
const res = await this.usersRepository.createQueryBuilder()
  .update(User)
  .set({ passwordHash, resetToken: null, resetTokenExpires: null })
  .where('id = :id AND reset_token = :token', { id: user.id, token: dto.token })
  .execute()

if (!res.affected) throw new BadRequestException('重置链接无效或已过期')  // 已被别人消费
```

`WHERE reset_token = :token` 让「token 仍有效」成为更新的前提条件，`affected = 0` 就是抢输了。

这是 **CAS 思想**在安全场景的应用，和第 1 节本质相同。

---

## 6. 多步骤操作的一致性（需要事务）

Check-then-Act 讲的是「条件与动作」，这里讲「**多个动作之间**」。

### 项目中的例子：删除相册（旧代码）

```ts
// ❌ 旧实现
await manager.createQueryBuilder()
  .update('media').set({ albumId: null }).where('album_id = :id', { id }).execute()   // 步骤1
await this.albumsRepo.remove(album)                                                   // 步骤2
```

如果步骤 1 成功、步骤 2 失败（进程崩溃、数据库锁超时），结果是一个**空相册还留着**——数据不一致。

### 解决方案：包进事务

```ts
// ✅ 现在的实现
await this.albumsRepo.manager.transaction(async (manager) => {
  await manager.createQueryBuilder()
    .update('media').set({ albumId: null }).where('album_id = :id', { id }).execute()
  await manager.delete(Album, { id })
})
```

要么都成功，要么都回滚。

**事务里必须使用 `manager`（事务连接），而不是 `this.xxxRepository`**——后者用的是连接池里的其他连接，不在事务内，回滚不会作用于它。这是 TypeORM 新手最常见的坑。

### 项目中的例子：删除媒体（文件 + 数据库）

```ts
// 现在是「先删库，再删文件」
const res = await this.mediaRepository.delete({ id: media.id })
if (!res.affected) return { message: '媒体已删除' }     // 幂等
for (const p of [media.originalPath, media.thumbnailPath]) { ... unlinkSync ... }
```

**文件系统不参与事务**，不可能原子。所以要在「两种失败模式」之间选一个更可接受的：

| 顺序 | 失败后果 | 严重程度 |
|---|---|---|
| 先删文件，后删库 | 库里有记录、文件没了 → **图片链接永久 404** | 严重，用户可见 |
| 先删库，后删文件 | 文件残留 → 占磁盘 | 轻微，可后台清理 |

所以选择「先删库」+ 文件删除失败只记日志 + 定期清扫任务（见 `todo.md`）。

> **通用原则**：涉及「数据库 + 外部系统（文件/消息队列/第三方 API）」时，接受最终一致性，用补偿任务兜底，不要指望事务。

---

## 7. 并发双删 → 500 而不是幂等

### 项目中的例子

```ts
// ❌ 旧实现
async remove(id: string) {
  const media = await this.findOne(id)        // 不存在直接抛 404
  await this.mediaRepository.remove(media)    // 并发时会抛 EntityNotFound
}
```

两个 DELETE 请求同时到达：

```
时间 →
请求A: findOne → 找到 → remove 成功
请求B:        findOne → 找到 → remove 抛错（记录已不存在）→ 500
```

用户视角：我点了删除，界面报“服务器内部错误”，刷新后发现其实删掉了。

### 解决方案：条件删除 + affected 判断

```ts
// ✅ 现在的实现
const res = await this.mediaRepository.delete({ id: media.id })
if (!res.affected) return { message: '媒体已删除' }    // 别人已经删了，按成功返回
```

**DELETE 天然幂等**：「已经不存在」和「刚刚被我删掉」对调用方是同一个结果。所以不要用 `findOne` 报 404，直接用影响行数。

> 同理已应用到 `UsersService.remove`。
>
> ⚠️ 注意：这个改动会让「删除不存在的 id」也返回成功。如果产品上需要区分，可以改成「先查 → 不存在返回 404 → 存在则条件删除 → affected=0 说明并发被删，仍返回 204/成功」。

---

## 8. 跨平台的隐式 bug：路径拼接

不算并发，但和并发排查一起发现，顺手记一下。

```ts
// ❌ 旧实现
const fp = join(process.cwd(), path.replace(/^\/+/, '').replace(/\//g, '\\'))
```

把 `/` 硬编码成 `\`。在 Windows 开发环境能跑，部署到 Linux 容器后 `existsSync(fp)` 恒为 `false`，**文件永远删不掉**，磁盘慢慢被吃满。

```ts
// ✅ 正确：交给 path.join 处理分隔符
const fp = join(process.cwd(), ...p.replace(/^\/+/, '').split('/'))
```

---

## 9. 文件系统操作里的 TOCTOU

### 项目中的例子

```ts
// ❌ 旧实现
function ensureDir(dir: string) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}
```

「检查不存在 → 创建」，两个并发请求都可能判定不存在，第二个 `mkdirSync` 抛 `EEXIST`。

```ts
// ✅ recursive: true 本身就是幂等的
function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true })
}
```

**TOCTOU** = Time-Of-Check To Time-Of-Use（检查时到使用时）。凡是「先判断文件/目录状态再操作」，都要想一下是不是有现成的幂等 API 可以替代。

同类：
- `if (existsSync(f)) unlinkSync(f)` → 直接 `try { unlinkSync(f) } catch (e) { if (e.code !== 'ENOENT') throw }`
- `if (!existsSync(f)) copyFile(...)` → `copyFile(..., COPYFILE_EXCL)` 让系统报错

---

## 10. 数据库连接层配置（SQLite 专项）

本项目用的是 `better-sqlite3`：**同步驱动、单连接**。这带来两个特性：

- ✅ 进程内天然串行，不会出现「同一进程两个事务同时写」
- ❌ **写操作会阻塞整个事件循环**；SQLite 默认的 `DELETE` journal 模式下读写互斥

### 现在的配置（`app.module.ts` / `data-source.ts`）

```ts
prepareDatabase: (db: any) => {
  db.pragma('journal_mode = WAL')     // 读不阻塞写、写不阻塞读
  db.pragma('busy_timeout = 5000')    // 遇到写锁等待 5s，而不是立刻 SQLITE_BUSY
  db.pragma('foreign_keys = ON')      // SQLite 默认关闭外键，显式打开
},
```

| PRAGMA | 作用 | 不开的后果 |
|---|---|---|
| `journal_mode = WAL` | 预写日志，读写并发 | 一个慢查询会阻塞所有写入 |
| `busy_timeout` | 锁竞争时等待而非立即失败 | 并发写直接抛 `SQLITE_BUSY` |
| `foreign_keys` | 强制外键约束 | 实体上的 `onDelete: 'CASCADE'` **不生效**，产生孤儿数据 |

> `foreign_keys = ON` 是个容易忽略的点：SQLite **默认不检查外键**。所以即使 `Note` 上写了 `onDelete: 'CASCADE'`，删掉 media 后备注也不会被级联删除。打开后才会生效——但如果历史数据里已经有孤儿记录，打开时会报错，需要先清理。

### 什么时候该换数据库

SQLite 适合本项目的规模（家庭相册、少量用户）。以下任一条件成立就该考虑 PostgreSQL / MySQL：

- 需要多实例部署（水平扩容）
- 写入 QPS 持续较高（同步驱动会阻塞事件循环）
- 需要行级锁 / 复杂事务隔离级别
- 单表数据量超过百万级且频繁写入

---

## 11. 进程内共享状态

### 项目中安全的部分

- `TraceIdMiddleware`：每个请求生成 `req.traceId`，是**请求级**对象，天然隔离。
- `req._auditLogged`：同上，请求对象上的标记。
- `notes.service.ts#getAllTags` 里的 `new Map()`：**请求内局部变量**，方法返回即销毁，无共享。
- JWT 验签、Guard：纯函数式，无状态。

### 需要警惕的部分

```ts
// OperationLogService 的定时清理
private cleanupTimer: NodeJS.Timeout | null = null

onModuleInit() {
  this.cleanupTimer = setInterval(() => this.cleanupOldLogs(), CLEANUP_INTERVAL_MS)
}
```

单实例没问题。**多实例部署时每个实例都会跑一遍**——本例中 `DELETE` 是幂等的所以不破坏数据，只是重复劳动。如果有「发邮件」「扣款」这类不幂等的定时任务，就需要分布式锁。

另外这个 `setInterval` 没做重入保护：如果一次清理耗时超过 24h（理论上可能，比如表巨大），会叠加执行。可以加个运行标志：

```ts
private running = false
private async tick() {
  if (this.running) return
  this.running = true
  try { await this.cleanupOldLogs() } finally { this.running = false }
}
```

### 前端也有一份状态共享

`GalleryView.vue` 的 `selectedIds` 用 `Set` 存选中项：

```ts
function toggleSelect(media, e) {
  const set = selectedIds.value
  if (set.has(media.id)) set.delete(media.id)
  else set.add(media.id)
  selectedIds.value = new Set(set)      // ✅ 必须重新赋值才能触发 Vue 响应式
}
```

Vue 3 的 `ref` 对 `Set` 的 `.add/.delete` **不会自动触发更新**（引用没变），所以必须 `selectedIds.value = new Set(set)` 换一个新对象。这是「响应式 vs 可变对象」的并发体现——同一份数据被多处读取，静默修改不会通知观察者。

---

## 12. 上传/计算密集型任务的并发

### 项目中的例子：`media.service.ts#upload`

一次上传要经过：`copy 到 tmp` → `sharp 读尺寸` → `ffprobe 读时长` → `exifr 读 EXIF` → `rename 到目标目录` → `sharp/ffmpeg 生成缩略图` → `入库`。

并发风险点：

1. **文件名冲突**：`${Date.now()}_${randomUUID().slice(0, 8)}`。`Date.now()` 撞车很常见，但后面 8 位 UUID（32 bit 随机）在低并发下足够。严格说仍有冲突可能，直接把整个 `randomUUID()` 用上更稳妥。
2. **临时文件泄漏**：中间任何一步抛错，`tmpPath` 和 `file.path` 都留在磁盘上。**已修复**——`sharp`/`ffmpeg` 失败和入库失败都会清理。
3. **CPU 打满**：`sharp` 和 `ffmpeg` 是原生库/子进程，同时上传 20 个 50MB 视频会让进程卡死。**需要并发限流**：

```ts
// 简单的信号量
const LIMIT = 2
let active = 0
const queue: Array<() => void> = []

async function withLimit<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= LIMIT) await new Promise<void>((r) => queue.push(r))
  active++
  try { return await fn() } finally { active--; queue.shift()?.() }
}
```

或者更彻底：上传后只入库，缩略图交给队列异步生成（用户先看到占位图）。

---

## 13. 通用检查清单

写代码时过一遍这几个问题：

### 写操作

- [ ] 这是「读 → 判断 → 写」吗？能否把判断放进 `WHERE`？
- [ ] 用了 `findOne` + `save` 吗？能否改成 `update(id, 部分字段)`？
- [ ] 是「切换 / 自增 / 自减」吗？能否改成「设置目标值」？
- [ ] 用了 `res.affected` 判断结果吗？`affected = 0` 时返回什么？
- [ ] 「不存在」时返回 404 还是幂等成功？取决于 DELETE 还是 POST。

### 数据完整性

- [ ] 业务上的「唯一」关系，数据库有唯一索引吗？
- [ ] 有唯一索引的地方，捕获 `SQLITE_CONSTRAINT_UNIQUE` 并映射成 409 了吗？
- [ ] 多个写操作需要一起成功吗？用 `manager.transaction` 了吗？
- [ ] 事务里用的是 `manager` 还是 `this.repository`？（必须是前者）

### 外部资源

- [ ] 顺序是「先改数据库还是先改外部资源」？失败后的后果哪个更可接受？
- [ ] 提交了不可回滚的操作（发邮件、调第三方）吗？考虑 outbox 模式。
- [ ] 有补偿/清扫任务兜底吗？

### 运行时

- [ ] 用了 `existsSync` 之类的「先检查」吗？能否换成幂等 API？
- [ ] 有进程级可变状态（定时器、缓存 Map、计数器）吗？多实例会不会出问题？
- [ ] 有 CPU 密集操作（图片处理、加解密、大 JSON 解析）吗？需要限流。

---

## 14. 快速参考：问题类型 → 解法

| 问题 | 特征 | 解法 | 本项目实例 |
|---|---|---|---|
| Check-then-Act | `if (查)` 然后 `改` | 条件写进 `WHERE` + `affected` | `albums.service.ts#addMedia` |
| Lost Update | `findOne` → 改字段 → `save` | 单字段 `update()` / 乐观锁 | `users.service.ts#updateProfile` |
| 非幂等切换 | `x = !x` | 原子 `CASE WHEN` 或改目标值 API | `media.service.ts#toggleFavorite` |
| 重复插入 | 先查无 → 插入 | 唯一索引 + `upsert` | `notes.service.ts#upsert` |
| Token 重放 | 检查后清除 | 条件更新消费 | `auth.service.ts#resetPassword` |
| 多步不一致 | 两次独立写 | `transaction` | `albums.service.ts#remove` |
| 并发双删 500 | `findOne` 后再 `remove` | `delete` + `affected` 幂等 | `media.service.ts#remove` |
| TOCTOU 文件 | `existsSync` 后操作 | 幂等 API / catch ENOENT | `media.service.ts#ensureDir` |
| 读写互斥 | SQLite 默认模式 | `WAL` + `busy_timeout` | `app.module.ts` |
| CPU 打满 | 同步原生库/子进程 | 信号量限流 / 异步队列 | `media.service.ts#upload` |

---

## 15. 最后：并发问题的测试方法

手工测不出来——窗口通常只有几毫秒。三种可行方法：

### 方法一：并发脚本（最快见效）

```js
// 用 Promise.all 同时发 20 个请求
const results = await Promise.all(
  Array.from({ length: 20 }, () => fetch('http://localhost:3000/api/media/xxx/favorite', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
  }).then(r => r.status))
)
// 期望：全部 200，且最终 isFavorite 状态 = 20 % 2 === 0 ? false : true
```

对 `addMedia` 这类有冲突语义的接口，期望是「1 个成功，其余 409」，而不是「多个都成功」。

### 方法二：在代码里插延迟放大器

临时在「读」和「写」之间加 `await new Promise(r => setTimeout(r, 100))`，把毫秒级窗口放大到秒级，手工点击就能复现。**验证完必须删掉。**

### 方法三：事务隔离级别测试

写完 `transaction` 后，在事务中间 `throw new Error()`，确认数据确实回滚了，而不是部分生效。

> CI 里可以加一条冒烟测试：`Promise.all([...20]).filter(r => r.status === 500).length === 0`。至少要保证并发不产生 500 和重复数据。
