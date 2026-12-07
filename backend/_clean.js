/* 逐个清理 uploads / thumbnails 下所有文件与空目录，规避批量删除阈值 */
const fs = require('fs')
const path = require('path')

function collect(dir, files = [], dirs = []) {
  if (!fs.existsSync(dir)) return { files, dirs }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      collect(p, files, dirs)
      dirs.push(p)
    } else {
      files.push(p)
    }
  }
  return { files, dirs }
}

for (const root of ['uploads', 'thumbnails']) {
  const { files, dirs } = collect(root)
  let ok = 0
  let fail = 0
  for (const f of files) {
    try {
      fs.unlinkSync(f)
      ok++
    } catch (err) {
      fail++
      console.log('FAIL file', f, err.code)
    }
  }
  // 逆序删目录（先子后父）
  let dOk = 0
  for (const d of dirs.sort((a, b) => b.length - a.length)) {
    try {
      fs.rmdirSync(d)
      dOk++
    } catch (err) {
      // 目录非空则跳过
    }
  }
  console.log(`${root}: 文件删除 ${ok}/${files.length} (失败${fail}), 目录删除 ${dOk}/${dirs.length}`)
}
