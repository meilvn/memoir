import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi, usersApi, clearSignedUrlCache } from '@/api'
import { clearAllMessages } from '@/composables/useChatStore'

export const useAuthStore = defineStore('auth', () => {
  // 兼容旧版本注册 bug 残留的 "undefined" 字符串 token
  const savedToken = localStorage.getItem('token')
  const token = ref(savedToken && savedToken !== 'undefined' ? savedToken : '')

  // 刷新后恢复用户信息，供管理员入口与路由守卫判断角色
  let savedUser = null
  try {
    savedUser = JSON.parse(localStorage.getItem('auth') || 'null')?.user || null
  } catch {
    savedUser = null
  }
  const user = ref(savedUser)

  const isLoggedIn = computed(() => !!token.value)
  const isAdmin = computed(() => user.value?.role === 'ADMIN')

  async function login(identifier, password) {
    const data = await authApi.login({ identifier, password })
    // 身份变化时清空上一位用户的签名与对话缓存
    if (user.value?.id && user.value.id !== data.user?.id) {
      clearSignedUrlCache()
      clearAllMessages()
    }
    token.value = data.access_token
    user.value = data.user
    localStorage.setItem('token', data.access_token)
    localStorage.setItem('auth', JSON.stringify({ token: data.access_token, user: data.user }))
    return data
  }

  async function register(username, email, password) {
    const data = await authApi.register({ username, email, password })
    token.value = data.access_token
    user.value = data.user
    localStorage.setItem('token', data.access_token)
    localStorage.setItem('auth', JSON.stringify({ token: data.access_token, user: data.user }))
    return data
  }

  async function fetchMe() {
    const data = await usersApi.getMe()
    user.value = data
    return data
  }

  function logout() {
    token.value = ''
    user.value = null
    localStorage.removeItem('token')
    localStorage.removeItem('auth')
    // 清空签名与对话缓存，防止换账号后复用
    clearSignedUrlCache()
    clearAllMessages()
  }

  function setUser(userData) {
    user.value = userData
    // 同步持久化，刷新后头像/昵称等资料不丢失
    const raw = localStorage.getItem('auth')
    if (raw) {
      try {
        const saved = JSON.parse(raw)
        saved.user = userData
        localStorage.setItem('auth', JSON.stringify(saved))
      } catch {
        // 忽略脏数据
      }
    } else if (token.value) {
      localStorage.setItem('auth', JSON.stringify({ token: token.value, user: userData }))
    }
  }

  return { token, user, isLoggedIn, isAdmin, login, register, fetchMe, logout, setUser }
})
