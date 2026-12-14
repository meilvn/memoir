const http = require('http')
const fs = require('fs')
const os = require('os')
const path = require('path')

// 打包态通过本机内置 HTTP 服务托管前端构建产物，并内置同端口 /api 反向代理：
// 1) 桌面端窗口避免 file:// 下路由刷新和本地模型加载失效；
// 2) 开启局域网共享后，本机浏览器与同一 Wi-Fi 下的手机/平板/电视只需访问同一个固定端口
//    （如 http://192.168.1.88:8088），零跨域、无需记两个端口。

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

/** 获取本机所有可用于家庭局域网访问的 IPv4 地址（过滤回环与链路本地地址） */
function getLanUrls(port) {
  const ifaces = os.networkInterfaces()
  const urls = []
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (info.address.startsWith('169.254.')) continue
      urls.push(`http://${info.address}:${port}`)
    }
  }
  // 192.168.* 家庭路由器网段优先排在最前
  urls.sort((a, b) => {
    const score = (u) => (u.includes('://192.168.') ? 0 : u.includes('://10.') ? 1 : 2)
    return score(a) - score(b)
  })
  return [...new Set(urls)]
}

/** 流式反向代理到本地 NestJS 后端（兼容大文件上传、视频 Range 拖拽、ZIP 导出） */
function proxyToBackend(req, res, backendBase, targetPath) {
  if (!backendBase) {
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ message: '本地后端服务尚未就绪，请稍后重试' }))
    return
  }

  let parsed
  try {
    parsed = new URL(backendBase)
  } catch {
    res.writeHead(502)
    res.end('Bad gateway')
    return
  }

  const headers = { ...req.headers }
  headers.host = parsed.host
  // 同源代理访问，移除 Origin 避免生产态白名单误拦局域网 IP
  delete headers.origin
  delete headers.referer

  const proxyReq = http.request(
    {
      hostname: parsed.hostname,
      port: parsed.port || 80,
      path: targetPath,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
      proxyRes.pipe(res)
    },
  )

  proxyReq.setTimeout(10 * 60 * 1000, () => {
    proxyReq.destroy(new Error('Upstream timeout'))
  })

  // 客户端（如手机浏览器切换/中断上传）断开时立即回收后端代理连接，避免僵尸请求堵死端口
  req.on('aborted', () => {
    proxyReq.destroy()
  })
  res.on('close', () => {
    if (!res.writableEnded) proxyReq.destroy()
  })

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ message: '无法连接到本地后端服务' }))
    } else {
      res.end()
    }
  })

  req.pipe(proxyReq)
}

function listenWithFallback(server, host, preferredPort) {
  const candidates = []
  if (Number.isInteger(preferredPort) && preferredPort > 0) {
    for (let p = preferredPort; p < preferredPort + 20; p++) {
      candidates.push(p)
    }
  }
  candidates.push(0)

  return new Promise((resolve, reject) => {
    let idx = 0
    const tryNext = () => {
      const port = candidates[idx++]
      const onError = (err) => {
        if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && idx < candidates.length) {
          tryNext()
        } else {
          reject(err)
        }
      }
      server.once('error', onError)
      server.listen(port, host, () => {
        server.removeListener('error', onError)
        resolve(server.address().port)
      })
    }
    tryNext()
  })
}

async function startStaticServer(rootDir, options = {}) {
  const root = path.resolve(rootDir)
  const host = options.host || '127.0.0.1'
  const preferredPort = options.preferredPort ?? 8088
  const getBackendBase = typeof options.getBackendBase === 'function' ? options.getBackendBase : null

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/'

    // 1) 同端口 API 反向代理：/api/* -> 后端 /*
    if (rawUrl === '/api' || rawUrl.startsWith('/api/')) {
      const stripped = rawUrl.slice(4) || '/'
      proxyToBackend(req, res, getBackendBase?.() || '', stripped)
      return
    }

    // 2) 直接访问静态媒体路径时也透明转发给后端（走后端签名守卫）
    if (rawUrl.startsWith('/uploads/') || rawUrl.startsWith('/thumbnails/')) {
      proxyToBackend(req, res, getBackendBase?.() || '', rawUrl)
      return
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      res.end()
      return
    }

    let pathname
    try {
      pathname = decodeURIComponent(rawUrl.split('?')[0])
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

  const port = await listenWithFallback(server, host, preferredPort)
  const localUrl = `http://127.0.0.1:${port}`
  return {
    port,
    host,
    origin: localUrl,
    localUrl: `http://localhost:${port}`,
    lanUrls: host === '0.0.0.0' ? getLanUrls(port) : [],
    close: () =>
      new Promise((done) => {
        server.close(() => done())
      }),
  }
}

module.exports = { startStaticServer, getLanUrls }
