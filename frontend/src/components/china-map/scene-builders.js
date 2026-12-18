import * as THREE from 'three'
import { PALETTE } from './textures'
import { BASE_DEPTH, BASE_SURFACE_Y, normalizeProvince, projectLonLat } from './geo'

// 金色星尘背景 + 底部旋转鎏金罗盘刻度圈
export function buildAtmosphereAndCompass(scene, glowTex) {
  // 1) 柔和金色星尘背景
  const starCount = 220
  const starPos = new Float32Array(starCount * 3)
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 44
    starPos[i * 3 + 1] = -1.5 + Math.random() * 14
    starPos[i * 3 + 2] = (Math.random() - 0.5) * 36
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const starMat = new THREE.PointsMaterial({
    color: 0xf5d49e,
    map: glowTex,
    size: 0.24,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const starField = new THREE.Points(starGeo, starMat)
  scene.add(starField)

  // 2) 底部旋转鎏金罗盘刻度圈
  const compassGroup = new THREE.Group()
  compassGroup.position.set(0.2, -0.04, 0.6)

  for (const [inner, outer, op] of [
    [9.4, 9.48, 0.32],
    [11.2, 11.26, 0.22],
    [7.2, 7.24, 0.16],
  ]) {
    const rGeo = new THREE.RingGeometry(inner, outer, 96)
    rGeo.rotateX(-Math.PI / 2)
    const rMat = new THREE.MeshBasicMaterial({
      color: PALETTE.compassRing,
      transparent: true,
      opacity: op,
      side: THREE.DoubleSide,
    })
    compassGroup.add(new THREE.Mesh(rGeo, rMat))
  }

  // 罗盘径向刻度线
  const tickPts = []
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2
    const major = i % 6 === 0
    const r1 = major ? 9.1 : 9.28
    const r2 = 9.46
    tickPts.push(Math.cos(ang) * r1, 0, Math.sin(ang) * r1, Math.cos(ang) * r2, 0, Math.sin(ang) * r2)
  }
  const tickGeo = new THREE.BufferGeometry()
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3))
  const tickMat = new THREE.LineBasicMaterial({
    color: 0x9b7952,
    transparent: true,
    opacity: 0.42,
  })
  compassGroup.add(new THREE.LineSegments(tickGeo, tickMat))

  scene.add(compassGroup)
  return { compassGroup, starField }
}

// 挤压生成中国省级立体沙盘、省界描边与南海诸岛虚线
export function buildChinaGeometry(scene, chinaGeo, topoTex) {
  const mapGroup = new THREE.Group()
  const provinceRecords = []

  const dashPositions = []

  for (const feature of chinaGeo.features || []) {
    const name = feature.properties?.name || ''
    const isDash = Boolean(feature.properties?.isDash)
    const geom = feature.geometry
    const polygons =
      geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []

    if (isDash) {
      for (const poly of polygons) {
        for (const ring of poly) {
          for (let i = 0; i < ring.length - 1; i++) {
            const a = projectLonLat(ring[i][0], ring[i][1])
            const b = projectLonLat(ring[i + 1][0], ring[i + 1][1])
            dashPositions.push(a.x, 0.14, a.z, b.x, 0.14, b.z)
          }
        }
      }
      continue
    }

    const shapes = []
    const provBorderPts = []

    for (const poly of polygons) {
      if (!poly.length || poly[0].length < 3) continue
      const outer = poly[0]
      const shape = new THREE.Shape()
      outer.forEach((pt, idx) => {
        const { x, z } = projectLonLat(pt[0], pt[1])
        const sy = -z
        if (idx === 0) shape.moveTo(x, sy)
        else shape.lineTo(x, sy)
      })
      shape.closePath()

      for (let h = 1; h < poly.length; h++) {
        const holePts = poly[h]
        if (holePts.length < 3) continue
        const hole = new THREE.Path()
        holePts.forEach((pt, idx) => {
          const { x, z } = projectLonLat(pt[0], pt[1])
          const sy = -z
          if (idx === 0) hole.moveTo(x, sy)
          else hole.lineTo(x, sy)
        })
        hole.closePath()
        shape.holes.push(hole)
      }
      shapes.push(shape)

      for (let i = 0; i < outer.length - 1; i++) {
        const a = projectLonLat(outer[i][0], outer[i][1])
        const b = projectLonLat(outer[i + 1][0], outer[i + 1][1])
        provBorderPts.push(a.x, BASE_SURFACE_Y + 0.012, a.z, b.x, BASE_SURFACE_Y + 0.012, b.z)
      }
    }

    if (!shapes.length) continue

    const provGroup = new THREE.Group()

    const extrudeGeo = new THREE.ExtrudeGeometry(shapes, {
      depth: BASE_DEPTH,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 1,
    })
    extrudeGeo.rotateX(-Math.PI / 2)

    const topMat = new THREE.MeshStandardMaterial({
      color: PALETTE.provinceTop,
      map: topoTex,
      roughness: 0.62,
      metalness: 0.24,
      emissive: 0x000000,
    })
    const sideMat = new THREE.MeshStandardMaterial({
      color: PALETTE.provinceSide,
      roughness: 0.55,
      metalness: 0.35,
    })

    const mesh = new THREE.Mesh(extrudeGeo, [topMat, sideMat])
    provGroup.add(mesh)

    // 常规古铜省界
    let glowBorder = null
    if (provBorderPts.length) {
      const bGeo = new THREE.BufferGeometry()
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(provBorderPts, 3))
      const baseBorder = new THREE.LineSegments(
        bGeo,
        new THREE.LineBasicMaterial({
          color: PALETTE.borderBase,
          transparent: true,
          opacity: 0.82,
        }),
      )
      provGroup.add(baseBorder)

      // 点亮省份的细金发光描边（微抬 0.01 叠加在表面）
      glowBorder = new THREE.LineSegments(
        bGeo.clone(),
        new THREE.LineBasicMaterial({
          color: PALETTE.borderGlow,
          transparent: true,
          opacity: 0.96,
        }),
      )
      glowBorder.position.y = 0.015
      glowBorder.visible = false
      provGroup.add(glowBorder)
    }

    mapGroup.add(provGroup)
    provinceRecords.push({
      name,
      normName: normalizeProvince(name),
      group: provGroup,
      mesh,
      topMat,
      sideMat,
      glowBorder,
      targetLift: 0,
      curLift: 0,
    })
  }

  // 南海诸岛金色虚线
  if (dashPositions.length) {
    const dGeo = new THREE.BufferGeometry()
    dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPositions, 3))
    const dashLines = new THREE.LineSegments(
      dGeo,
      new THREE.LineBasicMaterial({
        color: PALETTE.dashGold,
        transparent: true,
        opacity: 0.82,
      }),
    )
    mapGroup.add(dashLines)
  }

  scene.add(mapGroup)
  return { mapGroup, provinceRecords }
}

export function disposeGroup(scene, group) {
  if (!group) return
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
    else if (obj.material) obj.material.dispose()
  })
  scene.remove(group)
}
