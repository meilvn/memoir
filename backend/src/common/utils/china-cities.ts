export interface ChinaCityInfo {
  name: string
  province: string
  lat: number
  lon: number
  aliases?: string[]
}

/**
 * 中国主要城市与热门旅行目的地坐标字典（离线可用，覆盖全国 34 个省级行政区）
 */
export const CHINA_CITIES: ChinaCityInfo[] = [
  // 直辖市与特别行政区
  { name: '北京', province: '北京市', lat: 39.9042, lon: 116.4074, aliases: ['Beijing'] },
  { name: '上海', province: '上海市', lat: 31.2304, lon: 121.4737, aliases: ['Shanghai'] },
  { name: '天津', province: '天津市', lat: 39.0842, lon: 117.2009, aliases: ['Tianjin'] },
  { name: '重庆', province: '重庆市', lat: 29.563, lon: 106.5516, aliases: ['Chongqing'] },
  { name: '香港', province: '香港特别行政区', lat: 22.3193, lon: 114.1694, aliases: ['Hong Kong'] },
  { name: '澳门', province: '澳门特别行政区', lat: 22.1987, lon: 113.5439, aliases: ['Macau', 'Macao'] },

  // 华东
  { name: '杭州', province: '浙江省', lat: 30.2741, lon: 120.1551, aliases: ['Hangzhou'] },
  { name: '宁波', province: '浙江省', lat: 29.8683, lon: 121.544 },
  { name: '温州', province: '浙江省', lat: 27.9938, lon: 120.6994 },
  { name: '绍兴', province: '浙江省', lat: 30.0303, lon: 120.5802 },
  { name: '嘉兴', province: '浙江省', lat: 30.7461, lon: 120.7555, aliases: ['乌镇', '西塘'] },
  { name: '舟山', province: '浙江省', lat: 29.9855, lon: 122.2072, aliases: ['普陀山'] },
  { name: '湖州', province: '浙江省', lat: 30.8943, lon: 120.0868, aliases: ['莫干山'] },
  { name: '南京', province: '江苏省', lat: 32.0603, lon: 118.7969, aliases: ['Nanjing'] },
  { name: '苏州', province: '江苏省', lat: 31.2989, lon: 120.5853, aliases: ['Suzhou'] },
  { name: '无锡', province: '江苏省', lat: 31.4912, lon: 120.3119 },
  { name: '扬州', province: '江苏省', lat: 32.3942, lon: 119.4129 },
  { name: '常州', province: '江苏省', lat: 31.8112, lon: 119.9741 },
  { name: '徐州', province: '江苏省', lat: 34.2058, lon: 117.2841 },
  { name: '合肥', province: '安徽省', lat: 31.8206, lon: 117.2272 },
  { name: '黄山', province: '安徽省', lat: 29.7147, lon: 118.3375, aliases: ['宏村'] },
  { name: '芜湖', province: '安徽省', lat: 31.3529, lon: 118.4331 },
  { name: '福州', province: '福建省', lat: 26.0745, lon: 119.2965 },
  { name: '厦门', province: '福建省', lat: 24.4798, lon: 118.0894, aliases: ['Xiamen', '鼓浪屿'] },
  { name: '泉州', province: '福建省', lat: 24.8741, lon: 118.6757 },
  { name: '南平', province: '福建省', lat: 26.6418, lon: 118.1777, aliases: ['武夷山'] },
  { name: '南昌', province: '江西省', lat: 28.682, lon: 115.8579 },
  { name: '景德镇', province: '江西省', lat: 29.2688, lon: 117.1784 },
  { name: '九江', province: '江西省', lat: 29.7051, lon: 116.0019, aliases: ['庐山'] },
  { name: '上饶', province: '江西省', lat: 28.4549, lon: 117.9434, aliases: ['婺源'] },
  { name: '济南', province: '山东省', lat: 36.6512, lon: 117.12 },
  { name: '青岛', province: '山东省', lat: 36.0671, lon: 120.3826, aliases: ['Qingdao'] },
  { name: '烟台', province: '山东省', lat: 37.4638, lon: 121.4479 },
  { name: '威海', province: '山东省', lat: 37.5131, lon: 122.1204 },
  { name: '泰安', province: '山东省', lat: 36.2003, lon: 117.0876, aliases: ['泰山'] },
  { name: '济宁', province: '山东省', lat: 35.4149, lon: 116.5871, aliases: ['曲阜'] },

  // 华北与东北
  { name: '石家庄', province: '河北省', lat: 38.0428, lon: 114.5149 },
  { name: '秦皇岛', province: '河北省', lat: 39.9354, lon: 119.6005, aliases: ['北戴河', '阿那亚'] },
  { name: '承德', province: '河北省', lat: 40.9541, lon: 117.9624 },
  { name: '张家口', province: '河北省', lat: 40.7676, lon: 114.8863, aliases: ['崇礼'] },
  { name: '太原', province: '山西省', lat: 37.8706, lon: 112.5489 },
  { name: '大同', province: '山西省', lat: 40.0768, lon: 113.3001 },
  { name: '晋中', province: '山西省', lat: 37.687, lon: 112.7527, aliases: ['平遥'] },
  { name: '呼和浩特', province: '内蒙古自治区', lat: 40.8414, lon: 111.7519 },
  { name: '呼伦贝尔', province: '内蒙古自治区', lat: 49.2116, lon: 119.7657, aliases: ['海拉尔', '满洲里'] },
  { name: '包头', province: '内蒙古自治区', lat: 40.6574, lon: 109.8404 },
  { name: '沈阳', province: '辽宁省', lat: 41.8057, lon: 123.4315 },
  { name: '大连', province: '辽宁省', lat: 38.914, lon: 121.6147, aliases: ['Dalian'] },
  { name: '丹东', province: '辽宁省', lat: 40.0005, lon: 124.3547 },
  { name: '长春', province: '吉林省', lat: 43.8171, lon: 125.3235 },
  { name: '延吉', province: '吉林省', lat: 42.8913, lon: 129.5089, aliases: ['延边'] },
  { name: '白山', province: '吉林省', lat: 41.9399, lon: 126.4236, aliases: ['长白山'] },
  { name: '哈尔滨', province: '黑龙江省', lat: 45.8038, lon: 126.5349, aliases: ['Harbin'] },
  { name: '牡丹江', province: '黑龙江省', lat: 44.5517, lon: 129.6332, aliases: ['雪乡'] },
  { name: '漠河', province: '黑龙江省', lat: 52.972, lon: 122.5362 },

  // 华中与华南
  { name: '郑州', province: '河南省', lat: 34.7466, lon: 113.6253 },
  { name: '洛阳', province: '河南省', lat: 34.6197, lon: 112.454 },
  { name: '开封', province: '河南省', lat: 34.7973, lon: 114.3076 },
  { name: '武汉', province: '湖北省', lat: 30.5928, lon: 114.3055, aliases: ['Wuhan'] },
  { name: '宜昌', province: '湖北省', lat: 30.6919, lon: 111.2865 },
  { name: '恩施', province: '湖北省', lat: 30.2722, lon: 109.4882 },
  { name: '神农架', province: '湖北省', lat: 31.7444, lon: 110.6759 },
  { name: '长沙', province: '湖南省', lat: 28.2282, lon: 112.9388, aliases: ['Changsha'] },
  { name: '张家界', province: '湖南省', lat: 29.1171, lon: 110.4792 },
  { name: '湘西', province: '湖南省', lat: 28.3119, lon: 109.7389, aliases: ['凤凰', '凤凰古城'] },
  { name: '岳阳', province: '湖南省', lat: 29.3571, lon: 113.1289 },
  { name: '广州', province: '广东省', lat: 23.1291, lon: 113.2644, aliases: ['Guangzhou'] },
  { name: '深圳', province: '广东省', lat: 22.5431, lon: 114.0579, aliases: ['Shenzhen'] },
  { name: '珠海', province: '广东省', lat: 22.2707, lon: 113.5767 },
  { name: '佛山', province: '广东省', lat: 23.0215, lon: 113.1214 },
  { name: '东莞', province: '广东省', lat: 23.0207, lon: 113.7518 },
  { name: '潮州', province: '广东省', lat: 23.657, lon: 116.6226 },
  { name: '汕头', province: '广东省', lat: 23.3541, lon: 116.6819 },
  { name: '惠州', province: '广东省', lat: 23.1118, lon: 114.4162 },
  { name: '湛江', province: '广东省', lat: 21.2707, lon: 110.3594 },
  { name: '南宁', province: '广西壮族自治区', lat: 22.817, lon: 108.3665 },
  { name: '桂林', province: '广西壮族自治区', lat: 25.2736, lon: 110.29, aliases: ['Guilin', '阳朔'] },
  { name: '北海', province: '广西壮族自治区', lat: 21.4813, lon: 109.1199, aliases: ['涠洲岛'] },
  { name: '柳州', province: '广西壮族自治区', lat: 24.3255, lon: 109.4159 },
  { name: '海口', province: '海南省', lat: 20.044, lon: 110.1999 },
  { name: '三亚', province: '海南省', lat: 18.2528, lon: 109.5119, aliases: ['Sanya'] },
  { name: '万宁', province: '海南省', lat: 18.7952, lon: 110.3895 },
  { name: '陵水', province: '海南省', lat: 18.506, lon: 110.0372 },

  // 西南
  { name: '成都', province: '四川省', lat: 30.5728, lon: 104.0668, aliases: ['Chengdu', '都江堰'] },
  { name: '乐山', province: '四川省', lat: 29.5521, lon: 103.7656, aliases: ['峨眉山'] },
  { name: '阿坝', province: '四川省', lat: 31.8994, lon: 102.2247, aliases: ['九寨沟', '四姑娘山'] },
  { name: '甘孜', province: '四川省', lat: 30.0495, lon: 101.9623, aliases: ['稻城', '稻城亚丁', '康定'] },
  { name: '西昌', province: '四川省', lat: 27.8944, lon: 102.2641 },
  { name: '绵阳', province: '四川省', lat: 31.4675, lon: 104.6791 },
  { name: '贵阳', province: '贵州省', lat: 26.647, lon: 106.6302 },
  { name: '安顺', province: '贵州省', lat: 26.2531, lon: 105.9476, aliases: ['黄果树'] },
  { name: '黔东南', province: '贵州省', lat: 26.5836, lon: 107.9829, aliases: ['西江千户苗寨', '镇远'] },
  { name: '昆明', province: '云南省', lat: 24.8801, lon: 102.8329, aliases: ['Kunming'] },
  { name: '大理', province: '云南省', lat: 25.6065, lon: 100.2676, aliases: ['Dali'] },
  { name: '丽江', province: '云南省', lat: 26.855, lon: 100.2278, aliases: ['Lijiang'] },
  { name: '香格里拉', province: '云南省', lat: 27.8269, lon: 99.706, aliases: ['迪庆'] },
  { name: '西双版纳', province: '云南省', lat: 22.0077, lon: 100.7974, aliases: ['景洪'] },
  { name: '腾冲', province: '云南省', lat: 25.0205, lon: 98.4906 },
  { name: '芒市', province: '云南省', lat: 24.4334, lon: 98.5849 },
  { name: '拉萨', province: '西藏自治区', lat: 29.6525, lon: 91.1721, aliases: ['Lhasa'] },
  { name: '林芝', province: '西藏自治区', lat: 29.6491, lon: 94.3615 },
  { name: '日喀则', province: '西藏自治区', lat: 29.2669, lon: 88.8806 },

  // 西北
  { name: '西安', province: '陕西省', lat: 34.3416, lon: 108.9398, aliases: ['Xian', "Xi'an"] },
  { name: '延安', province: '陕西省', lat: 36.5854, lon: 109.4896 },
  { name: '汉中', province: '陕西省', lat: 33.0675, lon: 107.0233 },
  { name: '兰州', province: '甘肃省', lat: 36.0611, lon: 103.8343 },
  { name: '敦煌', province: '甘肃省', lat: 40.1421, lon: 94.662 },
  { name: '张掖', province: '甘肃省', lat: 38.9259, lon: 100.4498 },
  { name: '嘉峪关', province: '甘肃省', lat: 39.7731, lon: 98.2892 },
  { name: '天水', province: '甘肃省', lat: 34.5809, lon: 105.7249 },
  { name: '西宁', province: '青海省', lat: 36.6171, lon: 101.7782, aliases: ['青海湖'] },
  { name: '海西', province: '青海省', lat: 37.3771, lon: 97.3698, aliases: ['茶卡', '茶卡盐湖', '格尔木'] },
  { name: '银川', province: '宁夏回族自治区', lat: 38.4872, lon: 106.2309 },
  { name: '中卫', province: '宁夏回族自治区', lat: 37.5002, lon: 105.1968, aliases: ['沙坡头'] },
  { name: '乌鲁木齐', province: '新疆维吾尔自治区', lat: 43.8256, lon: 87.6168, aliases: ['Urumqi'] },
  { name: '伊犁', province: '新疆维吾尔自治区', lat: 43.9169, lon: 81.3241, aliases: ['伊宁', '赛里木湖', '那拉提'] },
  { name: '阿勒泰', province: '新疆维吾尔自治区', lat: 47.8449, lon: 88.1413, aliases: ['喀纳斯', '禾木'] },
  { name: '喀什', province: '新疆维吾尔自治区', lat: 39.4704, lon: 75.9897 },
  { name: '吐鲁番', province: '新疆维吾尔自治区', lat: 42.9513, lon: 89.1898 },

  // 台湾地区
  { name: '台北', province: '台湾省', lat: 25.033, lon: 121.5654, aliases: ['Taipei'] },
  { name: '高雄', province: '台湾省', lat: 22.6273, lon: 120.3014, aliases: ['Kaohsiung'] },
  { name: '台中', province: '台湾省', lat: 24.1477, lon: 120.6736 },
  { name: '花莲', province: '台湾省', lat: 23.9872, lon: 121.6016 },
  { name: '垦丁', province: '台湾省', lat: 21.9465, lon: 120.7966, aliases: ['屏东'] },
]

export function normalizeCityKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/(特别行政区|自治区|自治州|地区|市)$/u, '')
    .toLowerCase()
}

const CITY_INDEX = new Map<string, ChinaCityInfo>()
for (const c of CHINA_CITIES) {
  CITY_INDEX.set(normalizeCityKey(c.name), c)
  for (const a of c.aliases || []) {
    CITY_INDEX.set(normalizeCityKey(a), c)
  }
}

export function lookupChinaCity(raw?: string | null): ChinaCityInfo | null {
  if (!raw) return null
  const key = normalizeCityKey(raw)
  if (!key) return null
  return CITY_INDEX.get(key) || null
}

export function isChinaLocation(
  city?: string | null,
  country?: string | null,
  lat?: number | null,
  lon?: number | null,
): boolean {
  if (lookupChinaCity(city)) return true
  const c = String(country || '').trim().toLowerCase()
  if (c === '中国' || c === 'china' || c === 'cn' || c === '中华人民共和国') return true
  if (
    !c &&
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    lat >= 3 &&
    lat <= 54 &&
    lon >= 73 &&
    lon <= 136
  ) {
    return true
  }
  return false
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * 根据照片/视频自带的 GPS 经纬度，离线匹配最近的中国城市（默认 150 公里半径，
 * 覆盖郊区景点与机场，同时避免把海外城市误判进国内）。
 */
export function findNearestChinaCity(
  lat?: number | null,
  lon?: number | null,
  maxDistanceKm = 150,
): ChinaCityInfo | null {
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon)
  ) {
    return null
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
    return null
  }

  let best: ChinaCityInfo | null = null
  let bestDist = Infinity
  for (const city of CHINA_CITIES) {
    const dist = haversineKm(lat, lon, city.lat, city.lon)
    if (dist < bestDist) {
      bestDist = dist
      best = city
    }
  }
  return best && bestDist <= maxDistanceKm ? best : null
}
