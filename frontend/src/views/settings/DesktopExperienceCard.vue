<template>
  <section v-if="isElectron" class="settings-section">
    <h2 class="section-title"><AppIcon name="sparkle" :size="16" />桌面端体验</h2>
    <div class="settings-card card">
      <div class="setting-item">
        <div class="setting-info">
          <p class="setting-label">关闭窗口时最小化到系统托盘</p>
          <p class="setting-desc">点击关闭按钮时留在托盘运行，可随时快速打开或退出</p>
        </div>
        <label class="toggle">
          <input v-model="desktopPrefs.minimizeToTray" type="checkbox" @change="saveDesktopPrefs" />
          <span class="toggle-slider"></span>
        </label>
      </div>
      <div class="setting-item">
        <div class="setting-info">
          <p class="setting-label">每日「历史上的今天」提醒</p>
          <p class="setting-desc">当往年的今天存有照片时，发送一次轻柔的系统桌面通知</p>
        </div>
        <label class="toggle">
          <input v-model="desktopPrefs.onThisDayNotify" type="checkbox" @change="saveDesktopPrefs" />
          <span class="toggle-slider"></span>
        </label>
      </div>
      <div class="setting-item">
        <div class="setting-info">
          <p class="setting-label">局域网家庭共享（手机 / 浏览器访问）</p>
          <p class="setting-desc">开启后，本机浏览器以及同一 Wi-Fi 下的手机、平板、电视都能直接打开相册并上传照片</p>
        </div>
        <label class="toggle">
          <input v-model="desktopPrefs.lanShare" type="checkbox" @change="saveDesktopPrefs" />
          <span class="toggle-slider"></span>
        </label>
      </div>
      <div v-if="lanInfo.localUrl" class="lan-panel">
        <div class="lan-row">
          <span class="lan-label">本机浏览器</span>
          <code class="lan-url">{{ lanInfo.localUrl }}</code>
          <div class="lan-actions">
            <button type="button" class="btn btn-ghost btn-sm" @click="openLanUrl(lanInfo.localUrl)">打开</button>
            <button type="button" class="btn btn-ghost btn-sm" @click="copyLanUrl(lanInfo.localUrl)">复制</button>
          </div>
        </div>
        <template v-if="lanInfo.enabled">
          <div v-for="url in lanInfo.lanUrls" :key="url" class="lan-row">
            <span class="lan-label">手机 / 局域网</span>
            <code class="lan-url">{{ url }}</code>
            <div class="lan-actions">
              <button type="button" class="btn btn-ghost btn-sm" @click="copyLanUrl(url)">复制</button>
            </div>
          </div>
          <p v-if="!lanInfo.lanUrls.length" class="lan-hint">
            暂未检测到局域网 IP，请确认电脑已连接 Wi-Fi 或网线，然后重新开关一次局域网共享。
          </p>
          <p v-else class="lan-hint">
            手机连同一个 Wi-Fi 后，在浏览器输入上方地址即可看图、传图。首次开启如弹出 Windows 防火墙提示，请勾选「专用网络」并允许访问。
          </p>
        </template>
        <p v-else class="lan-hint">
          已关闭局域网共享，目前仅限这台电脑自己访问。
        </p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useToast } from 'vue-toastification'
import AppIcon from '@/components/AppIcon.vue'

const toast = useToast()

const isElectron = Boolean(typeof window !== 'undefined' && window.electronAPI?.isElectron)
const desktopPrefs = ref({ minimizeToTray: true, onThisDayNotify: true, lanShare: true })
const lanInfo = ref({ enabled: false, port: 8088, localUrl: '', lanUrls: [] })

async function loadLanInfo() {
  if (!isElectron || !window.electronAPI?.getLanInfo) return
  try {
    const info = await window.electronAPI.getLanInfo()
    if (info) lanInfo.value = { enabled: false, port: 8088, localUrl: '', lanUrls: [], ...info }
  } catch {
    // ignore
  }
}

async function copyLanUrl(url) {
  if (!url) return
  try {
    await navigator.clipboard.writeText(url)
    toast.success('访问地址已复制')
  } catch {
    toast.error('复制失败，请手动选中复制')
  }
}

async function openLanUrl(url) {
  if (!url) return
  if (isElectron && window.electronAPI?.openExternal) {
    const res = await window.electronAPI.openExternal(url)
    if (!res?.opened) toast.error('打开浏览器失败')
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

async function loadDesktopPrefs() {
  if (!isElectron || !window.electronAPI?.getPrefs) return
  try {
    const res = await window.electronAPI.getPrefs()
    if (res) desktopPrefs.value = { ...desktopPrefs.value, ...res }
  } catch {
    // ignore
  }
  await loadLanInfo()
}

async function saveDesktopPrefs() {
  if (!isElectron || !window.electronAPI?.setPrefs) return
  try {
    const res = await window.electronAPI.setPrefs({ ...desktopPrefs.value })
    if (res) desktopPrefs.value = { ...desktopPrefs.value, ...res }
    await loadLanInfo()
    toast.success('桌面端偏好已保存')
  } catch {
    toast.error('保存桌面端偏好失败')
  }
}

onMounted(() => {
  loadDesktopPrefs()
})
</script>

<style scoped lang="scss">
.settings-section {
  margin-bottom: $space-6;
}

.section-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: $text-sm;
  font-weight: 600;
  color: var(--text-secondary);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  margin-bottom: $space-3;
}

.settings-card {
  padding: $space-1;
}

.setting-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $space-4;
  padding: $space-4 $space-5;

  &:not(:last-child) {
    border-bottom: 1px solid var(--border);
  }
}

.setting-info {
  flex: 1;
  min-width: 0;
}

.setting-label {
  font-weight: 500;
  font-size: $text-base;
  margin-bottom: 2px;
}

.setting-desc {
  font-size: $text-sm;
  color: var(--text-muted);
}

.toggle {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
  cursor: pointer;

  input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .toggle-slider {
    position: absolute;
    inset: 0;
    background: var(--border-strong);
    border-radius: $radius-full;
    transition: $transition-fast;

    &::before {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #fff;
      transition: $transition-fast;
    }
  }

  input:checked + .toggle-slider {
    background: var(--primary);

    &::before {
      transform: translateX(20px);
    }
  }
}

.btn-sm {
  padding: 5px 10px;
  font-size: $text-xs;
}

/* 桌面端局域网共享地址面板 */
.lan-panel {
  margin: 0 $space-5 $space-4;
  padding: $space-3 $space-4;
  border-radius: $radius-md;
  background: var(--bg-subtle, rgba(0, 0, 0, 0.025));
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lan-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.lan-label {
  font-size: $text-xs;
  color: var(--text-secondary);
  min-width: 82px;
  flex-shrink: 0;
}

.lan-url {
  flex: 1;
  min-width: 160px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: $text-sm;
  color: var(--text-primary);
  word-break: break-all;
}

.lan-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.lan-hint {
  margin: 4px 0 0;
  font-size: $text-xs;
  line-height: 1.5;
  color: var(--text-muted);
}

@media (max-width: $bp-mobile) {
  .setting-item {
    padding: $space-3 $space-4;
  }
}
</style>
