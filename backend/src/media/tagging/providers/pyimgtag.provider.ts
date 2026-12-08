import { execFile } from 'child_process'
import { join } from 'path'
import { VisionProvider, TagInput, TagResult } from '../tag-result'

const SCRIPT_PATH = join(process.cwd(), 'scripts', 'tag_media.py')
const TIMEOUT_MS = 40_000

/**
 * 通过 Python 脚本封装 pyimgtag 完成本地打标。
 * 脚本约定：stdout 最后一行输出 TagResult 对应的 JSON；失败时退出码非 0 并写 stderr。
 * pyimgtag 与依赖未安装时，上层会把媒体落为 FAILED，不影响上传与浏览。
 */
export class PyimgtagProvider implements VisionProvider {
  readonly name = 'pyimgtag'

  private runScript(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        process.env.PYTHON_BIN || 'python',
        [SCRIPT_PATH, ...args],
        { timeout: TIMEOUT_MS, cwd: process.cwd() },
        (err, stdout, stderr) => {
          if (err) {
            reject(new Error(`pyimgtag 脚本失败: ${stderr?.toString().trim() || err.message}`))
            return
          }
          resolve(stdout.toString().trim())
        },
      )
    })
  }

  async tag(input: TagInput): Promise<TagResult> {
    const stdout = await this.runScript([input.filePath, input.mediaType])
    const lines = stdout.split(/\r?\n/).filter(Boolean)
    if (!lines.length) throw new Error('pyimgtag 脚本无输出')

    let parsed: Record<string, any>
    try {
      parsed = JSON.parse(lines[lines.length - 1])
    } catch {
      throw new Error('pyimgtag 输出不是合法 JSON')
    }

    const tags = Array.isArray(parsed.aiTags)
      ? parsed.aiTags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 5)
      : []

    return {
      aiTags: tags,
      sceneSummary: parsed.sceneSummary ? String(parsed.sceneSummary).slice(0, 80) : null,
      sceneCategory: parsed.sceneCategory ? String(parsed.sceneCategory) : null,
      emotionalTone: parsed.emotionalTone ? String(parsed.emotionalTone) : null,
      location: parsed.location ?? null,
      significance: parsed.significance ? String(parsed.significance) : null,
    }
  }
}
