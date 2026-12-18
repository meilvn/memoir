// 每帧动画纯逻辑：省份浮起插值、标点呼吸涟漪、航线流星推进
export function stepProvinceLift(provinceRecords) {
  for (const rec of provinceRecords) {
    if (Math.abs(rec.curLift - rec.targetLift) > 0.001) {
      rec.curLift += (rec.targetLift - rec.curLift) * 0.12
      rec.group.position.y = rec.curLift
    }
  }
}

export function stepBeaconPulses(beaconRecords, activeKey, t) {
  for (const rec of beaconRecords) {
    const isSelected = activeKey === rec.place.key
    const targetScale = isSelected ? 1.35 : 1 + Math.sin(t * 2.0 + rec.phase) * 0.06
    rec.core.scale.set(targetScale, targetScale * 0.52, targetScale)

    const cycle = (t * 0.38 + rec.phase) % 1
    const s = 1 + cycle * (isSelected ? 2.4 : 1.75)
    rec.ring.scale.set(s, 1, s)
    rec.ring.material.opacity = (1 - cycle) * (isSelected ? 0.78 : 0.48)
  }
}

export function stepComets(cometRecords, t) {
  for (const c of cometRecords) {
    const u = (t * c.speed + c.offset) % 1
    c.curve.getPointAt(u, c.head.position)
    c.trails.forEach((bead, idx) => {
      const tu = Math.max(0, u - (idx + 1) * 0.022)
      c.curve.getPointAt(tu, bead.position)
      bead.visible = u > (idx + 1) * 0.022
    })
  }
}
