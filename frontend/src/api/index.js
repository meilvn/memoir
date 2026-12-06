import axios from 'axios'

export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3000'

function currentToken() {
  return localStorage.getItem('token') || ''
}

// 静态资源（照片/缩略图/头像）后端已开启鉴权。
// <img>/<video> 无法携带 Authorization 头，因此这里统一追加 ?token=<jwt>。
export function fileUrl(path) {
  if (!path) return ''
  if (/^https?:\/\//i.test(path)) return path
  const token = currentToken()
  const sep = path.includes('?') ? '&' : '?'
  return token ? `${API_BASE}${path}${sep}token=${encodeURIComponent(token)}` : `${API_BASE}${path}`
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

export const mediaApi = {
  upload: (file) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/media/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
  findAll: (params) => api.get('/media', { params }),
  // 随机照片（首页轮播池）：返回数组，非分页结构
  getRandom: (limit = 20) => api.get('/media/random', { params: { limit } }),
  getOne: (id) => api.get(`/media/${id}`),
  toggleFavorite: (id) => api.patch(`/media/${id}/favorite`),
  getYears: () => api.get('/media/years'),
  getOnThisDay: () => api.get('/media/on-this-day'),
  getTimeline: () => api.get('/media/timeline'),
  getStats: () => api.get('/media/stats'),
  getMonths: (year) => api.get(`/media/months?year=${year}`),
  getDays: (year, month) => api.get(`/media/days?year=${year}&month=${month}`),
  remove: (id) => api.delete(`/media/${id}`),
}

export const notesApi = {
  upsert: (data) => api.post('/notes', data),
  findByMedia: (mediaId) => api.get(`/notes/${mediaId}`),
  findMy: () => api.get('/notes/my'),
  getTags: () => api.get('/notes/tags'),
  remove: (id) => api.delete(`/notes/${id}`),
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
