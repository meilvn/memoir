import * as THREE from 'three'
import { PALETTE } from './textures'
import { BASE_SURFACE_Y, VISITED_LIFT, projectLonLat } from './geo'

// 城市贴地暖金标点 + 按时间串联的 3D 抛物线航线与流星光点
export function buildMarkersAndArcs({ places, chronoList, glowTex, showArcs }) {
  const markersGroup = new THREE.Group()
  const arcsGroup = new THREE.Group()
  const beaconRecords = []
  const cometRecords = []

  const surfaceY = BASE_SURFACE_Y + VISITED_LIFT

  places.forEach((place, idx) => {
    const { x, z } = projectLonLat(place.lon, place.lat)

    // 1) 克制的贴地暖金光晕（像夜航俯瞰城市灯光，不泛滥）
    const haloGeo = new THREE.PlaneGeometry(0.68, 0.68)
    haloGeo.rotateX(-Math.PI / 2)
    const haloMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const halo = new THREE.Mesh(haloGeo, haloMat)
    halo.position.set(x, surfaceY + 0.015, z)
    markersGroup.add(halo)

    // 2) 单圈柔和扩散的细金呼吸环（贴地稳重，取代双层大波纹）
    const rGeo = new THREE.RingGeometry(0.13, 0.165, 32)
    rGeo.rotateX(-Math.PI / 2)
    const rMat = new THREE.MeshBasicMaterial({
      color: PALETTE.ringGold,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring = new THREE.Mesh(rGeo, rMat)
    ring.position.set(x, surfaceY + 0.022, z)
    markersGroup.add(ring)

    // 3) 紧贴地图表面的金属底座环（像真正铆在立体沙盘里的坐标钉）
    const bezelGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.036, 24)
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x3b2618,
      metalness: 0.72,
      roughness: 0.35,
    })
    const bezel = new THREE.Mesh(bezelGeo, bezelMat)
    bezel.position.set(x, surfaceY + 0.02, z)
    bezel.userData = { place }
    markersGroup.add(bezel)

    // 4) 底座中央的贴地暖金亮星圆顶（高德点亮城市同款克制亮点）
    const coreGeo = new THREE.SphereGeometry(0.095, 18, 12)
    coreGeo.scale(1, 0.52, 1)
    const coreMat = new THREE.MeshStandardMaterial({
      color: PALETTE.diamondColor,
      emissive: PALETTE.diamondEmissive,
      emissiveIntensity: 1.05,
      roughness: 0.2,
      metalness: 0.35,
    })
    const core = new THREE.Mesh(coreGeo, coreMat)
    core.position.set(x, surfaceY + 0.042, z)
    core.userData = { place }
    markersGroup.add(core)

    // 隐藏放大点击热区，方便直接在 3D 地图上点中城市点
    const hitGeo = new THREE.SphereGeometry(0.32, 8, 8)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    const hit = new THREE.Mesh(hitGeo, hitMat)
    hit.position.set(x, surfaceY + 0.06, z)
    hit.userData = { place }
    markersGroup.add(hit)

    beaconRecords.push({
      place,
      worldAnchor: new THREE.Vector3(x, surfaceY + 0.045, z),
      core,
      ring,
      phase: idx * 0.7,
    })
  })

  // 按时间串联的金色 3D 抛物线航线 + 动态流星光点
  const chrono = chronoList
  for (let i = 0; i < chrono.length - 1; i++) {
    const a = projectLonLat(chrono[i].lon, chrono[i].lat)
    const b = projectLonLat(chrono[i + 1].lon, chrono[i + 1].lat)
    const p0 = new THREE.Vector3(a.x, surfaceY + 0.08, a.z)
    const p2 = new THREE.Vector3(b.x, surfaceY + 0.08, b.z)
    const dist = p0.distanceTo(p2)
    const mid = new THREE.Vector3(
      (a.x + b.x) / 2,
      surfaceY + Math.min(3.1, Math.max(0.95, dist * 0.34)),
      (a.z + b.z) / 2,
    )
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2)

    // 主航线细金丝带
    const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.02, 6, false)
    const tubeMat = new THREE.MeshBasicMaterial({
      color: PALETTE.arcGold,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    arcsGroup.add(new THREE.Mesh(tubeGeo, tubeMat))

    // 流星光头 + 4 颗渐变尾迹光珠
    const headGeo = new THREE.SphereGeometry(0.075, 12, 12)
    const headMat = new THREE.MeshBasicMaterial({
      color: PALETTE.cometHead,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const head = new THREE.Mesh(headGeo, headMat)
    arcsGroup.add(head)

    const trails = []
    for (let k = 1; k <= 4; k++) {
      const tGeo = new THREE.SphereGeometry(0.06 - k * 0.01, 8, 8)
      const tMat = new THREE.MeshBasicMaterial({
        color: PALETTE.ringGold,
        transparent: true,
        opacity: 0.72 - k * 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      const bead = new THREE.Mesh(tGeo, tMat)
      arcsGroup.add(bead)
      trails.push(bead)
    }

    cometRecords.push({
      curve,
      head,
      trails,
      speed: 0.24 + (i % 3) * 0.04,
      offset: (i * 0.31) % 1,
    })
  }

  arcsGroup.visible = showArcs
  return { markersGroup, arcsGroup, beaconRecords, cometRecords }
}
