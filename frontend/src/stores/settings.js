import { defineStore } from 'pinia'
import { ref, reactive } from 'vue'
import { usersApi } from '@/api'

const STORAGE_KEY = 'theme'
const PREFS_KEY = 'memoir-prefs'
const VALID = ['light', 'dark', 'system']

const DEFAULT_PREFS = {
  autoplay: false,
  showProgress: true,
  animations: true,
  elderMode: false,
}

function readStored() {
  const v = localStorage.getItem(STORAGE_KEY)
  // 旧值（如 'warm'）一律归一为 system，避免出现无样式主题
  return VALID.includes(v) ? v : 'system'
}

function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
    return { ...DEFAULT_PREFS, ...(saved && typeof saved === 'object' ? saved : {}) }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function resolve(t) {
  if (t === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return t
}

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref(readStored())
  const prefs = reactive(readPrefs())
  let mql = null

  function apply(t) {
    document.documentElement.setAttribute('data-theme', resolve(t))
  }

  function applyMotion() {
    if (prefs.animations) {
      document.documentElement.removeAttribute('data-animations')
    } else {
      document.documentElement.setAttribute('data-animations', 'off')
    }
  }

  function applyElderMode() {
    if (prefs.elderMode) {
      document.documentElement.setAttribute('data-elder', 'on')
    } else {
      document.documentElement.removeAttribute('data-elder')
    }
  }

  function setTheme(t) {
    if (!VALID.includes(t)) t = 'system'
    theme.value = t
    localStorage.setItem(STORAGE_KEY, t)
    apply(t)
  }

  function savePrefs(partial) {
    if (partial && typeof partial === 'object') {
      Object.assign(prefs, partial)
    }
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      autoplay: Boolean(prefs.autoplay),
      showProgress: Boolean(prefs.showProgress),
      animations: Boolean(prefs.animations),
      elderMode: Boolean(prefs.elderMode),
    }))
    applyMotion()
    applyElderMode()
  }

  function toggleElderMode() {
    savePrefs({ elderMode: !prefs.elderMode })
  }

  // 挂载前调用：恢复用户选择，并在“跟随系统”时监听系统变化
  function initTheme() {
    apply(theme.value)
    applyMotion()
    applyElderMode()
    if (!mql) {
      mql = window.matchMedia('(prefers-color-scheme: dark)')
      mql.addEventListener?.('change', () => {
        if (theme.value === 'system') apply('system')
      })
    }
  }

  async function updateProfile(data) {
    return usersApi.updateProfile(data)
  }

  async function changePassword(data) {
    return usersApi.changePassword(data)
  }

  return { theme, prefs, setTheme, savePrefs, toggleElderMode, initTheme, updateProfile, changePassword }
})
