// ===== 地理投影与 3D 尺寸常量 =====
export const CENTER_LON = 104.2
export const CENTER_LAT = 35.6
export const SCALE_X = 0.258
export const SCALE_Y = SCALE_X / Math.cos((CENTER_LAT * Math.PI) / 180)
export const BASE_DEPTH = 0.54
export const VISITED_LIFT = 0.26
export const BASE_SURFACE_Y = BASE_DEPTH + 0.05

export const RING_CIRC = 2 * Math.PI * 18

export function projectLonLat(lon, lat) {
  const x = (lon - CENTER_LON) * SCALE_X
  const z = -(lat - CENTER_LAT) * SCALE_Y
  return { x, z }
}

export function normalizeProvince(name) {
  return String(name || '')
    .trim()
    .replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)$/u, '')
}

// 按经纬度估算相邻旅行城市之间的直线总里程（单位：公里）
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// 按时间顺序串联城市，估算相邻两城之间的直线总里程
export function estimateTravelKm(chronoList) {
  if (!chronoList || chronoList.length < 2) return 0
  let total = 0
  for (let i = 0; i < chronoList.length - 1; i++) {
    total += haversineKm(chronoList[i].lat, chronoList[i].lon, chronoList[i + 1].lat, chronoList[i + 1].lon)
  }
  return Math.round(total)
}

export function formatDistanceKm(km) {
  if (!km) return '启程中'
  if (km >= 10000) return `${(km / 10000).toFixed(1)} 万 km`
  return `${km.toLocaleString()} km`
}

export function formatPlaceSpan(p) {
  if (!p?.latestAt) return ''
  const y1 = p.earliestAt ? new Date(p.earliestAt).getFullYear() : null
  const y2 = new Date(p.latestAt).getFullYear()
  if (y1 && y1 !== y2) return `${y1} – ${y2} 年造访`
  const d = new Date(p.latestAt)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月造访`
}

export function computeYearRangeLabel(places) {
  const years = places
    .flatMap((p) => [p.earliestAt, p.latestAt])
    .filter(Boolean)
    .map((d) => new Date(d).getFullYear())
    .filter((y) => Number.isFinite(y) && y > 1900)
  if (!years.length) return ''
  const minY = Math.min(...years)
  const maxY = Math.max(...years)
  return minY === maxY ? `${minY} 年` : `${minY} — ${maxY}`
}
