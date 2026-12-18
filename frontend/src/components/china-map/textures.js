import * as THREE from 'three'

// 黑曜石鎏金配色体系（与家庭回忆录红陶土暖色一脉相承）
export const PALETTE = {
  provinceTop: 0x221e1a,
  provinceSide: 0x14110e,
  visitedTop: 0x9b5431,
  visitedEmissive: 0x3b1808,
  visitedSide: 0xb9763f,
  hoverTop: 0xc97442,
  hoverEmissive: 0x5c260d,
  borderBase: 0x56483b,
  borderGlow: 0xf4c77c,
  dashGold: 0xc4955e,
  beaconBeam: 0xf0ad5e,
  diamondColor: 0xffe4b3,
  diamondEmissive: 0xe68b3e,
  ringGold: 0xf5be6b,
  arcGold: 0xe6a55a,
  cometHead: 0xfff5db,
  compassRing: 0x6e563d,
}

// 生成离线等高线 + 细微石纹画布贴图，让地图表面有高端浮雕暗纹
export function createTopographyTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 256, 256)

  // 细微石质噪点
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256
    const y = Math.random() * 256
    const v = 236 + Math.floor(Math.random() * 18)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fillRect(x, y, 2, 2)
  }

  // 柔和等高线暗纹
  ctx.strokeStyle = 'rgba(180, 150, 120, 0.22)'
  ctx.lineWidth = 1
  for (let r = 24; r < 240; r += 26) {
    ctx.beginPath()
    ctx.ellipse(128, 128, r, r * 0.62, 0.35, 0, Math.PI * 2)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(0.18, 0.18)
  return tex
}

// 生成柔和径向光斑贴图（给地面光晕和星尘用）
export function createGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  grad.addColorStop(0, 'rgba(255, 232, 185, 0.95)')
  grad.addColorStop(0.35, 'rgba(240, 165, 84, 0.5)')
  grad.addColorStop(0.7, 'rgba(201, 111, 74, 0.15)')
  grad.addColorStop(1, 'rgba(201, 111, 74, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}
