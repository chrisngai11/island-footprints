/**
 * IndexedDB 本機儲存模組（方案 A）
 * 相較於 localStorage（上限 5MB），IndexedDB 可輕鬆儲存大量壓縮後的旅行照片與紀錄。
 */

const DB_NAME = 'TaiwanTravelLogDB';
const DB_VERSION = 1;
const STORE_NAME = 'records';
const DELETED_IDS_KEY = 'island_footprints_deleted_ids_v1';

/**
 * 讀取本機已刪除足跡的時間戳紀錄（供跨裝置雲端同步比對用）
 */
export function getDeletedIds() {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDeletedIds(map) {
  localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(map || {}));
}

export function markRecordDeleted(id) {
  if (!id) return;
  const map = getDeletedIds();
  map[id] = Date.now();
  saveDeletedIds(map);
}

export function clearDeletedMark(id) {
  if (!id) return;
  const map = getDeletedIds();
  if (id in map) {
    delete map[id];
    saveDeletedIds(map);
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('無法開啟本機資料庫'));
  });
}

/**
 * 讀取所有旅行足跡（依建立時間由新到舊排序）
 */
export async function getAllRecords() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = Array.isArray(req.result) ? req.result : [];
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * 新增或更新一筆足跡
 */
export async function saveRecord(record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * 刪除指定 ID 的足跡
 */
export async function deleteRecord(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * 批次匯入足跡（以 ID 合併，不會覆蓋其他既有紀錄）
 */
export async function mergeRecords(records) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const item of records) {
      if (item && item.id && Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
        store.put(item);
      }
    }
    tx.oncomplete = () => resolve(records.length);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * 以同步合併後的最新紀錄清單覆寫本機資料庫
 */
export async function replaceAllRecords(records) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    for (const item of records || []) {
      if (item && item.id && Number.isFinite(item.lat) && Number.isFinite(item.lng)) {
        store.put(item);
      }
    }
    tx.oncomplete = () => resolve((records || []).length);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * 將所有紀錄匯出成可下載的 JSON 備份檔
 */
export function downloadBackupJson(records) {
  const payload = {
    app: 'TaiwanTravelLog',
    version: 1,
    exportedAt: new Date().toISOString(),
    records,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `island-footprints-backup-${today}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
