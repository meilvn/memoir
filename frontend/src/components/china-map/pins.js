import * as THREE from 'three'

// 把 3D 地表锚点投影到屏幕坐标，并处理邻近防遮挡错位与移动端安全区夹取
export function layoutProjectedPins({
  beacons,
  camera,
  width: w,
  height: h,
  photoPinsMode,
  isMobile,
  mobileSheetOpen,
}) {
  const next = []
  const tmp = new THREE.Vector3()
  const baseLiftPx = photoPinsMode ? 26 : 11

  for (const rec of beacons) {
    tmp.copy(rec.worldAnchor).project(camera)
    const visible = tmp.z >= -1 && tmp.z <= 1
    const ax = (tmp.x * 0.5 + 0.5) * w
    const ay = (-tmp.y * 0.5 + 0.5) * h
    next.push({
      place: rec.place,
      ax: Math.round(ax),
      ay: Math.round(ay),
      x: ax,
      y: ay - baseLiftPx,
      visible: visible && ax >= -60 && ax <= w + 60 && ay >= 12 && ay <= h + 24,
    })
  }

  // 对邻近城市（如上海/杭州）做轻度防遮挡错位，地表锚点 (ax, ay) 始终锁定城市真实位置
  if (next.length > 1) {
    const minDx = isMobile
      ? (photoPinsMode ? 64 : 22)
      : (photoPinsMode ? 76 : 82)
    const minDy = isMobile
      ? (photoPinsMode ? 64 : 22)
      : (photoPinsMode ? 74 : 32)
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < next.length; i++) {
        for (let j = i + 1; j < next.length; j++) {
          const a = next[i]
          const b = next[j]
          if (!a.visible || !b.visible) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const pushX = (minDx - Math.abs(dx)) * 0.35 * (dx >= 0 ? 1 : -1)
            const pushY = (minDy - Math.abs(dy)) * 0.42 * (dy >= 0 ? 1 : -1)
            a.x -= pushX
            b.x += pushX
            a.y -= pushY
            b.y += pushY
          }
        }
      }
    }
  }

  if (isMobile) {
    const halfPinWidth = photoPinsMode ? 38 : 34
    const topSafe = 64
    const bottomSafe = mobileSheetOpen ? 268 : 154
    for (const item of next) {
      item.x = Math.min(w - halfPinWidth - 6, Math.max(halfPinWidth + 6, item.x))
      item.y = Math.min(h - bottomSafe, Math.max(topSafe, item.y))
    }
  }

  for (const item of next) {
    item.x = Math.round(item.x)
    item.y = Math.round(item.y)
    item.nudged = Math.hypot(item.x - item.ax, item.y - (item.ay - baseLiftPx)) > 6
  }

  return next
}
