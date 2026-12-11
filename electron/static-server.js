const http = require('http')
const fs = require('fs')
const path = require('path')

// 打包态不能用 file:// 直接打开前端：资源相对路径、SPA 路由刷新、
// 以及离线人脸模型（fetch 本地 .bin）都会在 file:// 下失效。
// 这里只在本机 127.0.0.1 起一个极简静态服务，零外网暴露。

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
}

function contentType(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'
}

function startStaticServer(rootDir) {
  const root = path.resolve(rootDir)
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405)
        res.end()
        return
      }

      let pathname
      try {
        pathname = decodeURIComponent((req.url || '/').split('?')[0])
      } catch {
        res.writeHead(400)
        res.end('Bad request')
        return
      }
      if (pathname.includes('\0')) {
        res.writeHead(400)
        res.end('Bad request')
        return
      }

      const filePath = path.resolve(root, `.${pathname}`)
      const rel = path.relative(root, filePath)
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }

      const serve = (file) => {
        res.setHeader('Content-Type', contentType(file))
        res.setHeader('Cache-Control', 'no-cache')
        if (req.method === 'HEAD') {
          res.writeHead(200)
          res.end()
          return
        }
        fs.createReadStream(file)
          .on('error', () => {
            if (!res.headersSent) res.writeHead(500)
            res.end()
          })
          .pipe(res)
      }

      const fallback = () => {
        // 前端 history 路由：任何非文件路径都回退到 index.html
        const indexFile = path.join(root, 'index.html')
        fs.stat(indexFile, (e2, s2) => {
          if (e2 || !s2.isFile()) {
            res.writeHead(404)
            res.end('Not found')
            return
          }
          serve(indexFile)
        })
      }

      fs.stat(filePath, (err, st) => {
        if (err || !st.isFile()) {
          fallback()
          return
        }
        serve(filePath)
      })
    })

    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port
      resolve({
        port,
        origin: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done())
          }),
      })
    })
  })
}

module.exports = { startStaticServer }
