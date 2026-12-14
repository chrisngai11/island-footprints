/**
 * Leaflet 互動地圖控制模組
 * 預設視角聚焦台灣，使用 100% 免費圖磚與自訂風景/美食 SVG 圖釘。
 */

const TAIWAN_CENTER = [23.75, 120.95];
const TAIWAN_ZOOM = 8;

const TILE_LAYERS = [
  {
    id: 'nlsc',
    label: '台灣地圖',
    url: 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}',
    attribution: '&copy; 內政部國土測繪中心 (NLSC)',
    maxZoom: 19,
  },
  {
    id: 'osm',
    label: '全球街道',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap 貢獻者',
    maxZoom: 19,
  },
  {
    id: 'satellite',
    label: '衛星影像',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18,
  },
];

/**
 * 建立自訂分類圖釘（風景：山峰 / 美食：餐具 / 臨時選點：準星）
 */
function createPinIcon(category) {
  let svgInner = '';
  if (category === 'food') {
    // 餐具圖示
    svgInner = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"></path>
        <path d="M7 2v20"></path>
        <path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"></path>
      </svg>`;
  } else if (category === 'temp') {
    svgInner = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="4"></circle>
        <path d="M12 2v4M12 18v4M2 12h4M18 12h4"></path>
      </svg>`;
  } else {
    // 風景山脈圖示
    svgInner = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="m8 3 4 8 5-5 5 15H2L8 3z"></path>
      </svg>`;
  }

  return L.divIcon({
    className: 'custom-pin-icon',
    html: `
      <div class="pin-marker">
        <div class="pin-bubble ${category}">
          <span class="pin-inner">${svgInner}</span>
        </div>
      </div>
    `,
    iconSize: [40, 48],
    iconAnchor: [20, 44],
  });
}

export class TravelMapController {
  constructor(containerId) {
    this.map = L.map(containerId, {
      center: TAIWAN_CENTER,
      zoom: TAIWAN_ZOOM,
      zoomControl: true,
    });

    this.layerIndex = 0;
    this.currentTileLayer = null;
    this.markerLayer = L.layerGroup().addTo(this.map);
    this.tempMarker = null;
    this.isPickMode = false;
    this.onPickCallback = null;

    this.applyTileLayer(0);

    // 監聽地圖點擊事件（僅在手動選點模式觸發）
    this.map.on('click', (e) => {
      if (!this.isPickMode || !this.onPickCallback) return;
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      this.setTempMarker(lat, lng, true);
      this.onPickCallback({ lat, lng });
    });
  }

  /**
   * 套用指定索引的免費地圖圖層
   */
  applyTileLayer(index) {
    if (this.currentTileLayer) {
      this.map.removeLayer(this.currentTileLayer);
    }
    const cfg = TILE_LAYERS[index % TILE_LAYERS.length];
    this.layerIndex = index % TILE_LAYERS.length;
    this.currentTileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(this.map);
    return cfg.label;
  }

  /**
   * 循環切換下一個免費圖層
   */
  cycleTileLayer() {
    return this.applyTileLayer(this.layerIndex + 1);
  }

  /**
   * 飛回台灣全島視角
   */
  resetToTaiwan() {
    this.map.flyTo(TAIWAN_CENTER, TAIWAN_ZOOM, { duration: 0.7 });
  }

  /**
   * 移動到指定座標
   */
  focusCoords(lat, lng, zoom = 15) {
    this.map.flyTo([lat, lng], zoom, { duration: 0.65 });
  }

  /**
   * 渲染所有符合篩選條件的旅行圖釘
   */
  renderRecords(records, onPinClick) {
    this.markerLayer.clearLayers();

    for (const rec of records) {
      if (!Number.isFinite(rec.lat) || !Number.isFinite(rec.lng)) continue;

      const marker = L.marker([rec.lat, rec.lng], {
        icon: createPinIcon(rec.category === 'food' ? 'food' : 'scenery'),
        title: rec.shopName ? `${rec.shopName}（${rec.location}）` : rec.location,
      });

      marker.on('click', () => {
        this.focusCoords(rec.lat, rec.lng, Math.max(this.map.getZoom(), 14));
        onPinClick(rec);
      });

      marker.addTo(this.markerLayer);
    }
  }

  /**
   * 在地圖上放置或更新臨時預覽圖釘（可拖曳微調）
   */
  setTempMarker(lat, lng, draggable = true) {
    if (this.tempMarker) {
      this.map.removeLayer(this.tempMarker);
    }
    this.tempMarker = L.marker([lat, lng], {
      icon: createPinIcon('temp'),
      draggable,
      zIndexOffset: 1000,
    }).addTo(this.map);

    if (draggable) {
      this.tempMarker.on('dragend', () => {
        const pos = this.tempMarker.getLatLng();
        if (this.onPickCallback) {
          this.onPickCallback({
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6)),
          });
        }
      });
    }
  }

  clearTempMarker() {
    if (this.tempMarker) {
      this.map.removeLayer(this.tempMarker);
      this.tempMarker = null;
    }
  }

  /**
   * 開啟 / 關閉地圖直接點選模式
   */
  setPickMode(active, onPick = null) {
    this.isPickMode = active;
    this.onPickCallback = onPick;
    const el = this.map.getContainer();
    el.style.cursor = active ? 'crosshair' : '';
  }
}
