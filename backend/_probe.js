const fs = require('fs')
const Database = require('better-sqlite3')
const db = new Database('./family_memoir.db', { readonly: true })

const stats = db.prepare(`
  SELECT COUNT(*) total,
    SUM(CASE WHEN media_type IN ('PHOTO','VIDEO') THEN 1 ELSE 0 END) valid_type,
    SUM(CASE WHEN taken_at IS NULL THEN 1 ELSE 0 END) null_taken,
    SUM(CASE WHEN width > 0 AND height > 0 THEN 1 ELSE 0 END) valid_dims
  FROM media`).get()
console.log('统计:', stats)

console.table(db.prepare('SELECT filename, media_type, mime_type, width, height, taken_at, original_path FROM media ORDER BY taken_at DESC LIMIT 5').all())

// 校验磁盘文件存在性
const rows = db.prepare('SELECT original_path, thumbnail_path FROM media').all()
let missO = 0
let missT = 0
for (const r of rows) {
  if (!fs.existsSync('.' + r.original_path)) missO++
  const tp = r.thumbnail_path
  if (!fs.existsSync('.' + tp)) missT++
}
console.log(`原图缺失: ${missO}/${rows.length}, 缩略图缺失: ${missT}/${rows.length}`)

// 检查静态目录命名
console.log('\nuploads 子目录:', fs.readdirSync('uploads').join(', '))
console.log('thumbnails 子目录:', fs.readdirSync('thumbnails').join(', '))
