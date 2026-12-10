/* eslint-disable */
/**
 * 3D 中国旅行地图测试素材种子脚本（V3-C1）
 * ------------------------------------------------------------------
 * 幂等追加：不清空现有数据，按 content_hash 去重。
 * 从 Wikimedia Commons 拉取真实中国城市风景照与旅行短视频，
 * 写入 uploads/、thumbnails/（含 s200/s400/s800/s1600 四档），
 * 并写入带 location / taken_at / scene_summary 的 media 记录与配套旅行故事、相册。
 *
 * 用法：node seed-travel-demo.js
 */
const { existsSync, mkdirSync, copyFileSync, statSync, readFileSync, rmSync } = require('fs')
const { join, extname } = require('path')
const { randomUUID, createHash } = require('crypto')
const { execFileSync } = require('child_process')
const Database = require('better-sqlite3')
const sharp = require('sharp')

const ROOT = process.cwd()
const UPLOAD_DIR = join(ROOT, 'uploads')
const THUMB_DIR = join(ROOT, 'thumbnails')
const CACHE_DIR = join(ROOT, '.seed-cache', 'travel')
const DB_PATH = join(ROOT, process.env.DATABASE_PATH || './family_memoir.db')
const THUMB_SIZES = [200, 400, 800, 1600]

const ensureDir = (dir) => mkdirSync(dir, { recursive: true })

const TRAVEL_ITEMS = [
  // 北京
  {
    key: 'beijing_greatwall',
    city: '北京',
    lat: 39.9042,
    lon: 116.4074,
    date: '2024-10-02 10:30:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '北京_金山岭长城秋色.jpg',
    summary: '秋高气爽登临长城，群山起伏层林尽染',
    tags: ['长城', '秋游', '北京'],
    note: '国庆全家早起避开人潮，沿着长城一路走过三座敌楼，秋风吹得很舒服。',
    mood: '😊',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a4/GreatWall6.jpg/1280px-GreatWall6.jpg',
  },
  {
    key: 'beijing_forbidden_city',
    city: '北京',
    lat: 39.9042,
    lon: 116.4074,
    date: '2024-10-03 17:45:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '北京_故宫夕阳.jpg',
    summary: '傍晚金光洒满紫禁城红墙琉璃瓦',
    tags: ['故宫', '落日', '古建'],
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Sunset_of_the_Forbidden_City_2006.JPG/1280px-Sunset_of_the_Forbidden_City_2006.JPG',
  },

  // 上海
  {
    key: 'shanghai_pudong',
    city: '上海',
    lat: 31.2304,
    lon: 121.4737,
    date: '2025-05-02 16:20:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '上海_陆家嘴黄浦江畔.jpg',
    summary: '黄浦江两岸晴空与陆家嘴现代天际线',
    tags: ['外滩', '陆家嘴', '上海'],
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bc/Shanghai_skyline_waterfront_pudong_5166168_69_70.jpg/1280px-Shanghai_skyline_waterfront_pudong_5166168_69_70.jpg',
  },
  {
    key: 'shanghai_bund_night',
    city: '上海',
    lat: 31.2304,
    lon: 121.4737,
    date: '2025-05-02 20:15:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '上海_外滩璀璨夜色.jpg',
    summary: '外滩江畔华灯初上，流光溢彩的浦江夜景',
    tags: ['夜景', '外滩', '城市'],
    note: '晚饭后在外滩吹着江风散步，拍下这幅灯火辉煌的浦江夜景。',
    mood: '🎉',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/The_Bund_at_night%2C_Shanghai%2C_Aug_10_2023.jpg/1280px-The_Bund_at_night%2C_Shanghai%2C_Aug_10_2023.jpg',
  },
  {
    key: 'shanghai_skyline_video',
    city: '上海',
    lat: 31.2304,
    lon: 121.4737,
    date: '2025-05-02 21:00:00',
    type: 'VIDEO',
    favorite: 1,
    filename: '上海_浦江夜景延时.webm',
    summary: '高空延时记录城市夜色与车水马龙',
    tags: ['夜景', '延时', '视频'],
    fallbackThumbKey: 'shanghai_bund_night',
    url: 'https://upload.wikimedia.org/wikipedia/commons/d/d5/City_skyline_%28time_lapse%29.webm',
  },

  // 杭州
  {
    key: 'hangzhou_westlake',
    city: '杭州',
    lat: 30.2741,
    lon: 120.1551,
    date: '2024-04-06 15:10:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '杭州_西湖雷峰夕照.jpg',
    summary: '清明时节游西湖，远眺雷峰塔倒映碧波',
    tags: ['西湖', '雷峰塔', '春游'],
    note: '四月的西湖微风拂柳，在苏堤租了船缓缓划过雷峰塔下。',
    mood: '❤️',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Leifeng_Pagoda_at_West_Lake_%28Xi_Hu%29%2C_Hangzhou_%282790906793%29.jpg/1280px-Leifeng_Pagoda_at_West_Lake_%28Xi_Hu%29%2C_Hangzhou_%282790906793%29.jpg',
  },

  // 青岛
  {
    key: 'qingdao_zhanqiao',
    city: '青岛',
    lat: 36.0671,
    lon: 120.3826,
    date: '2025-07-18 11:20:00',
    type: 'PHOTO',
    favorite: 0,
    filename: '青岛_栈桥海风.jpg',
    summary: '夏日青岛栈桥延伸入海，海天一色',
    tags: ['栈桥', '海滨', '青岛'],
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b7/Qingdao_Zhan_Qiao.jpg/1280px-Qingdao_Zhan_Qiao.jpg',
  },
  {
    key: 'qingdao_waves_video',
    city: '青岛',
    lat: 36.0671,
    lon: 120.3826,
    date: '2025-07-18 17:30:00',
    type: 'VIDEO',
    favorite: 0,
    filename: '青岛_海边踏浪实拍.webm',
    summary: '傍晚海边听涛踏浪的轻快瞬间',
    tags: ['大海', '浪花', '夏游'],
    fallbackThumbKey: 'qingdao_zhanqiao',
    url: 'https://upload.wikimedia.org/wikipedia/commons/9/9b/Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm',
  },

  // 成都
  {
    key: 'chengdu_panda',
    city: '成都',
    lat: 30.5728,
    lon: 104.0668,
    date: '2025-03-22 09:40:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '成都_大熊猫基地萌趣.jpg',
    summary: '一大早看滚滚们悠闲啃竹子，太治愈了',
    tags: ['大熊猫', '成都', '亲子'],
    note: '赶在开园第一批进熊猫基地，正好遇上大熊猫最活跃的早餐时间！',
    mood: '😂',
    url: 'https://upload.wikimedia.org/wikipedia/commons/5/54/Chengdu-pandas-d10.jpg',
  },
  {
    key: 'chengdu_jinli',
    city: '成都',
    lat: 30.5728,
    lon: 104.0668,
    date: '2025-03-22 19:20:00',
    type: 'PHOTO',
    favorite: 0,
    filename: '成都_锦里古街红灯笼.jpg',
    summary: '烟火气十足的锦里古街与茶馆灯火',
    tags: ['锦里', '美食', '古街'],
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Jinli_Street_-_Chengdu%2C_China_-_DSC05396.jpg/1280px-Jinli_Street_-_Chengdu%2C_China_-_DSC05396.jpg',
  },

  // 西安
  {
    key: 'xian_terracotta',
    city: '西安',
    lat: 34.3416,
    lon: 108.9398,
    date: '2023-10-04 10:15:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '西安_秦兵马俑震撼瞬间.jpg',
    summary: '近距离感受千年大秦军阵的历史厚重',
    tags: ['兵马俑', '历史', '西安'],
    url: 'https://upload.wikimedia.org/wikipedia/commons/e/eb/Terracotta_army_xian_embedded_warrior.jpg',
  },
  {
    key: 'xian_pagoda',
    city: '西安',
    lat: 34.3416,
    lon: 108.9398,
    date: '2023-10-04 16:40:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '西安_大雁塔盛唐风韵.jpg',
    summary: '午后阳光下的大雁塔古朴庄严',
    tags: ['大雁塔', '古都', '西安'],
    note: '在西安待了四天，从兵马俑逛到大雁塔广场，吃遍了肉夹馍和泡馍。',
    mood: '😊',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ef/Wild_goose_pagoda_xian_china.jpg/1280px-Wild_goose_pagoda_xian_china.jpg',
  },

  // 三亚
  {
    key: 'sanya_yalongbay',
    city: '三亚',
    lat: 18.2528,
    lon: 109.5119,
    date: '2026-01-25 14:30:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '三亚_亚龙湾碧海白沙.jpg',
    summary: '冬日躲进北纬 18 度的暖阳与亚龙湾果冻海',
    tags: ['海滩', '三亚', '度假'],
    note: '春节前全家来三亚过暖冬，海水清澈见底，沙子又细又软。',
    mood: '❤️',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/Yalong_Bay_-_panoramio.jpg/1280px-Yalong_Bay_-_panoramio.jpg',
  },
  {
    key: 'sanya_beach_video',
    city: '三亚',
    lat: 18.2528,
    lon: 109.5119,
    date: '2026-01-26 16:45:00',
    type: 'VIDEO',
    favorite: 1,
    filename: '三亚_热带海浪实拍.webm',
    summary: '洁白浪花轻拍热带沙滩，阳光耀眼',
    tags: ['海浪', '沙滩', '视频'],
    fallbackThumbKey: 'sanya_yalongbay',
    url: 'https://upload.wikimedia.org/wikipedia/commons/1/16/Waves_at_Hikkaduwa_beach%2C_Sri_Lanka.webm',
  },

  // 丽江
  {
    key: 'lijiang_oldtown',
    city: '丽江',
    lat: 26.855,
    lon: 100.2278,
    date: '2024-08-11 20:30:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '丽江_古城夜色灯火.jpg',
    summary: '青石板与流水人家，夜色中的丽江古城',
    tags: ['丽江古城', '云南', '夜景'],
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/74/1_lijiang_old_town_night.jpg/1280px-1_lijiang_old_town_night.jpg',
  },
  {
    key: 'lijiang_snowmountain',
    city: '丽江',
    lat: 26.855,
    lon: 100.2278,
    date: '2024-08-12 11:10:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '丽江_玉龙雪山蓝天.jpg',
    summary: '玉龙雪山巍峨矗立在云端之下',
    tags: ['玉龙雪山', '雪山', '丽江'],
    note: '运气特别好，整座玉龙雪山完全露出真容，蓝天白云美得像画一样。',
    mood: '😮',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Lijiang_Yunnan_China-Stage-of-Jade-Dragon-Mountain-Theatre-01.jpg/1280px-Lijiang_Yunnan_China-Stage-of-Jade-Dragon-Mountain-Theatre-01.jpg',
  },

  // 拉萨
  {
    key: 'lhasa_potala',
    city: '拉萨',
    lat: 29.6525,
    lon: 91.1721,
    date: '2025-09-14 10:05:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '拉萨_布达拉宫晴空.jpg',
    summary: '湛蓝高原晴空下雄伟圣洁的布达拉宫',
    tags: ['布达拉宫', '西藏', '拉萨'],
    note: '终于圆梦西藏，站在布达拉宫广场仰望红白宫殿那一刻热泪盈眶。',
    mood: '❤️',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/Potala.jpg/1280px-Potala.jpg',
  },
  {
    key: 'lhasa_namtso',
    city: '拉萨',
    lat: 29.6525,
    lon: 91.1721,
    date: '2025-09-15 14:20:00',
    type: 'PHOTO',
    favorite: 1,
    filename: '拉萨_纳木错圣湖云影.jpg',
    summary: '海拔 4700 米的纳木错湖水如蓝宝石般澄澈',
    tags: ['纳木错', '高原湖泊', '西藏'],
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/58/Namtso-and-holy-rock.jpg/1280px-Namtso-and-holy-rock.jpg',
  },
  {
    key: 'lhasa_sunrise_video',
    city: '拉萨',
    lat: 29.6525,
    lon: 91.1721,
    date: '2025-09-16 06:50:00',
    type: 'VIDEO',
    favorite: 1,
    filename: '拉萨_高原雪山日出.webm',
    summary: '清晨云海翻涌，高原雪山迎来第一缕金光',
    tags: ['日出', '雪山', '视频'],
    fallbackThumbKey: 'lhasa_potala',
    url: 'https://upload.wikimedia.org/wikipedia/commons/0/02/Sunrise_from_mountains.webm',
  },
]

function downloadFile(url, dest, isVideo) {
  const minBytes = isVideo ? 80 * 1024 : 8 * 1024
  if (existsSync(dest) && statSync(dest).size >= minBytes) return dest

  for (let i = 1; i <= 3; i++) {
    try {
      if (existsSync(dest)) rmSync(dest)
      execFileSync(
        'curl.exe',
        ['-sL', '--max-time', isVideo ? '90' : '30', '-A', 'MemoirTravelDemo/1.0', '-o', dest, url],
        { stdio: 'pipe' },
      )
      if (existsSync(dest) && statSync(dest).size >= minBytes) return dest
      if (existsSync(dest)) rmSync(dest)
    } catch {
      if (existsSync(dest)) rmSync(dest)
    }
  }
  throw new Error(`下载失败: ${url}`)
}

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

function probeVideo(filePath) {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { encoding: 'utf8' },
    )
    const info = JSON.parse(out)
    const vs = (info.streams || []).find((s) => s.codec_type === 'video') || {}
    return {
      width: Number(vs.width) || 1280,
      height: Number(vs.height) || 720,
      duration: Math.max(1, Math.round(Number(info.format?.duration) || 10)),
    }
  } catch {
    return { width: 1280, height: 720, duration: 10 }
  }
}

function extractVideoPoster(videoPath, outJpg) {
  try {
    execFileSync(
      'ffmpeg',
      ['-y', '-ss', '00:00:01', '-i', videoPath, '-frames:v', '1', '-q:v', '3', outJpg],
      { stdio: 'pipe' },
    )
    if (existsSync(outJpg) && statSync(outJpg).size > 2000) return true
  } catch {
    // fallback handled by caller
  }
  return false
}

async function generateMultiThumbs(srcImagePath, thumbDir, baseStem, relUrlPrefix) {
  ensureDir(thumbDir)
  const thumbs = {}
  for (const w of THUMB_SIZES) {
    const name = `${baseStem}_${w}.jpg`
    const abs = join(thumbDir, name)
    await sharp(srcImagePath)
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toFile(abs)
    thumbs[`s${w}`] = `${relUrlPrefix}/${name}`
  }
  return thumbs
}

async function main() {
  ensureDir(CACHE_DIR)
  ensureDir(UPLOAD_DIR)
  ensureDir(THUMB_DIR)

  const db = new Database(DB_PATH)
  db.pragma('foreign_keys = ON')

  const admin =
    db.prepare("SELECT id, current_family_id FROM users WHERE role = 'ADMIN' ORDER BY created_at LIMIT 1").get() ||
    db.prepare('SELECT id, current_family_id FROM users ORDER BY created_at LIMIT 1').get()

  if (!admin) {
    console.error('数据库中未找到用户，请先运行 npm run seed:admin')
    process.exit(1)
  }

  const userId = admin.id
  const familyId = admin.current_family_id || null
  const visibility = familyId ? 'FAMILY' : 'PRIVATE'

  // 确保有一个旅行合集相册，方便同时演示相册打印与放映
  const albumName = '大好河山 · 家庭旅行集'
  let album = db.prepare('SELECT id, cover_path FROM albums WHERE name = ?').get(albumName)
  if (!album) {
    const albumId = randomUUID()
    const nowIso = new Date().toISOString()
    db.prepare(
      `INSERT INTO albums (id, name, description, cover_path, is_public, created_by, family_id, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 1, ?, ?, ?, ?)`,
    ).run(
      albumId,
      albumName,
      '走过北京、上海、杭州、青岛、成都、西安、三亚、丽江、拉萨的家庭旅行精选留影。',
      userId,
      familyId,
      nowIso,
      nowIso,
    )
    album = { id: albumId, cover_path: null }
  }

  const insertMedia = db.prepare(`
    INSERT INTO media (
      id, filename, original_path, thumbnail_path, thumbnails,
      media_type, mime_type, width, height, duration, file_size,
      taken_at, year, month, day, is_favorite,
      uploaded_by, family_id, visibility,
      tag_status, ai_tags, scene_summary, scene_category, emotional_tone, location, significance, tagged_at,
      content_hash, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      'DONE', ?, ?, 'outdoor_travel', 'positive', ?, 'high', ?,
      ?, ?, ?
    )
  `)

  const insertNote = db.prepare(`
    INSERT OR IGNORE INTO notes (id, media_id, user_id, content, tags, mood, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const insertAlbumMedia = db.prepare(`
    INSERT OR IGNORE INTO album_media (album_id, media_id, added_at) VALUES (?, ?, ?)
  `)

  const cachedPaths = new Map()
  let inserted = 0
  let skipped = 0
  let firstCover = album.cover_path || null

  for (const item of TRAVEL_ITEMS) {
    const isVid = item.type === 'VIDEO'
    const ext = extname(item.filename) || (isVid ? '.webm' : '.jpg')
    const cacheFile = join(CACHE_DIR, `${item.key}${ext}`)
    console.log(`→ [${item.city}] ${item.filename}`)

    downloadFile(item.url, cacheFile, isVid)
    cachedPaths.set(item.key, cacheFile)

    const hash = sha256(cacheFile)
    const existed = db.prepare('SELECT id, thumbnail_path FROM media WHERE content_hash = ? AND deleted_at IS NULL').get(hash)
    if (existed) {
      skipped++
      insertAlbumMedia.run(album.id, existed.id, new Date().toISOString())
      if (!firstCover && existed.thumbnail_path) firstCover = existed.thumbnail_path
      continue
    }

    const d = new Date(item.date.replace(' ', 'T') + '+08:00')
    const y = String(d.getFullYear())
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')

    const stem = `travel_${item.key}_${randomUUID().slice(0, 6)}`
    const destUploadDir = join(UPLOAD_DIR, y, m, day)
    const destThumbDir = join(THUMB_DIR, y, m, day)
    ensureDir(destUploadDir)
    ensureDir(destThumbDir)

    const origFile = `${stem}${ext}`
    const absOrig = join(destUploadDir, origFile)
    copyFileSync(cacheFile, absOrig)

    let width = 1280
    let height = 853
    let duration = null
    let thumbSource = absOrig

    if (isVid) {
      const info = probeVideo(absOrig)
      width = info.width
      height = info.height
      duration = info.duration
      const posterTmp = join(CACHE_DIR, `${item.key}_poster.jpg`)
      if (extractVideoPoster(absOrig, posterTmp)) {
        thumbSource = posterTmp
      } else if (item.fallbackThumbKey && cachedPaths.get(item.fallbackThumbKey)) {
        thumbSource = cachedPaths.get(item.fallbackThumbKey)
      }
    } else {
      const meta = await sharp(absOrig).metadata()
      width = meta.width || 1280
      height = meta.height || 853
    }

    const relThumbPrefix = `/thumbnails/${y}/${m}/${day}`
    const thumbs = await generateMultiThumbs(thumbSource, destThumbDir, stem, relThumbPrefix)
    const relOrig = `/uploads/${y}/${m}/${day}/${origFile}`
    const relThumb = thumbs.s400
    const fileSize = statSync(absOrig).size
    const mediaId = randomUUID()
    const nowIso = new Date().toISOString()

    const mimeType = isVid ? 'video/webm' : 'image/jpeg'

    insertMedia.run(
      mediaId,
      item.filename,
      relOrig,
      relThumb,
      JSON.stringify(thumbs),
      item.type,
      mimeType,
      width,
      height,
      duration,
      fileSize,
      d.toISOString(),
      d.getFullYear(),
      d.getMonth() + 1,
      d.getDate(),
      item.favorite ? 1 : 0,
      userId,
      familyId,
      visibility,
      JSON.stringify(item.tags || []),
      item.summary,
      JSON.stringify({ city: item.city, country: '中国', lat: item.lat, lon: item.lon }),
      nowIso,
      hash,
      nowIso,
      nowIso,
    )

    if (item.note) {
      insertNote.run(
        randomUUID(),
        mediaId,
        userId,
        item.note,
        JSON.stringify([item.city, '旅行']),
        item.mood || '😊',
        nowIso,
        nowIso,
      )
    }

    insertAlbumMedia.run(album.id, mediaId, nowIso)
    if (!firstCover && !isVid) firstCover = relThumb
    inserted++
  }

  if (firstCover && !album.cover_path) {
    db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(firstCover, album.id)
  }

  db.close()
  console.log(`\n✓ 旅行演示素材导入完成：新增 ${inserted} 条，已存在跳过 ${skipped} 条（覆盖 9 座中国城市，含图文与视频）`)
}

main().catch((err) => {
  console.error('导入失败：', err)
  process.exit(1)
})
