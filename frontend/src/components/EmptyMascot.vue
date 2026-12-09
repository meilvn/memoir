<template>
  <div class="empty-mascot" :class="[`c-${color}`, `pose-${pose}`]" aria-hidden="true">
    <div class="mushroom">
      <svg viewBox="0 0 100 110">
        <ellipse class="ground" cx="50" cy="106" rx="30" ry="3.5" />
        <ellipse class="arm l" cx="24" cy="70" rx="5" ry="7.5" />
        <ellipse class="arm r" cx="76" cy="70" rx="5" ry="7.5" />
        <path class="gill" d="M10,56 Q50,70 90,56 L90,62 Q50,76 10,62 Z" />
        <path class="stem" d="M27,54 L73,54 L70,94 Q50,103 30,94 Z" />
        <ellipse class="foot l" cx="38" cy="99" rx="6" ry="3" />
        <ellipse class="foot r" cx="62" cy="99" rx="6" ry="3" />
        <path class="cap" d="M6,58 C6,20 26,8 50,8 C74,8 94,20 94,58 Q50,70 6,58 Z" />
        <circle class="spot s1" cx="30" cy="28" r="6" />
        <circle class="spot s2" cx="66" cy="22" r="5" />
        <circle class="spot s3" cx="52" cy="42" r="4.5" />
        <circle class="pupil l" cx="41" cy="68" r="5.5" />
        <circle class="pupil r" cx="59" cy="68" r="5.5" />
        <circle class="shine l" cx="39.2" cy="66.2" r="1.8" />
        <circle class="shine r" cx="57.2" cy="66.2" r="1.8" />
        <ellipse class="cheek l" cx="32" cy="78" rx="4.5" ry="3" />
        <ellipse class="cheek r" cx="68" cy="78" rx="4.5" ry="3" />
        <path class="mouth" d="M46,80 Q50,84 54,80" />
      </svg>
    </div>
    <div class="prop">
      <slot />
    </div>
  </div>
</template>

<script setup>
defineProps({
  pose: { type: String, default: 'book' },
  color: { type: String, default: 'cream' }
})
</script>

<style scoped lang="scss">
.empty-mascot {
  position: relative;
  width: 110px;
  height: 110px;
  margin: 0 auto $space-3;
}

.mushroom {
  position: absolute;
  left: 50%;
  bottom: 16px;
  width: 82px;
  height: 90px;
  transform: translateX(-50%);
  animation: float-body 3s ease-in-out infinite;
}
.mushroom svg { width: 100%; height: 100%; display: block; overflow: visible; }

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

/* 伞盖配色（color 控制伞盖） */
.c-peach .cap { fill: var(--primary-light); }
.c-mint .cap { fill: var(--accent-mint, #a8d8a8); }
.c-cocoa .cap { fill: var(--primary-dark); }

.prop {
  position: absolute;
  right: 4px;
  bottom: 24px;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--bg-light, #f0ebe4);
  border: 1px solid var(--border, #e5ddd2);
  display: grid;
  place-items: center;
  color: var(--primary, #c96f4a);
  font-size: 18px;
  animation: float-prop 3s ease-in-out infinite;
  animation-delay: 0.4s;
}

@keyframes float-body {
  0%, 100% { transform: translateX(-50%) translateY(0); }
  50% { transform: translateX(-50%) translateY(-5px); }
}
@keyframes float-prop {
  0%, 100% { transform: translateY(0) rotate(-4deg); }
  50% { transform: translateY(-5px) rotate(2deg); }
}
</style>
