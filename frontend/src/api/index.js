import axios from 'axios'

/**
 * API 基址解析（移动端兼容关键）
 *
 * 问题：写死 'http://localhost:3000' 时，手机访问 `http://192.168.1.22:5173`
 * 页面里的 `localhost` 指向手机自己，所有请求都会失败（登录必挂）。
 *
 * 策略（按优先级）：
 * 1. Electron 桌面端：主进程注入的真实后端地址（本机随机空闲端口）
 * 2. 显式配置 VITE_API_BASE —— 生产/独立域名部署时使用
 * 3. 开发环境：跟随当前页面 hostname，端口换到 3000
 *    → 电脑访问 localhost:5173 得到 localhost:3000
 *    → 手机访问 192.168.1.22:5173 得到 192.168.1.22:3000
 * 4. 兜底：同源（空字符串），适用于前后端同域反代部署
 */
const API_PORT = import.meta.env.VITE_API_PORT || '3000'

function resolveApiBase() {
  if (typeof window !== 'undefined' && window.electronAPI?.apiBase) {
    return window.electronAPI.apiBase
  }
  const explicit = import.meta.env.VITE_API_BASE
  if (explicit) return explicit

  if (typeof window === 'undefined') return ''

  const { protocol, hostname, port } = window.location
  // 前后端同域部署（Nginx 反代 /api）时，留空即可走相对路径
  if (import.meta.env.VITE_API_SAME_ORIGIN === 'true') return ''
  // 桌面端内置单端口局域网共享（手机/本机浏览器访问非 Vite 开发端口）：统一走同源 /api 代理
  if (import.meta.env.PROD && port !== '5173' && port !== '5174') return '/api'

  return `${protocol}//${hostname}:${API_PORT}`
}

export const API_BASE = resolveApiBase()

// 签名 URL 缓存，放在 api 层以避免循环依赖。key=路径，value={url, exp}
const SIGN_CACHE = new Map()
// 后端签名有效期 12 小时，本地提前 1 小时续签
const SIGN_TTL = 11 * 60 * 60 * 1000

export function deleteSignedUrl(path) {
  SIGN_CACHE.delete(path)
}

export function peekSignedUrl(path) {
  const hit = SIGN_CACHE.get(path)
  if (!hit) return ''
  if (hit.exp <= Date.now()) {
    SIGN_CACHE.delete(path)
    return ''
  }
  return hit.url
}

export function putSignedUrl(path, relativeUrl) {
  if (relativeUrl) SIGN_CACHE.set(path, { url: relativeUrl, exp: Date.now() + SIGN_TTL })
}

export function clearSignedUrlCache() {
  SIGN_CACHE.clear()
}

// 静态资源地址：返回带签名的绝对地址，未命中缓存返回空串（由 useSignedUrl 补齐）
export function fileUrl(path) {
  if (!path) return ''
  if (/^https?:\/\//i.test(path)) return path
  const signed = peekSignedUrl(path)
  return signed ? `${API_BASE}${signed}` : ''
}

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
})

api.interceptors.request.use((config) => {
  const auth = localStorage.getItem('auth')
  if (auth) {
    const { token } = JSON.parse(auth)
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const url = error.config?.url || ''
    const status = error.response?.status
    // 401 且不是登录/注册接口本身：清掉登录态并跳登录页
    // （覆盖 token 过期、以及本地残留脏 token 的情况）
    if (status === 401 && !url.includes('/auth/')) {
      localStorage.removeItem('token')
      localStorage.removeItem('auth')
      if (location.pathname !== '/login') {
        location.href = `/login?redirect=${encodeURIComponent(location.pathname)}`
      }
    }
    // 校验错误时后端的 message 是数组，统一拼成可读文本，页面 catch 时可直接展示
    const raw = error.response?.data?.message
    error.message = (Array.isArray(raw) ? raw.join('; ') : raw) || error.message || '请求失败'
    return Promise.reject(error)
  }
)

export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
}

// 家庭组管理（管理接口仅管理员；getMyFamily 登录成员只读自己所在组）
export const familiesApi = {
  getAll: () => api.get('/families'),
  getOne: (id) => api.get(`/families/${id}`),
  getMembers: (id) => api.get(`/families/${id}/members`),
  getMyFamily: () => api.get('/families/me'),
  createInvite: () => api.post('/families/me/invite'),
  joinByCode: (code) => api.post('/families/join', { code }),
  // 普通用户自助建组 / 退出（单组约束：已在组内需先退出）
  createMine: (name) => api.post('/families/mine', { name }),
  leaveMine: () => api.post('/families/mine/leave'),
  create: (data) => api.post('/families', data),
  update: (id, data) => api.patch(`/families/${id}`, data),
  addMember: (id, userId) => api.post(`/families/${id}/members`, { userId }),
  removeMember: (id, userId) => api.delete(`/families/${id}/members/${userId}`),
  remove: (id) => api.delete(`/families/${id}`),
}

// 静态资源签名：绑定路径的短票，有效期与后端一致
export const filesApi = {
  sign: (path) => api.post('/files/sign', { path }),
  signBatch: (paths) => api.post('/files/sign-batch', { paths }),
}

export const mediaApi = {
  upload: (file, options = {}) => {
    const form = new FormData()
    form.append('file', file)
    if (file?.lastModified) {
      form.append('lastModified', String(file.lastModified))
    }
    return api.post('/media/upload', form, {
      params: options.force ? { force: 'true' } : undefined,
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
  findAll: (params) => api.get('/media', { params }),
  // 随机照片（首页轮播池）：返回数组，非分页结构
  getRandom: (limit = 20) => api.get('/media/random', { params: { limit } }),
  getOne: (id) => api.get(`/media/${id}`),
  updateMetadata: (id, data) => api.patch(`/media/${id}/metadata`, data),
  batchUpdateMetadata: (data) => api.patch('/media/batch-metadata', data),
  toggleFavorite: (id) => api.patch(`/media/${id}/favorite`),
  setFavorite: (id, isFavorite) => api.patch(`/media/${id}/favorite/state`, { isFavorite }),
  retag: (id) => api.post(`/media/${id}/retag`),
  getYears: () => api.get('/media/years'),
  getOnThisDay: () => api.get('/media/on-this-day'),
  getTimeline: () => api.get('/media/timeline'),
  getStats: () => api.get('/media/stats'),
  getYearReview: (year) => api.get('/media/year-review', { params: year ? { year } : undefined }),
  quickSearch: (q) => api.get('/media/quick-search', { params: { q } }),
  getPlaces: (year) => api.get('/media/places', { params: year ? { year } : undefined }),
  getMonths: (year) => api.get(`/media/months?year=${year}`),
  getDays: (year, month) => api.get(`/media/days?year=${year}&month=${month}`),
  remove: (id) => api.delete(`/media/${id}`),
  // 回收站
  getTrash: (params) => api.get('/media/trash', { params }),
  restore: (id) => api.post(`/media/${id}/restore`),
  removePermanent: (id) => api.delete(`/media/${id}/permanent`),
  emptyTrash: () => api.delete('/media/trash'),
  // 打包导出 ZIP（原图 + stories.md + metadata.json）
  exportZip: async (payload = {}, fallbackName = 'family-memoir-export.zip') => {
    const blob = await api.post('/media/export', payload, { responseType: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fallbackName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  },
}

export const notesApi = {
  upsert: (data) => api.post('/notes', data),
  // 后端对"暂无备注"返回 200 + { exists: false }，这里统一归一化成 null，
  // 让调用方沿用「没拿到 note 就显示编辑态」的旧逻辑，同时避免每张照片一条 404 噪音
  findByMedia: (mediaId) =>
    api.get(`/notes/${mediaId}`).then((data) => (data && data.exists === false ? null : data)),
  findMy: () => api.get('/notes/my'),
  getTags: () => api.get('/notes/tags'),
  remove: (id) => api.delete(`/notes/${id}`),
  // 家人故事接龙 / 补充记忆
  getComments: (mediaId) => api.get(`/notes/${mediaId}/comments`),
  addComment: (mediaId, content) => api.post(`/notes/${mediaId}/comments`, { content }),
  removeComment: (commentId) => api.delete(`/notes/comments/${commentId}`),
}

export const usersApi = {
  getMe: () => api.get('/users/me'),
  updateProfile: (data) => api.patch('/users/me', data),
  uploadAvatar: (file) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/users/me/avatar', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
  changePassword: (data) => api.post('/users/me/change-password', data),
  getAll: () => api.get('/users'),
  create: (data) => api.post('/users', data),
  updateRole: (id, role) => api.patch(`/users/${id}/role`, { role }),
  remove: (id) => api.delete(`/users/${id}`),
}

export const logsApi = {
  findAll: (params) => api.get('/admin/logs', { params }),
}

export const albumsApi = {
  create: (data) => api.post('/albums', data),
  findAll: () => api.get('/albums'),
  findOne: (id) => api.get(`/albums/${id}`),
  update: (id, data) => api.patch(`/albums/${id}`, data),
  remove: (id) => api.delete(`/albums/${id}`),
  addMedia: (albumId, mediaId) => api.post(`/albums/${albumId}/media/${mediaId}`),
  removeMedia: (albumId, mediaId) => api.delete(`/albums/${albumId}/media/${mediaId}`),
}

// 家庭重要纪念日（V3-C2）
export const milestonesApi = {
  findAll: () => api.get('/milestones'),
  create: (data) => api.post('/milestones', data),
  update: (id, data) => api.patch(`/milestones/${id}`, data),
  remove: (id) => api.delete(`/milestones/${id}`),
  findMedia: (id) => api.get(`/milestones/${id}/media`),
}

// 数据健康与本地快照（仅 ADMIN 可调用，后端 RolesGuard 强校验）
export const maintenanceApi = {
  health: () => api.get('/admin/maintenance/health'),
  backup: () => api.post('/admin/maintenance/backup'),
  listBackups: () => api.get('/admin/maintenance/backups'),
  download: async (filename) => {
    const blob = await api.get(`/admin/maintenance/backups/${encodeURIComponent(filename)}`, {
      responseType: 'blob',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  },
  remove: (filename) => api.delete(`/admin/maintenance/backups/${encodeURIComponent(filename)}`),
  cleanupOrphans: (dryRun = false) =>
    api.post('/admin/maintenance/cleanup-orphans', null, { params: { dryRun: dryRun ? 'true' : 'false' } }),
}

// 全离线人脸识别聚类与人物墙（V3-C2）
export const peopleApi = {
  list: (includeHidden = false) =>
    api.get('/people', { params: includeHidden ? { includeHidden: 'true' } : undefined }),
  getOne: (id) => api.get(`/people/${id}`),
  getUnscanned: (limit = 20) => api.get('/people/unscanned', { params: { limit } }),
  saveScan: (mediaId, faces) => api.post(`/people/scan/${mediaId}`, { faces }),
  update: (id, data) => api.patch(`/people/${id}`, data),
  remove: (id) => api.delete(`/people/${id}`),
  merge: (sourceIds, targetId) => api.post('/people/merge', { sourceIds, targetId }),
  getMediaPeople: (mediaId) => api.get(`/people/media/${mediaId}`),
  assignToMedia: (mediaId, payload) => api.post(`/people/media/${mediaId}/assign`, payload),
  removeFromMedia: (mediaId, personId) => api.delete(`/people/media/${mediaId}/person/${personId}`),
}
