/**
 * 免費地理編碼模組（OpenStreetMap Nominatim + Photon）
 * 專為台灣旅行場景優化：支援由照片 GPS 反查大致區域，以及結合使用者補充的店名/地點進行精準搜尋。
 */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const PHOTON_BASE = 'https://photon.komoot.io';

/**
 * 將 Nominatim 地址物件整理成台灣習慣的簡潔地點名稱
 */
function formatTaiwanAddress(address = {}, fallbackName = '') {
  const city = address.city || address.county || '';
  const district = address.suburb || address.town || address.village || address.city_district || '';
  const road = address.road || address.pedestrian || address.neighbourhood || '';
  const poi = address.tourism || address.amenity || address.shop || address.leisure || '';

  const areaParts = [city, district].filter(Boolean);
  const detailParts = [poi, road].filter(Boolean);

  const shortArea = areaParts.join('') || fallbackName.split(',')[0] || '台灣';
  const fullLabel = [...areaParts, ...detailParts].filter(Boolean).join(' ') || fallbackName;

  return {
    shortArea,
    fullLabel,
  };
}

/**
 * 反向地理編碼：由經緯度反查台灣大致地點名稱
 * @param {number} lat 緯度
 * @param {number} lng 經度
 * @returns {Promise<{ shortArea: string, fullLabel: string, rawDisplay: string }>}
 */
export async function reverseGeocode(lat, lng) {
  const url = new URL(`${NOMINATIM_BASE}/reverse`);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));
  url.searchParams.set('zoom', '17');
  url.searchParams.set('accept-language', 'zh-TW,zh;q=0.9,en;q=0.5');

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`反向定位查詢失敗（HTTP ${res.status}）`);
  }

  const data = await res.json();
  const formatted = formatTaiwanAddress(data.address, data.display_name || '');

  return {
    shortArea: formatted.shortArea,
    fullLabel: formatted.fullLabel,
    rawDisplay: data.display_name || formatted.fullLabel,
  };
}

/**
 * 呼叫 Nominatim 搜尋台灣地點（若提供 biasCoords，優先搜尋附近範圍）
 */
async function queryNominatim(query, biasCoords = null) {
  const url = new URL(`${NOMINATIM_BASE}/search`);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', query);
  url.searchParams.set('countrycodes', 'tw');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '6');
  url.searchParams.set('accept-language', 'zh-TW,zh;q=0.9');

  // 若已有照片偵測的大致座標，優先以周邊約 15 公里作為權重框（不強制鎖死，避免跨區漏搜）
  if (biasCoords && Number.isFinite(biasCoords.lat) && Number.isFinite(biasCoords.lng)) {
    const delta = 0.14;
    const left = (biasCoords.lng - delta).toFixed(4);
    const top = (biasCoords.lat + delta).toFixed(4);
    const right = (biasCoords.lng + delta).toFixed(4);
    const bottom = (biasCoords.lat - delta).toFixed(4);
    url.searchParams.set('viewbox', `${left},${top},${right},${bottom}`);
  }

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return [];

  const items = await res.json();
  return items.map((item) => {
    const formatted = formatTaiwanAddress(item.address, item.display_name);
    return {
      name: item.name || formatted.fullLabel,
      address: formatted.fullLabel || item.display_name,
      lat: Number(Number(item.lat).toFixed(6)),
      lng: Number(Number(item.lon).toFixed(6)),
      provider: 'OSM',
    };
  });
}

/**
 * 呼叫 Photon 搜尋（對店名與模糊地標有良好補全效果），並過濾至台灣經緯度範圍
 */
async function queryPhoton(query, biasCoords = null) {
  const url = new URL(`${PHOTON_BASE}/api/`);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '6');
  // 台灣中心或照片 GPS 作為搜尋加權
  const lat = biasCoords?.lat ?? 23.75;
  const lon = biasCoords?.lng ?? 120.95;
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));

  const res = await fetch(url.toString());
  if (!res.ok) return [];

  const data = await res.json();
  const features = Array.isArray(data.features) ? data.features : [];

  return features
    .map((f) => {
      const [lng, latVal] = f.geometry?.coordinates || [];
      const p = f.properties || {};
      const addressParts = [p.city || p.county || p.state, p.district || p.locality, p.street].filter(Boolean);
      return {
        name: p.name || addressParts.join(' ') || query,
        address: addressParts.join(' ') || p.country || '台灣',
        lat: Number(Number(latVal).toFixed(6)),
        lng: Number(Number(lng).toFixed(6)),
        countrycode: p.countrycode,
        provider: 'Photon',
      };
    })
    // 過濾在台灣本島與離島大致範圍內（含金門馬祖澎湖）
    .filter((item) => item.lat >= 21.5 && item.lat <= 26.5 && item.lng >= 118.0 && item.lng <= 122.5);
}

/**
 * 結合使用者補充的「店名」與「地點/區域」進行台灣精準搜尋
 * @param {{ locationText: string, shopName?: string, biasCoords?: { lat: number, lng: number } | null }} params
 */
export async function searchTaiwanPlaces({ locationText = '', shopName = '', biasCoords = null }) {
  const cleanLoc = locationText.trim();
  const cleanShop = shopName.trim();

  const queries = [];
  if (cleanShop && cleanLoc) {
    queries.push(`${cleanLoc} ${cleanShop}`);
    queries.push(`${cleanShop} 台灣`);
  } else if (cleanShop) {
    queries.push(`${cleanShop} 台灣`);
  }
  if (cleanLoc) {
    queries.push(cleanLoc);
  }

  if (queries.length === 0) {
    return [];
  }

  // 第一輪：使用最精確的組合查詢（Nominatim + Photon 並行）
  const primaryQuery = queries[0];
  const [nomPrimary, phoPrimary] = await Promise.allSettled([
    queryNominatim(primaryQuery, biasCoords),
    queryPhoton(primaryQuery, biasCoords),
  ]);

  let combined = [
    ...(nomPrimary.status === 'fulfilled' ? nomPrimary.value : []),
    ...(phoPrimary.status === 'fulfilled' ? phoPrimary.value : []),
  ];

  // 若組合查詢無結果且還有次要查詢（例如退回只查區域或只查店名），自動補查
  if (combined.length === 0 && queries.length > 1) {
    for (let i = 1; i < queries.length; i += 1) {
      const fallback = await queryNominatim(queries[i], biasCoords).catch(() => []);
      if (fallback.length > 0) {
        combined = fallback;
        break;
      }
    }
  }

  // 依據座標接近度去除重複結果
  const deduped = [];
  for (const item of combined) {
    const isDup = deduped.some(
      (exist) => Math.abs(exist.lat - item.lat) < 0.0004 && Math.abs(exist.lng - item.lng) < 0.0004
    );
    if (!isDup) {
      deduped.push(item);
    }
  }

  return deduped.slice(0, 5);
}
