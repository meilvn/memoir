import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'
import Toast from 'vue-toastification'
import 'vue-toastification/dist/index.css'
import './assets/styles/global.scss'
import './assets/styles/_print.scss'
import { vReveal } from './directives/reveal'
import { vFocusable } from './directives/focusable'
import { PLACEHOLDER } from '@/stores/media'
import { useSettingsStore } from '@/stores/settings'

const app = createApp(App)
app.use(createPinia())
app.use(router)

// 首帧前恢复主题（浅色/深色/跟随系统），避免闪白
useSettingsStore().initTheme()
app.use(Toast, {
  position: 'top-right',
  timeout: 3000,
  // 库的 closeButton 只接受 false / HTML 标签名 / 组件，传 true 会导致按钮不渲染
  closeButton: 'button',
  // 仅点 × 关闭；避免误触 toast 正文就关掉
  closeOnClick: false,
  // 桌面端悬停才显示关闭按钮；触屏设备没有 hover，样式里改为常驻
  showCloseButtonOnHover: true,
  icon: true,
  pauseOnHover: true,
  // 动效收敛：默认 bounce 0.75s 换成 240ms 淡入（样式见 global.scss 末尾）
  transition: 'Vue-Toastification__fade',
  maxToasts: 2,
})
app.directive('reveal', vReveal)
app.directive('focusable', vFocusable)

// 全局图片兜底：加载失败时换成占位图并打上 .is-broken（样式在 global.scss）
// 不要写内联 opacity：内联样式在图片换地址重新加载成功后不会自动清除，
// 会让图片永久半透明，看起来像蒙了一层灰。
document.addEventListener('error', (e) => {
  if (e.target.tagName !== 'IMG') return
  const img = e.target
  // 占位图自身失败时不再替换，避免死循环
  if (img.dataset.fallbackApplied === '1') return
  img.dataset.fallbackApplied = '1'
  img.classList.add('is-broken')
  img.src = PLACEHOLDER
}, true)

// 图片（重新）加载成功后清除失败态：覆盖“换签名重试 / Vue 更新 src”的场景
document.addEventListener('load', (e) => {
  if (e.target.tagName !== 'IMG') return
  const img = e.target
  if (img.classList.contains('is-broken')) {
    img.classList.remove('is-broken')
    delete img.dataset.fallbackApplied
  }
}, true)

app.mount('#app')
