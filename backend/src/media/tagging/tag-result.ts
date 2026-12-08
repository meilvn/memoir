/** 本地打标的输入与结果契约。原图/原视频不进入任何远程 LLM。 */

export interface TagInput {
  mediaId: string
  /** 本机绝对路径（优先缩略图/视频帧，避免读原图） */
  filePath: string
  mediaType: 'PHOTO' | 'VIDEO'
  exifData?: Record<string, any> | null
}

export interface TagLocation {
  city?: string | null
  country?: string | null
  lat?: number | null
  lon?: number | null
}

export interface TagResult {
  aiTags: string[]
  sceneSummary: string | null
  sceneCategory: string | null
  emotionalTone: string | null
  location: TagLocation | null
  significance: string | null
}

export interface VisionProvider {
  readonly name: string
  tag(input: TagInput): Promise<TagResult>
}
