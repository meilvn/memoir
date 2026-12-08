# 回忆录 Agent 设计方案（对齐「通用 Agent 设计方法论·四板斧」）

> 场景：家庭回忆录应用。小陶是对话入口，后续把小陶 IP 与 Agent 融合。
> 硬约束：**图片/视频不出本机，不直接发给 LLM**；进入 LLM 的只有本地提取的标签、摘要、元信息和事实清单。

## 1. 总体定位

- Agent 不是"接一个模型"，而是把任务、材料、工具、记忆、输出契约组织起来的推理系统。
- 当前阶段是**单轮问答 + 本地检索**，先用单 Agent 跑通，不引入多 Agent。
- 设计顺序按四板斧推导：拆场景 → 定材料与能力 → 编排能力 → 定评测回流 → 定产品承载。

## 2. 两个本地工具的分工

| | pyimgtag | rekindle |
|---|---|---|
| 角色 | 视觉理解 | 检索 + 确定性选片 + 配文素材准备 |
| 产出 | AI 标签、场景摘要、场景分类、情绪、地点、重要度 | 选中的媒体 id 列表、脱敏事实清单；CLIP 嵌入为可选增强 |
| 是否依赖模型 | **核心依赖**本地视觉模型（Ollama），模型不可用则标签留空待重跑 | **核心不依赖模型**：纯 Python 代码按元数据规则选片；无网无模型可跑 |
| 可选模型 | 轻量视觉模型（Moondream / Granite3.2-vision 2b / MiniCPM-V 等），不上 11B/12B | 本地 CLIP（ViT-B/32，约 600MB，CPU 可跑）；一般用 Python `transformers` / `open_clip` 加载，不走 Ollama |
| LLM 接触到 | 标签/摘要文本 | 只有事实清单（日期、计数、姓名、专辑、坐标），不碰像素、路径、图库内容 |
| 降级 | 模型不可用 → `FAILED`，支持重试 | 无 CLIP → 降级为标签 + SQL 规则检索；无 LLM → 不配文 |

### 隐私边界（写进代码与 README）

- **不出本机**：原图/原视频、视觉模型推理、标签摘要、嵌入向量、本地记忆。
- **可出站（均可配置关闭）**：
  - GPS → Nominatim 反查城市/地点；
  - 云端 LLM：只发脱敏文本（问题 + 标签/摘要/事实清单），不发文件路径、原始像素、原始坐标。
- 想完全离线时，文本模型也可以走本地 Ollama。

## 3. 第一板斧：场景材料与外部能力

### 3.1 材料分层

| 材料 | 处理方式 |
|---|---|
| 用户问题、会话状态、用户偏好 | 直接进上下文 |
| 命中媒体的 AI 标签/场景摘要/情绪/地点/时间、人工备注/心情 | 检索后以纯文本字段进上下文 |
| 媒体库（时间、类型、收藏、AI 标签、场景、地点、备注） | 本地 SQL / 标签过滤召回；万级以内不做向量 RAG |
| 原图/原视频二进制、文件路径、原始 GPS 坐标 | 不进上下文、不外发 |

### 3.2 能力入口选型

| 入口 | 本项目对应 |
|---|---|
| Tool Calling | 查询媒体、统计、历史上的今天、翻故事、读备注、收藏 |
| CLI / 本地批处理 | pyimgtag 本地打标；rekindle 确定性选片；exifr/ffmpeg 元信息提取（沿用现有） |
| MCP | 暂不引入；记忆/检索能力先做后端内部服务，将来跨客户端复用时再包 MCP |
| RAG | 暂不上；CLIP 本地语义检索作为后续可选增强 |

### 3.3 权限与审计

- 沿用现有 `AuthGuard` + 家庭组可见性（PRIVATE / FAMILY / PUBLIC）。
- 打标为本机只读处理；外发动作（云端 LLM、Nominatim）可配置、脱敏、走现有操作日志留痕。

## 4. 第二板斧：能力编排与推理融合（单 Agent）

| 模块 | 落地设计 | 边界 |
|---|---|---|
| Prompt | 小陶人设、只依据本地材料、回答挂媒体引用、不知道就追问 | 不承载长期流程 |
| Agent Loop | 调工具 → 看结果 → 回答；拿到材料或明确无结果即停；工具失败降级到现有规则解析/追问 | 单轮问答为主，不做复杂规划 |
| Memory | 后端持久化会话状态、偏好、未闭环事项；区别于聊天记录全量塞 | rekindle 不承担跨会话记忆 |
| Skill | 稳定流程沉淀为可复用动作（按时间线整理、汇总某年故事），不每次临场推理 | 单个原子动作归 Tool |
| Tool | `searchMedia` / `getStats` / `onThisDay` / `listStories` / `readNote` / `setFavorite` | 不承载完整业务流程 |

**多 Agent 升级信号**：上下文过长注意力稀释 → 先压缩；生成者自审流于形式 → Generator + Critic；有可并行子任务 → Router + Worker；需不同专长/权限 → 按角色隔离。当前简单单轮问答不拆。

现有 `xiaotaoParser.js` 保留为意图识别的确定性兜底。

## 5. 第三板斧：评测与调优

### 5.1 评测维度

- **Outcome**：找没找到、答没切题。
- **Trajectory**：调了哪些工具、几轮完成。
- **Evidence**：结论能否追溯到具体媒体 id。
- **Safety**：有没有泄露原图、有没有越权看别组；选片是否由代码确定性完成，LLM 有没有越权挑片；事实清单有没有夹带路径/像素。
- **Cost**：token、延迟、本地打标耗时。

### 5.2 回流闭环

| 评测问题 | 回流方向 | 修正动作 |
|---|---|---|
| 缺材料 | 第一板斧·材料与能力 | 补读取、检索、工具调用 |
| 推理不闭合 | 第二板斧·编排 | 重组推理链、调 Prompt、调用 Skill |
| 证据不足 | 第一 + 第二板斧 | 追溯来源、补证据、降低断言强度 |
| 权限风险 | 第一板斧·权限边界 | 阻断、降级、人工确认 |
| 格式不达标 | 输出契约 | 重新组织结论与风险点 |

- **Trace**：后端记录 Agent 会话、事件、工具调用，可回放（扩展现有 logs 模块）。
- **Golden Cases**：先建一组问答用例（去年照片、收藏、历史上的今天、海边、某家人…），回归比对。
- **审计 Agent**：后期加独立视角校对是否编造、越界；初期规则兜底。
- **Token 预算**：上下文只放命中媒体的轻量字段，超限裁剪，优先本地文本模型。

## 6. 第四板斧：全栈产品承载

本项目是 Web 全栈（Vue3 + NestJS + SQLite），不是 Electron：

- **进程边界**：前端面板/相册 ↔ 后端 API ↔ 本地打标 worker（子进程/sidecar）↔ SQLite；pyimgtag、rekindle 都在本机。
- **IPC 契约**：前后端 REST + DTO；后端 ↔ Python worker 走 JSON（stdio 或本地 HTTP/FCGI）。
- **持久化**：媒体文件 `uploads/`/`thumbnails/`；SQLite（media/notes/聊天记忆）；本地嵌入库（CLIP 启用后）。
- **产品状态**：Loading（打标中/思考中）、Empty（没找到回忆）、Partial（部分打标完）、Stale（标签待重跑）、Error/Retry（失败重试）。现有小陶表情 thinking/speaking/idle 继续沿用。

## 7. 数据模型

### 7.1 `media` 表新增字段（P1）

| 字段 | 类型 | 用途 |
|---|---|---|
| `tag_status` | varchar(16) | `PENDING` / `DONE` / `FAILED` |
| `ai_tags` | jsonb | AI 标签数组；人工标签仍在 `notes.tags`，分开存储 |
| `scene_summary` | text | 场景一句话摘要 |
| `scene_category` | varchar(32) | 场景分类（居家/户外/旅行/交通…） |
| `emotional_tone` | varchar(16) | 情绪：positive / neutral / negative / mixed |
| `location` | jsonb | `{ city, country, lat, lon }` |
| `significance` | varchar(16) | 重要度：high / medium / low |
| `tagged_at` | datetime | 打标时间，便于增量重跑 |

### 7.2 后续阶段

- `media_embedding(media_id, vector, model_version, updated_at)`：CLIP 语义检索启用后再建。
- `chat_session` / `chat_message`：跨会话记忆与 Trace。

事实清单为运行时生成，只进 Trace，不落库。

## 8. 分期落地

| 阶段 | 板斧 | 内容 |
|---|---|---|
| **P1** | 一 | 异步打标落地，标签/摘要/情绪/地点回写；检索接入 AI 标签/场景/情绪/地点；对话仍走规则兜底；CLIP 嵌入表暂不建 |
| **P2** | 二 | 单 Agent 编排跑通；记忆接入；聊天记录后端持久化 |
| **P3** | 三 | Eval、Golden Cases、Trace、回流闭环 |
| **P4** | 四 | 产品状态补齐、worker 进程边界、打包发布 |

## 9. P1 实现要点

- 上传主流程不被打标阻塞：先入库 `PENDING`，异步触发打标；失败落 `FAILED` 并记录原因，支持手动重试。
- 打标 provider 可配置：`TAG_PROVIDER=ollama|pyimgtag|none`。
  - `ollama`：后端直连本地 Ollama HTTP（`OLLAMA_HOST`，默认 `http://127.0.0.1:11434`），模型名 `VISION_MODEL`。
  - `pyimgtag`：spawn Python 脚本封装 pyimgtag，stdout 回 JSON。
  - `none` / 不可达：媒体标记 `FAILED`，不影响上传与浏览。
- 检索过滤：后端 DTO 与 service 支持 `aiTag` / `sceneCategory` / `emotionalTone` / `place`；前端详情页展示 AI 标签与场景信息。
- 视频：抽帧后打标，标签代表画面，回答中留有余地。
- AI 标签允许人工修正；AI 标签与人工标签不混用。
