import { readFileSync } from 'fs'
import { VisionProvider, TagInput, TagResult, TagLocation } from '../tag-result'

const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434'
const VISION_MODEL = process.env.VISION_MODEL || 'minicpm-v'
const TIMEOUT_MS = 40_000

const SCENE_CATEGORIES = ['居家室内', '户外休闲', '户外旅行', '交通', '其他']
const EMOTIONAL_TONES = ['positive', 'neutral', 'negative', 'mixed']
const SIGNIFICANCE = ['high', 'medium', 'low']

const PROMPT = [
  '你是家庭照片/视频的本地打标助手。只根据画面内容输出 JSON，不要编造画面中没有的人物姓名、地点。',
  '字段：',
  '- tags: 1-5 个简短中文标签（名词/场景/活动），字符串数组',
  '- scene_summary: 一句话场景描述，不超过 40 字',
  '- scene_category: 居家室内 / 户外休闲 / 户外旅行 / 交通 / 其他 之一',
  '- emotional_tone: positive / neutral / negative / mixed 之一',
  '- significance: high / medium / low 之一',
  '只输出 JSON 对象，不要解释。',
].join('\n')

/** 从模型返回文本里提取 JSON 对象，兼容 ```json 围栏 */
function extractJson(text: string): Record<string, any> {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = (fenced?.[1] || text).trim()
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('模型未返回 JSON')
  }
  return JSON.parse(candidate.slice(start, end + 1))
}

function pickEnum(value: unknown, allowed: string[]): string | null {
  const v = String(value || '').trim()
  return allowed.includes(v) ? v : null
}

/**
 * 直连本地 Ollama 视觉模型打标。模型与图片都留在本机，不经过任何远程服务。
 * 不可达或模型返回异常时抛错，由上层落 FAILED。
 */
export class OllamaProvider implements VisionProvider {
  readonly name = 'ollama'

  async tag(input: TagInput): Promise<TagResult> {
    let imageBase64: string
    try {
      imageBase64 = readFileSync(input.filePath).toString('base64')
    } catch (e: any) {
      throw new Error(`读取输入图失败: ${e?.message}`)
    }

    let resp: Response
    try {
      resp = await fetch(`${OLLAMA_HOST}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: VISION_MODEL,
          prompt: PROMPT,
          images: [imageBase64],
          stream: false,
          format: 'json',
          options: { temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (e: any) {
      throw new Error(`Ollama 不可达（${OLLAMA_HOST}）: ${e?.message}`)
    }

    if (!resp.ok) {
      throw new Error(`Ollama 返回 ${resp.status}: ${await resp.text().catch(() => '')}`)
    }

    const body = await resp.json().catch(() => ({}))
    const parsed = extractJson(String(body.response || ''))

    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 5)
      : []

    const location: TagLocation = {
      city: null,
      country: null,
      lat: null,
      lon: null,
    }

    return {
      aiTags: tags,
      sceneSummary: String(parsed.scene_summary || '').trim().slice(0, 80) || null,
      sceneCategory: pickEnum(parsed.scene_category, SCENE_CATEGORIES),
      emotionalTone: pickEnum(parsed.emotional_tone, EMOTIONAL_TONES),
      location,
      significance: pickEnum(parsed.significance, SIGNIFICANCE),
    }
  }
}
