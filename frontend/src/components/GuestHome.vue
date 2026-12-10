<template>
  <div class="guest-home">
    <!-- 访客顶栏 -->
    <header class="topbar">
      <router-link to="/" class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <rect x="3" y="4" width="18" height="16" rx="3" fill="#FFF7F0" />
            <circle cx="8.6" cy="9.4" r="1.8" fill="#E09B7D" />
            <path d="M5.5 16.5L10.2 11.8L13.5 14.8L15.8 12.6L18.5 16.5H5.5Z" fill="#A85635" />
          </svg>
        </span>
        <span>家庭回忆录</span>
      </router-link>
      <div class="topbar-actions">
        <router-link to="/login" class="btn btn-ghost btn-sm">登录</router-link>
        <router-link to="/register" class="btn btn-primary btn-sm">创建账号</router-link>
      </div>
    </header>

    <!-- Hero -->
    <section class="hero">
      <div class="orb orb-a" aria-hidden="true" />
      <div class="orb orb-b" aria-hidden="true" />

      <div class="hero-grid">
        <div class="hero-copy">
          <p class="eyebrow">Family Memoir · 家庭回忆</p>
          <h1 class="hero-title">每一张照片，<br />都是<span class="accent">回家</span>的路</h1>
          <p class="hero-sub">把散落在手机里的照片与故事收拢到一处，按时间慢慢读，和家人一起记住。</p>

          <div class="hero-cta">
            <router-link to="/register" class="btn btn-primary">
              创建我的回忆录
              <AppIcon name="arrowRight" :size="15" />
            </router-link>
            <router-link to="/login" class="btn btn-ghost">已有账号，登录</router-link>
          </div>

          <p class="hero-trust">
            <AppIcon name="eyeOff" :size="13" />
            家庭私密 · 仅成员可见 · 无广告打扰
          </p>
        </div>

        <div class="polaroids" aria-hidden="true">
          <figure class="polaroid p1">
            <div class="photo g1"><AppIcon name="image" :size="30" /></div>
            <figcaption>1998 · 夏</figcaption>
          </figure>
          <figure class="polaroid p2">
            <div class="photo g2"><AppIcon name="heart" :size="30" /></div>
            <figcaption>2012 · 春节</figcaption>
          </figure>
          <figure class="polaroid p3">
            <div class="photo g3"><AppIcon name="book" :size="30" /></div>
            <figcaption>2024 · 生日</figcaption>
          </figure>
        </div>
      </div>
    </section>

    <!-- 能力说明 -->
    <section class="section">
      <div class="section-head">
        <h2>它帮你记住这些</h2>
        <span class="eyebrow">What it keeps</span>
      </div>
      <div class="features">
        <article class="feature">
          <div class="feature-icon"><AppIcon name="clock" :size="20" /></div>
          <h3>按时间归档</h3>
          <p>照片自动落进年月日的格子里，翻到任何一天，都能看见那天的光。</p>
        </article>
        <article class="feature">
          <div class="feature-icon"><AppIcon name="book" :size="20" /></div>
          <h3>照片配故事</h3>
          <p>一张照片写一段话，文字和影像一起存下来，越久越有味道。</p>
        </article>
        <article class="feature">
          <div class="feature-icon"><AppIcon name="user" :size="20" /></div>
          <h3>全家一起看</h3>
          <p>邀请家人加入，共同上传与浏览。私密空间，只有自己人。</p>
        </article>
      </div>
    </section>

    <!-- 使用流程 -->
    <section class="section">
      <div class="section-head">
        <h2>三步，把回忆安顿好</h2>
        <span class="eyebrow">How it works</span>
      </div>
      <div class="steps">
        <div class="step lead">
          <span class="step-no">01 · 上传</span>
          <h3>把照片交给我们</h3>
          <p>照片、视频都可以，支持批量拖入，原图清晰保存。</p>
        </div>
        <div class="step">
          <span class="step-no">02 · 整理</span>
          <h3>建相册、写故事</h3>
          <p>按年份或主题归类，给重要的那张写几句心里话。</p>
        </div>
        <div class="step">
          <span class="step-no">03 · 回顾</span>
          <h3>慢慢翻，慢慢想</h3>
          <p>时间线与「历史上的今天」，会替你记起忘了的日子。</p>
        </div>
      </div>
    </section>

    <!-- 时间轴示意 -->
    <section class="section">
      <div class="section-head">
        <h2>一条属于你家的时间线</h2>
        <span class="eyebrow">Timeline</span>
      </div>
      <div class="timeline-card">
        <div class="tl">
          <div class="tl-line" aria-hidden="true" />
          <div class="tl-node">
            <div class="tl-dot" />
            <div class="tl-year">1998</div>
            <div class="tl-cap">第一次全家旅行</div>
          </div>
          <div class="tl-node">
            <div class="tl-dot" />
            <div class="tl-year">2012</div>
            <div class="tl-cap">老屋的春节</div>
          </div>
          <div class="tl-node">
            <div class="tl-dot" />
            <div class="tl-year">2020</div>
            <div class="tl-cap">搬进新家</div>
          </div>
          <div class="tl-node ghost">
            <div class="tl-dot" />
            <div class="tl-year">今年</div>
            <div class="tl-cap">等你来填</div>
          </div>
        </div>
        <p class="tl-hint">登录后，这里会换成你家真实的年份与照片</p>
      </div>
    </section>

    <!-- 底部 CTA -->
    <section class="cta-band">
      <div>
        <h2>开始记录你家的回忆</h2>
        <p>免费使用。照片只属于你和家人，不会被公开检索。</p>
      </div>
      <div class="cta-actions">
        <router-link to="/register" class="btn btn-white">创建账号</router-link>
        <router-link to="/login" class="btn btn-outline-white">登录</router-link>
      </div>
    </section>

    <p class="foot">家庭回忆录 · 一个安静存放回忆的地方</p>
  </div>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'
</script>

<style scoped lang="scss">
.guest-home {
  max-width: 1080px;
  margin: 0 auto;
  padding: 0 $space-5 $space-6;
}

/* ===== 访客顶栏 ===== */
.topbar {
  height: 72px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: $font-serif;
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  text-decoration: none;
}

.brand-mark {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: linear-gradient(145deg, var(--primary-light) 0%, var(--primary) 52%, var(--primary-dark) 100%);
  color: #fff;
  display: grid;
  place-items: center;
  box-shadow: 0 2px 6px rgba(var(--primary-rgb), 0.28);
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* ===== 按钮 ===== */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: $space-2;
  height: 44px;
  padding: 0 22px;
  border-radius: $radius-md;
  font-size: $text-sm;
  font-weight: 500;
  text-decoration: none;
  transition: $transition;

  &.btn-sm {
    height: 38px;
    padding: 0 16px;
    font-size: 13px;
  }

  &.btn-primary {
    background: var(--primary-dark);
    color: #fff;
    box-shadow: 0 8px 18px rgba(var(--primary-rgb), 0.25);

    &:hover {
      background: var(--primary);
      transform: translateY(-1px);
    }
  }

  &.btn-ghost {
    background: transparent;
    color: var(--text-primary);
    border: 1px solid var(--border-strong);

    &:hover {
      border-color: var(--primary);
      color: var(--primary-text);
    }
  }

  &.btn-white {
    background: #fff;
    color: var(--primary-text);
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.14);

    &:hover {
      background: #FFF7F2;
      transform: translateY(-1px);
    }
  }

  &.btn-outline-white {
    background: transparent;
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.55);

    &:hover {
      border-color: #fff;
      background: rgba(255, 255, 255, 0.08);
    }
  }
}

/* ===== Hero ===== */
.hero {
  position: relative;
  background: linear-gradient(135deg, var(--bg-warm) 0%, var(--bg-light) 100%);
  border-radius: $radius-lg;
  padding: 56px $space-7;
  overflow: hidden;
  margin-bottom: 56px;
}

.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(52px);
  opacity: 0.55;
  pointer-events: none;
}

.orb-a {
  width: 240px;
  height: 240px;
  top: -80px;
  right: 10%;
  background: rgba(var(--primary-rgb), 0.28);
}

.orb-b {
  width: 180px;
  height: 180px;
  bottom: -70px;
  left: 4%;
  background: rgba(var(--primary-rgb), 0.2);
}

.hero-grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: $space-7;
  align-items: center;
}

.eyebrow {
  font-size: 11px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--text-muted);
  font-weight: 500;
}

.hero-title {
  font-family: $font-serif;
  font-size: 42px;
  font-weight: 600;
  line-height: 1.32;
  letter-spacing: 0.01em;
  color: var(--text-primary);
  margin: 14px 0 18px;

  .accent {
    color: var(--primary-text);
  }
}

.hero-sub {
  font-size: $text-base;
  color: var(--text-secondary);
  max-width: 30em;
}

.hero-cta {
  display: flex;
  flex-wrap: wrap;
  gap: $space-3;
  margin-top: 30px;
}

.hero-trust {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 22px;
  font-size: $text-xs;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

/* ===== 照片卡组合 ===== */
.polaroids {
  position: relative;
  width: 340px;
  height: 392px;
  justify-self: end;
}

.polaroid {
  position: absolute;
  background: var(--bg-card);
  border: 1px solid var(--border);
  padding: 10px 10px 40px;
  border-radius: 4px;
  box-shadow: 0 24px 52px rgba(0, 0, 0, 0.16), 0 5px 12px rgba(0, 0, 0, 0.08);

  .photo {
    aspect-ratio: 3 / 4;
    border-radius: 2px;
    display: grid;
    place-items: center;
    color: rgba(255, 255, 255, 0.95);

    :deep(.app-icon) {
      filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.14));
    }
  }

  figcaption {
    margin-top: 11px;
    font-family: $font-serif;
    font-size: 11px;
    letter-spacing: 0.12em;
    color: var(--text-muted);
    text-align: center;
  }
}

.p1 {
  width: 160px;
  left: 6px;
  top: 20px;
  transform: rotate(-8deg);

  figcaption { visibility: hidden; }
}

.p2 {
  width: 170px;
  left: 92px;
  top: -4px;
  transform: rotate(4.5deg);
  z-index: 2;

  figcaption { visibility: hidden; }
}

.p3 {
  width: 156px;
  left: 78px;
  top: 100px;
  transform: rotate(-2deg);
  z-index: 3;
}

.g1 { background: linear-gradient(150deg, #EBCDBB, #D89B7C); }
.g2 { background: linear-gradient(150deg, #DCE3D2, #AEBE9E); }
.g3 { background: linear-gradient(150deg, #EBD8BC, #C9A97F); }

/* ===== 区块通用 ===== */
.section {
  margin-bottom: 56px;
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $space-4;
  margin-bottom: $space-5;

  h2 {
    font-family: $font-serif;
    font-size: 28px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }
}

/* ===== 能力说明 ===== */
.features {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.feature {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-lg;
  padding: 26px $space-5;

  h3 {
    font-size: 16px;
    font-weight: 600;
    margin-bottom: $space-2;
  }

  p {
    font-size: 13.5px;
    color: var(--text-secondary);
    line-height: 1.75;
  }
}

.feature-icon {
  width: 42px;
  height: 42px;
  border-radius: 11px;
  background: rgba(var(--primary-rgb), 0.09);
  color: var(--primary-text);
  display: grid;
  place-items: center;
  margin-bottom: $space-4;
}

/* ===== 使用流程 ===== */
.steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.step {
  border-top: 2px solid var(--border);
  padding-top: 18px;

  &.lead {
    border-top-color: var(--primary);
  }

  h3 {
    font-size: 17px;
    font-weight: 600;
    margin: $space-2 0 6px;
  }

  p {
    font-size: 13.5px;
    color: var(--text-secondary);
  }
}

.step-no {
  font-family: $font-serif;
  font-size: 13px;
  letter-spacing: 0.14em;
  color: var(--primary-text);
}

/* ===== 时间轴示意 ===== */
.timeline-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: $radius-lg;
  padding: 34px $space-6 28px;
}

.tl {
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
}

.tl-line {
  position: absolute;
  left: 6%;
  right: 6%;
  top: 6px;
  height: 2px;
  background: var(--border);
}

.tl-node {
  position: relative;
  text-align: center;
}

.tl-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--primary);
  border: 3px solid var(--bg-card);
  box-shadow: 0 0 0 1px rgba(var(--primary-rgb), 0.25);
  margin: 0 auto $space-4;
  position: relative;
  z-index: 1;
}

.tl-node.ghost .tl-dot {
  background: var(--border-strong);
  box-shadow: none;
}

.tl-year {
  font-family: $font-serif;
  font-size: 20px;
  font-weight: 600;
}

.tl-cap {
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: $space-1;
}

.tl-hint {
  text-align: center;
  font-size: $text-xs;
  color: var(--text-muted);
  margin-top: 26px;
}

/* ===== 底部 CTA ===== */
.cta-band {
  background: linear-gradient(120deg, var(--primary-dark) 0%, var(--primary) 100%);
  border-radius: 18px;
  padding: 44px $space-7;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 28px;
  margin-bottom: 40px;

  h2 {
    font-family: $font-serif;
    font-size: 28px;
    font-weight: 600;
    color: #fff;
    margin-bottom: $space-2;
  }

  p {
    font-size: 13.5px;
    color: rgba(255, 255, 255, 0.82);
  }
}

.cta-actions {
  display: flex;
  gap: $space-3;
  flex-shrink: 0;
}

.foot {
  text-align: center;
  font-size: $text-xs;
  color: var(--text-muted);
  padding: $space-2 0 $space-6;
}

/* ===== 响应式 ===== */
@media (max-width: 900px) {
  .hero {
    padding: 40px $space-5;
  }

  .hero-grid {
    grid-template-columns: 1fr;
    gap: 36px;
  }

  .hero-title {
    font-size: 32px;
  }

  .polaroids {
    width: 280px;
    height: 330px;
    justify-self: center;
    margin: 0 auto;
  }

  .p1 { width: 128px; left: 2px; top: 20px; }
  .p2 { width: 138px; left: 72px; top: 0; }
  .p3 { width: 124px; left: 56px; top: 68px; }

  .features,
  .steps {
    grid-template-columns: 1fr;
  }

  .cta-band {
    flex-direction: column;
    align-items: flex-start;
    padding: 32px 26px;
  }

  .timeline-card {
    padding: 26px 20px;
  }

  .tl-year {
    font-size: 16px;
  }

  .topbar-actions .btn-ghost {
    display: none;
  }
}

@media (max-width: 640px) {
  .guest-home {
    padding: 0 $space-4 $space-6;
  }

  .hero {
    padding: 32px $space-4;
  }

  .hero-title {
    font-size: 28px;
  }
}
</style>
