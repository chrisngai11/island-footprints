/**
 * 島嶼足跡 — 主應用程式入口
 * 整合全螢幕地圖、照片 EXIF 自動偵測、台灣精準地理搜尋、IndexedDB 儲存與詳情抽屜。
 */

import { TravelMapController } from './map.js';
import { extractPhotoMetadata, compressImageToDataUrl } from './exif.js';
import { reverseGeocode, searchTaiwanPlaces } from './geocoder.js';
import {
  getAllRecords,
  saveRecord,
  deleteRecord,
  mergeRecords,
  replaceAllRecords,
  getDeletedIds,
  saveDeletedIds,
  markRecordDeleted,
  clearDeletedMark,
  downloadBackupJson,
} from './storage.js';
import {
  getSavedClientId,
  saveClientId,
  getLastSyncTime,
  isSignedIn,
  getCurrentUser,
  signInWithGoogle,
  signOutGoogle,
  syncWithGoogleDrive,
} from './gdrive.js';

// ---------- 範例 SVG 示意圖（不依賴外部圖床，確保離線或測試都能正常顯示） ----------
function buildSampleIllustration(type, title, subtitle) {
  const isFood = type === 'food';
  const bg1 = isFood ? '#f6d5be' : '#b7dfd7';
  const bg2 = isFood ? '#d95d24' : '#0f766e';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="800" height="600" fill="url(#g)"/>
      ${
        isFood
          ? `<circle cx="400" cy="260" r="115" fill="rgba(255,255,255,0.22)"/>
             <circle cx="400" cy="260" r="78" fill="rgba(255,255,255,0.34)"/>`
          : `<path d="M0 440 L220 240 L390 380 L560 210 L800 420 L800 600 L0 600 Z" fill="rgba(12,60,55,0.28)"/>
             <circle cx="620" cy="145" r="52" fill="rgba(255,255,255,0.32)"/>`
      }
      <text x="56" y="495" fill="#ffffff" font-family="sans-serif" font-size="40" font-weight="700">${title}</text>
      <text x="56" y="542" fill="rgba(255,255,255,0.9)" font-family="sans-serif" font-size="22">${subtitle}</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function getSampleRecords() {
  return [
    {
      id: 'sample-taipei-elephant-mountain',
      category: 'scenery',
      location: '台北市信義區 象山步道',
      shopName: '',
      foodName: '',
      date: '2026-11-18',
      note: '傍晚爬上六巨石看台北 101 與夕陽，微風很舒服（此為範例足跡，可隨時刪除）。',
      photoDataUrl: buildSampleIllustration('scenery', '象山步道日落', '台北市信義區 · 範例風景照片'),
      lat: 25.02735,
      lng: 121.57605,
      resolvedAddress: '台北市信義區 象山親山步道',
      coordSource: '範例定位',
      createdAt: Date.now() - 2000,
    },
    {
      id: 'sample-tainan-beef-soup',
      category: 'food',
      location: '台南市中西區 國華街周邊',
      shopName: '府城溫體牛肉湯（範例）',
      foodName: '招牌溫體牛肉湯、肉燥飯',
      date: '2026-12-02',
      note: '湯頭清甜、牛肉軟嫩，清晨來一碗超滿足（此為範例足跡，可隨時刪除）。',
      photoDataUrl: buildSampleIllustration('food', '台南溫體牛肉湯', '台南市中西區 · 範例美食照片'),
      lat: 22.99492,
      lng: 120.19725,
      resolvedAddress: '台南市中西區 國華街三段附近',
      coordSource: '範例定位',
      createdAt: Date.now() - 1000,
    },
  ];
}

// ---------- 應用狀態 ----------
const state = {
  records: [],
  filter: 'all',
  selectedRecordId: null,
  galleryPhotos: [],
  galleryIndex: 0,
  draft: {
    photoDataUrl: '',
    lat: null,
    lng: null,
    resolvedAddress: '',
    coordSource: '',
    exifBiasCoords: null,
  },
};

// ---------- DOM 參照 ----------
const els = {
  recordCountBadge: document.getElementById('recordCountBadge'),
  filterBtns: document.querySelectorAll('.filter-btn'),
  btnResetTaiwan: document.getElementById('btnResetTaiwan'),
  btnToggleLayer: document.getElementById('btnToggleLayer'),
  layerLabel: document.getElementById('layerLabel'),
  btnBackupModal: document.getElementById('btnBackupModal'),
  btnGoogleDrive: document.getElementById('btnGoogleDrive'),
  driveOnlineDot: document.getElementById('driveOnlineDot'),
  driveBtnLabel: document.getElementById('driveBtnLabel'),
  btnOpenAddModal: document.getElementById('btnOpenAddModal'),

  pickModeBanner: document.getElementById('pickModeBanner'),
  btnCancelPick: document.getElementById('btnCancelPick'),

  // 詳情抽屜
  detailDrawer: document.getElementById('detailDrawer'),
  detailCategoryPill: document.getElementById('detailCategoryPill'),
  detailPhoto: document.getElementById('detailPhoto'),
  btnPrevPhoto: document.getElementById('btnPrevPhoto'),
  btnNextPhoto: document.getElementById('btnNextPhoto'),
  photoCounter: document.getElementById('photoCounter'),
  detailThumbStrip: document.getElementById('detailThumbStrip'),
  detailPlaceTitle: document.getElementById('detailPlaceTitle'),
  detailDate: document.getElementById('detailDate'),
  detailFoodBox: document.getElementById('detailFoodBox'),
  detailShopRow: document.getElementById('detailShopRow'),
  detailShopName: document.getElementById('detailShopName'),
  detailDishRow: document.getElementById('detailDishRow'),
  detailFoodName: document.getElementById('detailFoodName'),
  detailAddress: document.getElementById('detailAddress'),
  detailNoteWrap: document.getElementById('detailNoteWrap'),
  detailNote: document.getElementById('detailNote'),
  detailCoordText: document.getElementById('detailCoordText'),
  detailSourceBadge: document.getElementById('detailSourceBadge'),
  btnEditRecord: document.getElementById('btnEditRecord'),
  btnDeleteRecord: document.getElementById('btnDeleteRecord'),
  btnCloseDrawer: document.getElementById('btnCloseDrawer'),

  // 新增 / 編輯表單彈窗
  recordModal: document.getElementById('recordModal'),
  modalTitle: document.getElementById('modalTitle'),
  recordForm: document.getElementById('recordForm'),
  editingId: document.getElementById('editingId'),
  btnCloseModal: document.getElementById('btnCloseModal'),
  btnCancelModal: document.getElementById('btnCancelModal'),
  btnSaveRecord: document.getElementById('btnSaveRecord'),

  photoDropZone: document.getElementById('photoDropZone'),
  photoInput: document.getElementById('photoInput'),
  photoEmptyState: document.getElementById('photoEmptyState'),
  photoPreviewWrap: document.getElementById('photoPreviewWrap'),
  photoPreview: document.getElementById('photoPreview'),
  btnChangePhoto: document.getElementById('btnChangePhoto'),
  exifStatus: document.getElementById('exifStatus'),

  categoryRadios: document.querySelectorAll('input[name="category"]'),
  inputLocation: document.getElementById('inputLocation'),
  inputDate: document.getElementById('inputDate'),
  foodFields: document.getElementById('foodFields'),
  inputShopName: document.getElementById('inputShopName'),
  inputFoodName: document.getElementById('inputFoodName'),
  inputNote: document.getElementById('inputNote'),

  coordStatusPill: document.getElementById('coordStatusPill'),
  btnPreciseSearch: document.getElementById('btnPreciseSearch'),
  btnPickOnMap: document.getElementById('btnPickOnMap'),
  searchResultsWrap: document.getElementById('searchResultsWrap'),
  selectedCoordBox: document.getElementById('selectedCoordBox'),
  selectedPlaceSummary: document.getElementById('selectedPlaceSummary'),
  selectedLatLng: document.getElementById('selectedLatLng'),
  selectedSourceTag: document.getElementById('selectedSourceTag'),

  // 備份與 Drive 彈窗
  backupModal: document.getElementById('backupModal'),
  btnExportJson: document.getElementById('btnExportJson'),
  inputImportJson: document.getElementById('inputImportJson'),
  btnLoadSamples: document.getElementById('btnLoadSamples'),
  driveModal: document.getElementById('driveModal'),
  driveSignedOutBox: document.getElementById('driveSignedOutBox'),
  driveSignedInBox: document.getElementById('driveSignedInBox'),
  driveUserAvatar: document.getElementById('driveUserAvatar'),
  driveUserName: document.getElementById('driveUserName'),
  driveUserEmail: document.getElementById('driveUserEmail'),
  driveLastSyncText: document.getElementById('driveLastSyncText'),
  driveFeedback: document.getElementById('driveFeedback'),
  inputGoogleClientId: document.getElementById('inputGoogleClientId'),
  btnSaveClientId: document.getElementById('btnSaveClientId'),
  btnGoogleSignIn: document.getElementById('btnGoogleSignIn'),
  btnDriveSyncNow: document.getElementById('btnDriveSyncNow'),
  btnGoogleSignOut: document.getElementById('btnGoogleSignOut'),
  currentOriginCode: document.getElementById('currentOriginCode'),

  toast: document.getElementById('toast'),
};

const mapCtrl = new TravelMapController('map');
let toastTimer = null;

// ---------- 輔助工具 ----------
function showToast(msg, duration = 2600) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, duration);
}

function setExifStatus(type, message) {
  if (!message) {
    els.exifStatus.className = 'status-banner hidden';
    els.exifStatus.textContent = '';
    return;
  }
  els.exifStatus.className = `status-banner ${type}`;
  els.exifStatus.textContent = message;
}

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getSelectedCategory() {
  const checked = document.querySelector('input[name="category"]:checked');
  return checked ? checked.value : 'scenery';
}

function syncFoodFieldsVisibility() {
  const isFood = getSelectedCategory() === 'food';
  els.foodFields.classList.toggle('hidden', !isFood);
}

function updateDraftCoordUI() {
  const { lat, lng, resolvedAddress, coordSource } = state.draft;
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    els.coordStatusPill.textContent = '已定位';
    els.coordStatusPill.className = 'coord-pill ready';
    els.selectedCoordBox.classList.remove('hidden');
    els.selectedPlaceSummary.textContent = resolvedAddress || els.inputLocation.value.trim() || '已選定地圖座標';
    els.selectedLatLng.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    els.selectedSourceTag.textContent = coordSource || '已定位';
  } else {
    els.coordStatusPill.textContent = '尚未定位';
    els.coordStatusPill.className = 'coord-pill pending';
    els.selectedCoordBox.classList.add('hidden');
  }
}

// ---------- 渲染地圖圖釘與統計 ----------
function refreshMapAndCounters() {
  const filtered = state.records.filter((r) => {
    if (state.filter === 'all') return true;
    return r.category === state.filter;
  });

  els.recordCountBadge.textContent = `${state.records.length} 筆足跡`;
  mapCtrl.renderRecords(filtered, (rec) => openDetailDrawer(rec));
}

// ---------- 圖釘詳情抽屜（支援單圖與多圖相簿輪播） ----------
function renderDetailGallery() {
  const photos = state.galleryPhotos;
  const total = photos.length;
  const idx = Math.max(0, Math.min(state.galleryIndex, total - 1));
  state.galleryIndex = idx;

  els.detailPhoto.src = photos[idx] || '';

  const isMulti = total > 1;
  els.btnPrevPhoto.classList.toggle('hidden', !isMulti);
  els.btnNextPhoto.classList.toggle('hidden', !isMulti);
  els.photoCounter.classList.toggle('hidden', !isMulti);
  els.detailThumbStrip.classList.toggle('hidden', !isMulti);

  if (isMulti) {
    els.photoCounter.textContent = `${idx + 1} / ${total}`;
    els.detailThumbStrip.innerHTML = '';
    photos.forEach((src, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `thumb-item${i === idx ? ' active' : ''}`;
      btn.setAttribute('aria-label', `第 ${i + 1} 張照片`);
      btn.innerHTML = `<img src="${src}" alt="縮圖 ${i + 1}" />`;
      btn.addEventListener('click', () => {
        state.galleryIndex = i;
        renderDetailGallery();
      });
      els.detailThumbStrip.appendChild(btn);
    });
  }
}

function openDetailDrawer(rec) {
  state.selectedRecordId = rec.id;

  const isFood = rec.category === 'food';
  els.detailCategoryPill.textContent = isFood ? '美食 / 探店' : '風景 / 景點';
  els.detailCategoryPill.className = `category-pill ${isFood ? 'food' : 'scenery'}`;

  const photoList =
    Array.isArray(rec.photos) && rec.photos.length > 0
      ? rec.photos
      : [rec.photoDataUrl || buildSampleIllustration(rec.category, rec.location, '未上傳照片')];

  state.galleryPhotos = photoList;
  state.galleryIndex = 0;
  renderDetailGallery();
  els.detailPlaceTitle.textContent = rec.shopName ? `${rec.shopName}` : rec.location;
  els.detailDate.textContent = rec.date ? `造訪日期：${rec.date}` : '未填寫日期';

  // 美食資訊卡
  const hasFoodInfo = Boolean(rec.shopName || rec.foodName);
  els.detailFoodBox.classList.toggle('hidden', !hasFoodInfo);
  els.detailShopRow.classList.toggle('hidden', !rec.shopName);
  els.detailDishRow.classList.toggle('hidden', !rec.foodName);
  els.detailShopName.textContent = rec.shopName || '';
  els.detailFoodName.textContent = rec.foodName || '';

  els.detailAddress.textContent = rec.resolvedAddress || rec.location || '台灣';

  const hasNote = Boolean(rec.note && rec.note.trim());
  els.detailNoteWrap.classList.toggle('hidden', !hasNote);
  els.detailNote.textContent = rec.note || '';

  els.detailCoordText.textContent = `${rec.lat.toFixed(5)}, ${rec.lng.toFixed(5)}`;
  els.detailSourceBadge.textContent = rec.coordSource || '地圖定位';

  els.detailDrawer.classList.remove('hidden');
}

function closeDetailDrawer() {
  state.selectedRecordId = null;
  els.detailDrawer.classList.add('hidden');
}

// ---------- 新增 / 編輯表單控制 ----------
function resetDraftForm(recordToEdit = null) {
  els.recordForm.reset();
  els.searchResultsWrap.innerHTML = '';
  els.searchResultsWrap.classList.add('hidden');
  setExifStatus('', '');
  mapCtrl.clearTempMarker();

  if (recordToEdit) {
    els.modalTitle.textContent = '編輯旅行足跡';
    els.editingId.value = recordToEdit.id;

    const radio = document.querySelector(`input[name="category"][value="${recordToEdit.category}"]`);
    if (radio) radio.checked = true;
    syncFoodFieldsVisibility();

    els.inputLocation.value = recordToEdit.location || '';
    els.inputDate.value = recordToEdit.date || getTodayStr();
    els.inputShopName.value = recordToEdit.shopName || '';
    els.inputFoodName.value = recordToEdit.foodName || '';
    els.inputNote.value = recordToEdit.note || '';

    state.draft = {
      photoDataUrl: recordToEdit.photoDataUrl || '',
      lat: recordToEdit.lat,
      lng: recordToEdit.lng,
      resolvedAddress: recordToEdit.resolvedAddress || recordToEdit.location || '',
      coordSource: recordToEdit.coordSource || '已儲存定位',
      exifBiasCoords: { lat: recordToEdit.lat, lng: recordToEdit.lng },
    };

    if (state.draft.photoDataUrl) {
      els.photoPreview.src = state.draft.photoDataUrl;
      els.photoPreviewWrap.classList.remove('hidden');
      els.photoEmptyState.classList.add('hidden');
    } else {
      els.photoPreviewWrap.classList.add('hidden');
      els.photoEmptyState.classList.remove('hidden');
    }
  } else {
    els.modalTitle.textContent = '新增台灣旅行足跡';
    els.editingId.value = '';
    els.inputDate.value = getTodayStr();
    syncFoodFieldsVisibility();

    els.photoPreview.src = '';
    els.photoPreviewWrap.classList.add('hidden');
    els.photoEmptyState.classList.remove('hidden');

    state.draft = {
      photoDataUrl: '',
      lat: null,
      lng: null,
      resolvedAddress: '',
      coordSource: '',
      exifBiasCoords: null,
    };
  }

  updateDraftCoordUI();
}

function openRecordModal(recordToEdit = null) {
  closeDetailDrawer();
  resetDraftForm(recordToEdit);
  els.recordModal.classList.remove('hidden');
}

function closeRecordModal() {
  els.recordModal.classList.add('hidden');
  mapCtrl.setPickMode(false);
  els.pickModeBanner.classList.add('hidden');
  mapCtrl.clearTempMarker();
}

// ---------- 照片上傳與 EXIF 自動偵測 ----------
async function handlePhotoFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('請選擇圖片檔案（JPG、PNG、HEIC 等）');
    return;
  }

  setExifStatus('info', '正在讀取照片並自動偵測地點資訊...');

  try {
    // 重要：必須先從原始檔案讀取 EXIF，再透過 Canvas 壓縮圖片
    const [meta, compressedDataUrl] = await Promise.all([
      extractPhotoMetadata(file),
      compressImageToDataUrl(file),
    ]);

    state.draft.photoDataUrl = compressedDataUrl;
    els.photoPreview.src = compressedDataUrl;
    els.photoPreviewWrap.classList.remove('hidden');
    els.photoEmptyState.classList.add('hidden');

    if (meta.takenDate) {
      els.inputDate.value = meta.takenDate;
    }

    if (Number.isFinite(meta.lat) && Number.isFinite(meta.lng)) {
      state.draft.lat = meta.lat;
      state.draft.lng = meta.lng;
      state.draft.exifBiasCoords = { lat: meta.lat, lng: meta.lng };
      state.draft.coordSource = '照片 GPS 偵測';

      mapCtrl.setTempMarker(meta.lat, meta.lng, true);
      mapCtrl.focusCoords(meta.lat, meta.lng, 15);
      updateDraftCoordUI();

      setExifStatus('info', '已讀取照片 GPS 座標，正在反查台灣大致地點...');

      try {
        const rev = await reverseGeocode(meta.lat, meta.lng);
        state.draft.resolvedAddress = rev.fullLabel;
        if (!els.inputLocation.value.trim()) {
          els.inputLocation.value = rev.fullLabel;
        }
        updateDraftCoordUI();
        setExifStatus(
          'success',
          `已自動偵測大致位置：${rev.fullLabel}。你可以補充店名或詳細地名後按「精準搜尋」微調定位。`
        );
      } catch {
        setExifStatus(
          'success',
          `已從照片讀取 GPS 座標（${meta.lat.toFixed(4)}, ${meta.lng.toFixed(4)}），請補充地點或店名。`
        );
      }
    } else {
      setExifStatus(
        'warn',
        '這張照片未包含內建 GPS 資訊（例如經由通訊軟體傳送或截圖）。請輸入地點/店名後按「精準搜尋」，或直接在地圖上點選位置。'
      );
    }
  } catch (err) {
    console.error(err);
    setExifStatus('warn', '圖片處理失敗，請更換其他照片再試一次。');
  }
}

// ---------- 結合補充資料的台灣精準搜尋 ----------
async function handlePreciseSearch() {
  const locationText = els.inputLocation.value.trim();
  const shopName = els.inputShopName.value.trim();

  if (!locationText && !shopName) {
    showToast('請先輸入「去了哪裡」或「哪家店」再搜尋');
    els.inputLocation.focus();
    return;
  }

  els.btnPreciseSearch.disabled = true;
  els.btnPreciseSearch.textContent = '搜尋台灣地點中...';
  els.searchResultsWrap.innerHTML = '';
  els.searchResultsWrap.classList.add('hidden');

  try {
    const results = await searchTaiwanPlaces({
      locationText,
      shopName,
      biasCoords: state.draft.exifBiasCoords,
    });

    if (results.length === 0) {
      els.searchResultsWrap.innerHTML = `
        <div class="status-banner warn">
          找不到完全符合的店家或地址，建議縮短關鍵字（例如只保留縣市＋路名），或點擊「在地圖上點選位置」直接標記。
        </div>`;
      els.searchResultsWrap.classList.remove('hidden');
      return;
    }

    for (const item of results) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      btn.innerHTML = `
        <strong>${escapeHtml(item.name)}</strong>
        <span>${escapeHtml(item.address)}（${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}）</span>
      `;
      btn.addEventListener('click', () => {
        state.draft.lat = item.lat;
        state.draft.lng = item.lng;
        state.draft.resolvedAddress = item.address || item.name;
        state.draft.coordSource = '精準搜尋定位';

        if (!els.inputLocation.value.trim()) {
          els.inputLocation.value = item.name;
        }

        mapCtrl.setTempMarker(item.lat, item.lng, true);
        mapCtrl.focusCoords(item.lat, item.lng, 16);
        updateDraftCoordUI();
        els.searchResultsWrap.classList.add('hidden');
        showToast(`已精準定位至：${item.name}`);
      });
      els.searchResultsWrap.appendChild(btn);
    }

    els.searchResultsWrap.classList.remove('hidden');
  } catch (err) {
    console.error(err);
    showToast('定位搜尋暫時無法連線，請改用「在地圖上點選位置」');
  } finally {
    els.btnPreciseSearch.disabled = false;
    els.btnPreciseSearch.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
      依輸入的地點 / 店名精準搜尋`;
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- 地圖手動選點 / 拖曳微調 ----------
function enterMapPickMode() {
  els.recordModal.classList.add('hidden');
  els.pickModeBanner.classList.remove('hidden');

  if (Number.isFinite(state.draft.lat) && Number.isFinite(state.draft.lng)) {
    mapCtrl.setTempMarker(state.draft.lat, state.draft.lng, true);
    mapCtrl.focusCoords(state.draft.lat, state.draft.lng, 15);
  }

  mapCtrl.setPickMode(true, async ({ lat, lng }) => {
    state.draft.lat = lat;
    state.draft.lng = lng;
    state.draft.coordSource = '地圖手動微調';

    mapCtrl.setPickMode(false);
    els.pickModeBanner.classList.add('hidden');
    els.recordModal.classList.remove('hidden');

    updateDraftCoordUI();
    showToast('已更新地圖圖釘位置，正在取得地址資訊...');

    try {
      const rev = await reverseGeocode(lat, lng);
      state.draft.resolvedAddress = rev.fullLabel;
      if (!els.inputLocation.value.trim()) {
        els.inputLocation.value = rev.fullLabel;
      }
      updateDraftCoordUI();
    } catch {
      // 反查失敗時保留經緯度即可
    }
  });
}

function cancelMapPickMode() {
  mapCtrl.setPickMode(false);
  els.pickModeBanner.classList.add('hidden');
  els.recordModal.classList.remove('hidden');
}

// ---------- 儲存足跡 ----------
async function handleSaveForm(e) {
  e.preventDefault();

  const category = getSelectedCategory();
  const location = els.inputLocation.value.trim();
  const shopName = els.inputShopName.value.trim();
  const foodName = els.inputFoodName.value.trim();
  const date = els.inputDate.value || getTodayStr();
  const note = els.inputNote.value.trim();

  if (!location && !shopName) {
    showToast('請輸入「去了哪裡」或「店名」');
    els.inputLocation.focus();
    return;
  }

  // 若使用者忘記點搜尋而尚未有座標，送出前自動嘗試依文字定位一次
  if (!Number.isFinite(state.draft.lat) || !Number.isFinite(state.draft.lng)) {
    els.btnSaveRecord.disabled = true;
    els.btnSaveRecord.textContent = '自動定位並儲存中...';
    try {
      const results = await searchTaiwanPlaces({
        locationText: location,
        shopName,
        biasCoords: state.draft.exifBiasCoords,
      });
      if (results.length > 0) {
        state.draft.lat = results[0].lat;
        state.draft.lng = results[0].lng;
        state.draft.resolvedAddress = results[0].address || results[0].name;
        state.draft.coordSource = '自動文字定位';
      } else {
        showToast('找不到對應座標，請按「在地圖上點選位置」標記圖釘');
        return;
      }
    } finally {
      els.btnSaveRecord.disabled = false;
      els.btnSaveRecord.textContent = '儲存並標記圖釘';
    }
  }

  const editingId = els.editingId.value;
  const existing = editingId ? state.records.find((r) => r.id === editingId) : null;

  const record = {
    id: editingId || `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    location: location || shopName,
    shopName: category === 'food' ? shopName : '',
    foodName: category === 'food' ? foodName : '',
    date,
    note,
    photoDataUrl: state.draft.photoDataUrl,
    photos:
      existing && Array.isArray(existing.photos) && existing.photos.length > 0 && state.draft.photoDataUrl === existing.photoDataUrl
        ? existing.photos
        : state.draft.photoDataUrl
          ? [state.draft.photoDataUrl]
          : [],
    lat: state.draft.lat,
    lng: state.draft.lng,
    resolvedAddress: state.draft.resolvedAddress || location || shopName,
    coordSource: state.draft.coordSource || '手動定位',
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };

  await saveRecord(record);
  clearDeletedMark(record.id);
  state.records = await getAllRecords();
  closeRecordModal();
  refreshMapAndCounters();

  mapCtrl.focusCoords(record.lat, record.lng, 15);
  openDetailDrawer(record);
  showToast(editingId ? '已更新這筆旅行足跡' : '已成功標記新的旅行圖釘');

  // 若已登入 Google 帳號，背景自動同步至 Google Drive
  if (isSignedIn()) {
    runDriveSync({ silent: true });
  }
}

// ---------- Google 帳號登入與 Drive 雙向同步 ----------
function setDriveFeedback(type, message) {
  if (!message) {
    els.driveFeedback.className = 'status-banner hidden';
    els.driveFeedback.textContent = '';
    return;
  }
  els.driveFeedback.className = `status-banner ${type}`;
  els.driveFeedback.textContent = message;
}

function formatSyncTime(isoStr) {
  if (!isoStr) return '尚未同步';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '尚未同步';
  return `上次同步：${d.toLocaleString('zh-TW', { hour12: false })}`;
}

function refreshDriveUI(isSyncing = false) {
  const signedIn = isSignedIn();
  const user = getCurrentUser();

  els.driveOnlineDot.classList.toggle('hidden', !signedIn);
  if (isSyncing) {
    els.driveBtnLabel.textContent = '同步中...';
  } else {
    els.driveBtnLabel.textContent = signedIn ? '已連線' : '雲端同步';
  }

  els.driveSignedOutBox.classList.toggle('hidden', signedIn);
  els.driveSignedInBox.classList.toggle('hidden', !signedIn);

  if (signedIn && user) {
    els.driveUserName.textContent = user.name || 'Google 使用者';
    els.driveUserEmail.textContent = user.email || '';
    if (user.picture) {
      els.driveUserAvatar.src = user.picture;
      els.driveUserAvatar.classList.remove('hidden');
    } else {
      els.driveUserAvatar.classList.add('hidden');
    }
  }

  els.driveLastSyncText.textContent = formatSyncTime(getLastSyncTime());
  els.btnDriveSyncNow.disabled = isSyncing;
  els.btnDriveSyncNow.textContent = isSyncing ? '同步中...' : '立即雙向同步';
}

async function runDriveSync({ silent = false } = {}) {
  if (!isSignedIn()) return;

  refreshDriveUI(true);
  if (!silent) {
    setDriveFeedback('info', '正在與你的 Google Drive 雙向比對並同步足跡...');
  }

  try {
    const localRecords = await getAllRecords();
    const localDeletedIds = getDeletedIds();

    const result = await syncWithGoogleDrive({
      localRecords,
      localDeletedIds,
    });

    await replaceAllRecords(result.records);
    saveDeletedIds(result.deletedIds);

    state.records = await getAllRecords();
    refreshMapAndCounters();
    refreshDriveUI(false);

    const msg = result.createdCloudFile
      ? `已建立雲端資料夾並上傳 ${result.records.length} 筆足跡！`
      : `Google Drive 同步完成，共 ${result.records.length} 筆足跡。`;

    setDriveFeedback('success', msg);
    if (!silent) {
      showToast(msg);
    }
  } catch (err) {
    console.error('Google Drive 同步失敗：', err);
    refreshDriveUI(false);
    setDriveFeedback('warn', err.message || '雲端同步失敗，請稍後再試');
    if (!silent) {
      showToast(err.message || '雲端同步失敗');
    }
  }
}

// ---------- 事件綁定 ----------
function bindEvents() {
  // 分類篩選
  els.filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.filterBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter;
      refreshMapAndCounters();
    });
  });

  // 工具列
  els.btnResetTaiwan.addEventListener('click', () => mapCtrl.resetToTaiwan());
  els.btnToggleLayer.addEventListener('click', () => {
    const label = mapCtrl.cycleTileLayer();
    els.layerLabel.textContent = label;
    showToast(`地圖已切換為：${label}`);
  });
  els.btnBackupModal.addEventListener('click', () => els.backupModal.classList.remove('hidden'));
  els.btnGoogleDrive.addEventListener('click', () => {
    els.inputGoogleClientId.value = getSavedClientId();
    if (els.currentOriginCode) {
      els.currentOriginCode.textContent = window.location.origin;
    }
    setDriveFeedback('', '');
    refreshDriveUI(false);
    els.driveModal.classList.remove('hidden');
  });

  // Google Drive 彈窗操作
  els.btnSaveClientId.addEventListener('click', () => {
    const val = saveClientId(els.inputGoogleClientId.value);
    if (val) {
      setDriveFeedback('success', '已儲存 Client ID！現在可以點擊「使用 Google 帳號登入並同步」。');
    } else {
      setDriveFeedback('warn', '已清除 Client ID。');
    }
  });

  els.btnGoogleSignIn.addEventListener('click', async () => {
    // 登入前自動幫使用者把輸入框內的 Client ID 存起來
    if (els.inputGoogleClientId.value.trim()) {
      saveClientId(els.inputGoogleClientId.value);
    }
    els.btnGoogleSignIn.disabled = true;
    els.btnGoogleSignIn.textContent = '開啟 Google 登入中...';
    setDriveFeedback('info', '請在彈出的 Google 視窗中選擇帳號並授權存取...');

    try {
      await signInWithGoogle({ prompt: 'consent' });
      refreshDriveUI(false);
      await runDriveSync({ silent: false });
    } catch (err) {
      console.error(err);
      setDriveFeedback('warn', err.message || 'Google 登入未完成');
    } finally {
      els.btnGoogleSignIn.disabled = false;
      els.btnGoogleSignIn.textContent = '使用 Google 帳號登入並同步';
    }
  });

  els.btnDriveSyncNow.addEventListener('click', () => runDriveSync({ silent: false }));

  els.btnGoogleSignOut.addEventListener('click', () => {
    signOutGoogle();
    refreshDriveUI(false);
    setDriveFeedback('info', '已登出 Google 帳號（本機資料仍安全保留）。');
    showToast('已登出 Google 帳號');
  });

  // 通用關閉小彈窗
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-close-modal');
      document.getElementById(targetId)?.classList.add('hidden');
    });
  });

  // 新增足跡
  els.btnOpenAddModal.addEventListener('click', () => openRecordModal(null));
  els.btnCloseModal.addEventListener('click', closeRecordModal);
  els.btnCancelModal.addEventListener('click', closeRecordModal);
  els.recordForm.addEventListener('submit', handleSaveForm);

  // 分類切換顯示美食欄位
  els.categoryRadios.forEach((r) => {
    r.addEventListener('change', syncFoodFieldsVisibility);
  });

  // 照片上傳與拖放
  els.photoDropZone.addEventListener('click', (e) => {
    if (e.target === els.btnChangePhoto) return;
    els.photoInput.click();
  });
  els.btnChangePhoto.addEventListener('click', () => els.photoInput.click());
  els.photoInput.addEventListener('change', () => {
    const file = els.photoInput.files?.[0];
    if (file) handlePhotoFile(file);
    els.photoInput.value = '';
  });

  els.photoDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.photoDropZone.classList.add('dragover');
  });
  els.photoDropZone.addEventListener('dragleave', () => {
    els.photoDropZone.classList.remove('dragover');
  });
  els.photoDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.photoDropZone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handlePhotoFile(file);
  });

  // 精準定位與地圖點選
  els.btnPreciseSearch.addEventListener('click', handlePreciseSearch);
  els.btnPickOnMap.addEventListener('click', enterMapPickMode);
  els.btnCancelPick.addEventListener('click', cancelMapPickMode);

  // 詳情抽屜操作
  els.btnPrevPhoto.addEventListener('click', () => {
    if (state.galleryPhotos.length <= 1) return;
    state.galleryIndex = (state.galleryIndex - 1 + state.galleryPhotos.length) % state.galleryPhotos.length;
    renderDetailGallery();
  });
  els.btnNextPhoto.addEventListener('click', () => {
    if (state.galleryPhotos.length <= 1) return;
    state.galleryIndex = (state.galleryIndex + 1) % state.galleryPhotos.length;
    renderDetailGallery();
  });
  els.btnCloseDrawer.addEventListener('click', closeDetailDrawer);
  els.btnEditRecord.addEventListener('click', () => {
    const rec = state.records.find((r) => r.id === state.selectedRecordId);
    if (rec) openRecordModal(rec);
  });
  els.btnDeleteRecord.addEventListener('click', async () => {
    const rec = state.records.find((r) => r.id === state.selectedRecordId);
    if (!rec) return;
    const confirmed = window.confirm(`確定要刪除「${rec.shopName || rec.location}」這筆足跡嗎？`);
    if (!confirmed) return;
    await deleteRecord(rec.id);
    markRecordDeleted(rec.id);
    state.records = await getAllRecords();
    closeDetailDrawer();
    refreshMapAndCounters();
    showToast('已刪除足跡');

    if (isSignedIn()) {
      runDriveSync({ silent: true });
    }
  });

  // 本機備份與範例資料
  els.btnExportJson.addEventListener('click', () => {
    if (state.records.length === 0) {
      showToast('目前沒有可匯出的足跡資料');
      return;
    }
    downloadBackupJson(state.records);
    showToast(`已匯出 ${state.records.length} 筆足跡備份`);
  });

  els.inputImportJson.addEventListener('change', async () => {
    const file = els.inputImportJson.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.records;
      if (!Array.isArray(list)) {
        throw new Error('備份檔格式不正確');
      }
      const count = await mergeRecords(list);
      state.records = await getAllRecords();
      refreshMapAndCounters();
      els.backupModal.classList.add('hidden');
      showToast(`已成功匯入 ${count} 筆足跡`);
    } catch (err) {
      showToast(`匯入失敗：${err.message}`);
    } finally {
      els.inputImportJson.value = '';
    }
  });

  els.btnLoadSamples.addEventListener('click', async () => {
    await mergeRecords(getSampleRecords());
    state.records = await getAllRecords();
    refreshMapAndCounters();
    mapCtrl.resetToTaiwan();
    els.backupModal.classList.add('hidden');
    showToast('已載入 2 筆台灣範例足跡');
  });
}

// ---------- 初始化 ----------
async function init() {
  bindEvents();

  let records = await getAllRecords();
  // 首次開啟自動放入 2 筆台灣範例足跡，讓使用者立即體驗點擊圖釘與詳情卡片
  const initializedKey = 'island_footprints_initialized_v1';
  if (records.length === 0 && !localStorage.getItem(initializedKey)) {
    await mergeRecords(getSampleRecords());
    localStorage.setItem(initializedKey, '1');
    records = await getAllRecords();
  }

  state.records = records;
  refreshMapAndCounters();
}

init().catch((err) => {
  console.error('應用初始化失敗：', err);
  showToast('初始化本機資料庫時發生錯誤');
});
