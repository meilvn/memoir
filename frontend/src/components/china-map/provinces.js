import { normalizeProvince, VISITED_LIFT } from './geo'
import { PALETTE } from './textures'

// 数据卡统计：每个城市优先取省份，无省份时退回城市名
export function countVisitedProvinces(places) {
  const set = new Set()
  for (const p of places) {
    if (p.province) set.add(normalizeProvince(p.province))
    else if (p.city) set.add(normalizeProvince(p.city))
  }
  return set.size
}

// 3D 地图点亮状态：省份与城市名都计入已点亮集合
export function visitedProvinceSet(places) {
  const set = new Set()
  for (const p of places) {
    if (p.province) set.add(normalizeProvince(p.province))
    if (p.city) set.add(normalizeProvince(p.city))
  }
  return set
}

export function applyProvinceStates(provinceRecords, visited, activeProv) {
  for (const rec of provinceRecords) {
    const isActive = Boolean(activeProv && rec.normName === activeProv)
    const isVisited = visited.has(rec.normName)

    if (isActive) {
      rec.topMat.color.setHex(PALETTE.hoverTop)
      rec.topMat.emissive.setHex(PALETTE.hoverEmissive)
      rec.sideMat.color.setHex(PALETTE.visitedSide)
      rec.targetLift = VISITED_LIFT + 0.14
      if (rec.glowBorder) rec.glowBorder.visible = true
    } else if (isVisited) {
      rec.topMat.color.setHex(PALETTE.visitedTop)
      rec.topMat.emissive.setHex(PALETTE.visitedEmissive)
      rec.sideMat.color.setHex(PALETTE.visitedSide)
      rec.targetLift = VISITED_LIFT
      if (rec.glowBorder) rec.glowBorder.visible = true
    } else {
      rec.topMat.color.setHex(PALETTE.provinceTop)
      rec.topMat.emissive.setHex(0x000000)
      rec.sideMat.color.setHex(PALETTE.provinceSide)
      rec.targetLift = 0
      if (rec.glowBorder) rec.glowBorder.visible = false
    }
  }
}
