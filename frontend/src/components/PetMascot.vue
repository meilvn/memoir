<template>
  <!--
    小陶本体。除了原有的卖萌交互，现在还是「助手入口」：
    - 单击 → emit('activate')，由 App 打开对话面板
    - 长按/拖拽 → 仅移动位置，不触发入口（避免想挪个位置就弹窗）
    - aria-hidden 改为可聚焦按钮：它是全站唯一的 AI 入口，必须能被键盘/读屏发现
  -->
  <button v-if="visible" ref="el" type="button" class="pet"
       :class="[`c-${color}`, state, { dragging, wiggle, 'is-open': panelOpen }]"
       :style="{ left: pos.x + 'px', top: pos.y + 'px', right: 'auto', bottom: 'auto' }"
       :aria-label="panelOpen ? '收起小陶助手' : '呼叫小陶助手'"
       :aria-expanded="panelOpen ? 'true' : 'false'"
       :title="panelOpen ? '收起小陶' : '点我叫小陶帮忙找回忆'"
       @mousedown="onPetDown"
       @keydown.enter.prevent="onTrigger"
       @keydown.space.prevent="onTrigger"
       @mouseenter="onEnterPet"
       @mouseleave="onLeavePet">
    <svg viewBox="0 0 100 110" class="pet-svg" aria-hidden="true">
      <ellipse class="ground" cx="50" cy="106" rx="30" ry="3.5" />

      <!-- 小短手 -->
      <ellipse class="arm l" cx="24" cy="70" rx="5" ry="7.5" />
      <ellipse class="arm r" cx="76" cy="70" rx="5" ry="7.5" />

      <!-- 菌褶 -->
      <path class="gill" d="M10,56 Q50,70 90,56 L90,62 Q50,76 10,62 Z" />

      <!-- 菌柄 -->
      <path class="stem" d="M27,54 L73,54 L70,94 Q50,103 30,94 Z" />

      <!-- 小短脚 -->
      <ellipse class="foot l" cx="38" cy="99" rx="6" ry="3" />
      <ellipse class="foot r" cx="62" cy="99" rx="6" ry="3" />

      <!-- 伞盖 -->
      <path class="cap" d="M6,58 C6,20 26,8 50,8 C74,8 94,20 94,58 Q50,70 6,58 Z" />
      <circle class="spot s1" cx="30" cy="28" r="6" />
      <circle class="spot s2" cx="66" cy="22" r="5" />
      <circle class="spot s3" cx="52" cy="42" r="4.5" />

      <!-- 普通眼睛（跟随鼠标） -->
      <g class="eye-normal">
        <g class="eye-l">
          <circle class="pupil" cx="41" cy="68" r="5.5" />
          <circle class="shine" cx="39.2" cy="66.2" r="1.8" />
        </g>
        <g class="eye-r">
          <circle class="pupil" cx="59" cy="68" r="5.5" />
          <circle class="shine" cx="57.2" cy="66.2" r="1.8" />
        </g>
      </g>

      <!-- 开心月牙眼 -->
      <g class="eye-happy">
        <path d="M35,70 Q41,63 47,70" />
        <path d="M53,70 Q59,63 65,70" />
      </g>

      <!-- 睡眠线眼 -->
      <g class="eye-sleep">
        <line x1="35" y1="68" x2="47" y2="68" />
        <line x1="53" y1="68" x2="65" y2="68" />
      </g>

      <!-- 眩晕螺旋眼 -->
      <g class="eye-dizzy">
        <text x="41" y="72" text-anchor="middle">@</text>
        <text x="59" y="72" text-anchor="middle">@</text>
      </g>

      <!-- 腮红 -->
      <ellipse class="cheek l" cx="32" cy="78" rx="4.5" ry="3" />
      <ellipse class="cheek r" cx="68" cy="78" rx="4.5" ry="3" />

      <!-- 嘴：默认微笑 / 开心张嘴 -->
      <path class="mouth" d="M46,80 Q50,84 54,80" />
      <path class="mouth-open" d="M44,79 Q50,88 56,79 Q50,83 44,79 Z" />
    </svg>

    <i v-if="state === 'sleep'" class="zzz">z z z</i>
    <i v-if="hearts" class="heart-pop">♥</i>
    <i v-if="state === 'dizzy'" class="stars">✦ ✦ ✦</i>
  </button>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({
  color: { type: String, default: 'cream' },
  // 由 App 传入的面板状态（打开时小陶保持"说话脸"，并抬高 z-index 压在面板之上）
  panelOpen: { type: Boolean, default: false },
  // 由对话面板回写的表情：idle | happy | shy | sleep | dizzy | thinking | speaking
  externalState: { type: String, default: '' },
})

const emit = defineEmits(['activate', 'move'])

const route = useRoute()
const authStore = useAuthStore()
const el = ref(null)
const state = ref('idle') // idle | happy | shy | sleep | dizzy
const hearts = ref(false)
const dragging = ref(false)
const wiggle = ref(false)
const pos = ref({ x: 0, y: 0 })
const hasOpened = ref(false)

// 面板传来的状态直接映射到已有表情，SVG 与 keyframes 完全复用：
// thinking → 持续摇头（见 .pet.thinking）；speaking → happy 张嘴说话
const STATE_MAP = { thinking: 'thinking', speaking: 'happy', idle: 'idle', happy: 'happy', shy: 'shy', dizzy: 'dizzy', sleep: 'sleep' }

const visible = computed(() => authStore.isLoggedIn && route.name !== 'login' && route.name !== 'register')

let idleTimer = null
let wiggleTimer = null
let clickTimes = []
let dragMoved = false
let offX = 0, offY = 0

function setIdleTimer() {
  clearTimeout(idleTimer)
  // 面板打开时不睡着，否则用户抬头发现小陶在打盹很出戏
  if (props.panelOpen) return
  idleTimer = setTimeout(() => { state.value = 'sleep' }, 12000)
}

function wake() {
  if (state.value === 'dizzy') return
  if (state.value === 'sleep') state.value = 'idle'
  setIdleTimer()
}

// 外部状态覆盖内部状态；外部传空则回落到内部 idling 逻辑
watch(
  () => props.externalState,
  (s) => {
    if (!s) return
    const mapped = STATE_MAP[s]
    if (mapped) state.value = mapped
    if (s !== 'sleep') setIdleTimer()
  },
)

watch(
  () => props.panelOpen,
  (open) => {
    if (open) {
      hasOpened.value = true
      clearTimeout(idleTimer)
      if (state.value === 'sleep') state.value = 'idle'
    } else {
      state.value = 'idle'
      setIdleTimer()
    }
  },
)

function onMove(e) {
  if (dragging.value) return
  wake()
  const pet = el.value
  if (!pet) return
  const r = pet.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const dx = e.clientX - cx
  const dy = e.clientY - cy
  const dist = Math.hypot(dx, dy) || 1
  const max = 1.6
  const px = (dx / dist) * Math.min(max, dist / 50)
  const py = (dy / dist) * Math.min(max, dist / 50)
  pet.style.setProperty('--px', px.toFixed(2) + 'px')
  pet.style.setProperty('--py', py.toFixed(2) + 'px')
}

function onWindowClick(e) {
  if (el.value && el.value.contains(e.target)) return
  if (state.value === 'dizzy') return
  wake()
  hearts.value = false
  requestAnimationFrame(() => { hearts.value = true })
  setTimeout(() => (hearts.value = false), 900)
}

function onEnterPet() {
  if (state.value === 'sleep' || state.value === 'dizzy') return
  state.value = 'shy'
}
function onLeavePet() {
  if (state.value === 'shy') state.value = 'idle'
}

function onPetDown(e) {
  if (e.button !== undefined && e.button !== 0) return
  wake()
  const pet = el.value
  const r = pet.getBoundingClientRect()
  offX = e.clientX - r.left
  offY = e.clientY - r.top
  dragging.value = true
  dragMoved = false
  const startX = e.clientX
  const startY = e.clientY
  // 拖拽前的位置：若判定为误触（移动 < 4px）则还原，保证单击不产生位移
  const prevPos = { ...pos.value }

  const onMouseMove = (ev) => {
    if (Math.abs(ev.clientX - startX) > 4 || Math.abs(ev.clientY - startY) > 4) dragMoved = true
    if (!dragMoved) return
    const nx = Math.max(0, Math.min(window.innerWidth - 70, ev.clientX - offX))
    const ny = Math.max(0, Math.min(window.innerHeight - 70, ev.clientY - offY))
    pos.value = { x: nx, y: ny }
  }
  const onMouseUp = () => {
    dragging.value = false
    window.removeEventListener('mousemove', onMouseMove)
    window.removeEventListener('mouseup', onMouseUp)
    if (!dragMoved) {
      // 位移不足视为点击：还原坐标，交回入口逻辑
      pos.value = prevPos
      onPetClick()
    } else {
      emit('move', { ...pos.value })
    }
  }
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
}

/** 单击（非拖拽）：第一次点击打开面板，之后每次点击切换开合 */
function onPetClick() {
  if (state.value === 'dizzy') return
  const now = Date.now()
  clickTimes = clickTimes.filter((t) => now - t < 1500)
  clickTimes.push(now)
  // 连点 4 次仍是原有的"晕眩"彩蛋，保留角色性格
  if (clickTimes.length >= 4) {
    state.value = 'dizzy'
    clickTimes = []
    setTimeout(() => { if (state.value === 'dizzy') state.value = 'idle' }, 1800)
    return
  }
  state.value = 'happy'
  setTimeout(() => { if (state.value === 'happy') state.value = 'idle' }, 600)
  onTrigger()
}

/** 入口动作：键盘 Enter/Space 与鼠标单击共用 */
function onTrigger() {
  wake()
  emit('activate', { x: pos.value.x, y: pos.value.y })
}

// 供 App 读取当前坐标（面板定位锚点）
function getAnchor() {
  return { ...pos.value }
}

defineExpose({ getAnchor })

// 随机小动作：歪头
function scheduleWiggle() {
  wiggleTimer = setInterval(() => {
    if (state.value !== 'idle') return
    wiggle.value = true
    setTimeout(() => (wiggle.value = false), 700)
  }, 5000 + Math.random() * 3000)
}

onMounted(() => {
  pos.value = { x: window.innerWidth - 78, y: window.innerHeight - 128 }
  window.addEventListener('mousemove', onMove, { passive: true })
  window.addEventListener('click', onWindowClick)
  scheduleWiggle()
  setIdleTimer()
})
onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onMove)
  window.removeEventListener('click', onWindowClick)
  clearInterval(wiggleTimer)
  clearTimeout(idleTimer)
})
</script>

<style scoped>
.pet {
  position: fixed;
  width: 64px;
  height: 70px;
  z-index: 900;
  cursor: grab;
  user-select: none;
  touch-action: none;
  animation: breathe 3s ease-in-out infinite;
  transform-origin: center bottom;
  /* 改成 <button> 后需抹掉 UA 默认样式，否则会带边框和灰底 */
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  -webkit-tap-highlight-color: transparent;
}
.pet:active { cursor: grabbing; }
/* 面板打开时压到面板之上，保证入口始终可见、可再次点击收起 */
.pet.is-open { z-index: 950; }
/* 只给键盘操作留可见焦点，鼠标点击不显示描边（否则会像一圈脏边框） */
.pet:focus { outline: none; }
.pet:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 3px;
  border-radius: 50%;
}
.pet-svg { width: 100%; height: 100%; display: block; overflow: visible; }

/* —— 部件配色（项目色板，扁平无渐变）—— */
.ground { fill: rgba(45, 26, 18, 0.12); }
.cap { fill: var(--primary); }
.gill { fill: #e9d6ba; }
.stem, .arm { fill: #f7eedd; }
.foot { fill: #d9bfa0; }
.spot { fill: #fbf4e8; }
.pupil { fill: #2d2a26; }
.shine { fill: #fff; }
.cheek { fill: var(--primary-light); opacity: 0.55; }
.mouth {
  fill: none;
  stroke: #8a5a3a;
  stroke-width: 2;
  stroke-linecap: round;
}
.mouth-open { fill: #9a5a44; display: none; }

/* 瞳孔跟随鼠标 */
.eye-l, .eye-r { transform: translate(var(--px, 0), var(--py, 0)); }

/* 状态专用眼睛默认隐藏 */
.eye-happy, .eye-sleep, .eye-dizzy { display: none; }
.eye-happy path {
  fill: none;
  stroke: #2d2a26;
  stroke-width: 2.6;
  stroke-linecap: round;
}
.eye-sleep line {
  stroke: #2d2a26;
  stroke-width: 2.4;
  stroke-linecap: round;
}
.eye-dizzy text {
  font-size: 10px;
  font-weight: 900;
  fill: #2d2a26;
  font-family: 'Segoe UI', sans-serif;
}

/* —— 状态切换 —— */
/* 开心 */
.pet.happy { animation: happy-jump 0.6s cubic-bezier(0.34, 1.56, 0.64, 1); }
.pet.happy .eye-normal { display: none; }
.pet.happy .eye-happy { display: block; }
.pet.happy .mouth { display: none; }
.pet.happy .mouth-open { display: block; }
.pet.happy .arm.r { transform: rotate(-35deg) translate(-2px, -3px); }

/* 害羞 */
.pet.shy .cheek { opacity: 0.9; }
.pet.shy .eye-l { transform: translate(-1.4px, 0); }
.pet.shy .arm.l { transform: rotate(35deg) translate(2px, -3px); }

/* 睡眠 */
.pet.sleep { animation: sleep-breath 3.4s ease-in-out infinite; }
.pet.sleep .eye-normal { display: none; }
.pet.sleep .eye-sleep { display: block; }

/* 眩晕 */
.pet.dizzy { animation: dizzy-shake 0.5s ease-in-out infinite; }
.pet.dizzy .eye-normal { display: none; }
.pet.dizzy .eye-dizzy { display: block; }

/* 拖拽 */
.pet.dragging { animation: drag-kick 0.3s ease-in-out infinite; }
.pet.dragging .foot { animation: feet-kick 0.3s ease-in-out infinite alternate; }

/* 随机歪头（单次） */
.pet.wiggle { animation: wiggle 0.7s ease; }
/* 对话面板"思考中"：小陶持续摇头晃脑直到出结果。
   必须写在 .wiggle 之后才能覆盖那条单次动画。 */
.pet.thinking { animation: think-sway 1.1s ease-in-out infinite; }
.pet.thinking .eye-normal .pupil { opacity: 0.75; }
@keyframes think-sway {
  0%, 100% { transform: rotate(-5deg) translateY(0); }
  50% { transform: rotate(5deg) translateY(-3px); }
}

/* —— 气泡 —— */
.zzz {
  position: absolute;
  top: -8px;
  right: -10px;
  z-index: 6;
  font-size: 11px;
  color: #8a6a4a;
  font-weight: 700;
  letter-spacing: 1px;
  animation: zzz-float 2.4s ease-in-out infinite;
}
.heart-pop {
  position: absolute;
  top: -14px;
  left: 50%;
  z-index: 6;
  color: var(--primary);
  font-size: 15px;
  animation: heart-rise 0.9s ease-out forwards;
}
.stars {
  position: absolute;
  top: -14px;
  left: 50%;
  z-index: 6;
  transform: translateX(-50%);
  font-size: 12px;
  color: #c98a3a;
  letter-spacing: 3px;
  animation: stars-spin 0.8s linear infinite;
}

/* —— keyframes —— */
@keyframes breathe {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.02, 0.98); }
}
@keyframes happy-jump {
  0% { transform: translateY(0) scale(1, 1); }
  25% { transform: translateY(4px) scale(1.1, 0.85); }
  55% { transform: translateY(-14px) scale(0.95, 1.07); }
  80% { transform: translateY(0) scale(1.07, 0.92); }
  100% { transform: translateY(0) scale(1); }
}
@keyframes sleep-breath {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.04, 1.04); }
}
@keyframes dizzy-shake {
  0%, 100% { transform: rotate(-7deg); }
  50% { transform: rotate(7deg); }
}
@keyframes drag-kick {
  0%, 100% { transform: rotate(-3deg); }
  50% { transform: rotate(3deg); }
}
@keyframes feet-kick {
  from { transform: rotate(-10deg); }
  to { transform: rotate(10deg); }
}
@keyframes wiggle {
  0%, 100% { transform: rotate(0); }
  30% { transform: rotate(-10deg) translateY(-2px); }
  60% { transform: rotate(8deg); }
}
@keyframes zzz-float {
  0% { opacity: 0; transform: translateY(4px); }
  30% { opacity: 1; }
  100% { opacity: 0; transform: translateY(-10px); }
}
@keyframes heart-rise {
  0% { opacity: 0; transform: translate(-50%, 4px) scale(0.6); }
  30% { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -18px) scale(1.1); }
}
@keyframes stars-spin {
  from { transform: translateX(-50%) rotate(0deg); }
  to { transform: translateX(-50%) rotate(360deg); }
}

/* —— 伞盖配色（color 控制伞盖）—— */
.c-peach .cap { fill: var(--primary-light); }
.c-mint .cap { fill: var(--accent-mint, #a8d8a8); }
.c-cocoa .cap { fill: var(--primary-dark); }
</style>
