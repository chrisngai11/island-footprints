/**
 * Google 帳號登入與 Google Drive 雙向雲端同步模組
 * 使用 Google Identity Services (OAuth 2.0 Token Model) + Google Drive API v3
 * 權限僅限 drive.file（最小權限：只能讀寫本 App 自己建立的資料夾與檔案）。
 */

const STORAGE_KEY_CLIENT_ID = 'island_footprints_google_client_id';
const STORAGE_KEY_LAST_SYNC = 'island_footprints_last_sync_at';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';

export const GOOGLE_DRIVE_CONFIG = {
  // 已預設綁定你的免費 Google OAuth Client ID（公開識別碼，不含私密金鑰）
  defaultClientId: '414389220588-uhuuo292um58tfhvhfpfkpcg7agsqlrr.apps.googleusercontent.com',
  scope: [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/userinfo.profile',
    'https://www.googleapis.com/auth/userinfo.email',
  ].join(' '),
  folderName: 'IslandFootprints',
  dataFileName: 'island-footprints-data.json',
};

const session = {
  accessToken: null,
  expiresAt: 0,
  user: null,
  tokenClient: null,
  initializedClientId: '',
};

/**
 * 取得目前生效的 Client ID（優先讀取使用者在網頁儲存的值）
 */
export function getSavedClientId() {
  const saved = localStorage.getItem(STORAGE_KEY_CLIENT_ID);
  return (saved || GOOGLE_DRIVE_CONFIG.defaultClientId || '').trim();
}

/**
 * 儲存使用者輸入的 Google OAuth Client ID
 */
export function saveClientId(clientId) {
  const clean = String(clientId || '').trim();
  if (clean) {
    localStorage.setItem(STORAGE_KEY_CLIENT_ID, clean);
  } else {
    localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
  }
  // 變更 Client ID 後重置 tokenClient
  if (session.initializedClientId !== clean) {
    session.tokenClient = null;
    session.initializedClientId = '';
  }
  return clean;
}

export function getLastSyncTime() {
  return localStorage.getItem(STORAGE_KEY_LAST_SYNC) || '';
}

function setLastSyncTime(isoStr) {
  localStorage.setItem(STORAGE_KEY_LAST_SYNC, isoStr);
}

/**
 * 檢查目前是否持有有效的登入憑證
 */
export function isSignedIn() {
  return Boolean(session.accessToken && Date.now() < session.expiresAt - 15_000);
}

export function getCurrentUser() {
  return session.user;
}

/**
 * 等待 Google Identity Services SDK 載入完成
 */
function ensureGisLoaded() {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (window.google?.accounts?.oauth2) {
        clearInterval(timer);
        resolve();
      } else if (attempts > 40) {
        clearInterval(timer);
        reject(new Error('無法載入 Google 登入元件，請確認網路可連線至 Google 服務'));
      }
    }, 150);
  });
}

/**
 * 透過 Google OAuth 2.0 登入並取得存取憑證
 * @param {{ prompt?: string }} options
 */
export async function signInWithGoogle({ prompt = 'consent' } = {}) {
  const clientId = getSavedClientId();
  if (!clientId) {
    throw new Error('請先填入你的 Google OAuth Client ID 並按儲存');
  }

  await ensureGisLoaded();

  const tokenResp = await new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_CONFIG.scope,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(`Google 授權失敗：${resp.error_description || resp.error}`));
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || '已取消 Google 登入視窗'));
      },
    });

    session.tokenClient = tokenClient;
    session.initializedClientId = clientId;
    tokenClient.requestAccessToken({ prompt });
  });

  session.accessToken = tokenResp.access_token;
  const expiresInSec = Number(tokenResp.expires_in) || 3500;
  session.expiresAt = Date.now() + expiresInSec * 1000;

  // 取得登入者基本資訊（頭像、姓名、Email）
  try {
    const res = await fetch(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    if (res.ok) {
      session.user = await res.json();
    }
  } catch {
    session.user = { name: 'Google 使用者', email: '' };
  }

  return session.user;
}

/**
 * 登出並撤銷本次工作階段的 Access Token
 */
export function signOutGoogle() {
  const token = session.accessToken;
  session.accessToken = null;
  session.expiresAt = 0;
  session.user = null;

  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch {
      // 忽略撤銷時的網路錯誤
    }
  }
}

/**
 * 帶授權標頭的 Drive API 請求封裝
 */
async function driveFetch(url, options = {}) {
  if (!isSignedIn()) {
    throw new Error('Google 登入憑證已過期或尚未登入，請重新登入');
  }
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${session.accessToken}`);

  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    session.accessToken = null;
    session.expiresAt = 0;
    throw new Error('Google 登入憑證已失效，請重新登入');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive 請求失敗（HTTP ${res.status}）${errText ? `：${errText.slice(0, 120)}` : ''}`);
  }
  return res;
}

/**
 * 尋找或建立專屬資料夾 IslandFootprints
 */
async function findOrCreateAppFolder() {
  const q = encodeURIComponent(
    `name='${GOOGLE_DRIVE_CONFIG.folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const res = await driveFetch(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&spaces=drive`);
  const data = await res.json();
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  // 建立新資料夾
  const createRes = await driveFetch(`${DRIVE_API_BASE}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: GOOGLE_DRIVE_CONFIG.folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = await createRes.json();
  return created.id;
}

/**
 * 在專屬資料夾中尋找雲端資料檔 island-footprints-data.json
 */
async function findDataFile(folderId) {
  const q = encodeURIComponent(
    `name='${GOOGLE_DRIVE_CONFIG.dataFileName}' and '${folderId}' in parents and trashed=false`
  );
  const res = await driveFetch(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name,modifiedTime)&spaces=drive`);
  const data = await res.json();
  return data.files?.[0] || null;
}

/**
 * 下載並解析雲端 JSON 檔案內容
 */
async function downloadDataFile(fileId) {
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${fileId}?alt=media`);
  const text = await res.text();
  if (!text.trim()) {
    return { records: [], deletedIds: {} };
  }
  const parsed = JSON.parse(text);
  return {
    records: Array.isArray(parsed.records) ? parsed.records : [],
    deletedIds: parsed.deletedIds && typeof parsed.deletedIds === 'object' ? parsed.deletedIds : {},
  };
}

/**
 * 使用 multipart/related 新增或更新雲端 JSON 資料檔
 */
async function uploadDataFile({ folderId, existingFileId, payload }) {
  const boundary = 'island_footprints_sync_boundary_' + Date.now();
  const metadata = existingFileId
    ? { name: GOOGLE_DRIVE_CONFIG.dataFileName, mimeType: 'application/json' }
    : {
        name: GOOGLE_DRIVE_CONFIG.dataFileName,
        mimeType: 'application/json',
        parents: [folderId],
      };

  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(payload),
    `--${boundary}--`,
  ].join('\r\n');

  const url = existingFileId
    ? `${DRIVE_UPLOAD_BASE}/files/${existingFileId}?uploadType=multipart`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart`;

  const res = await driveFetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  return res.json();
}

/**
 * 雙向合併本機與雲端紀錄（依 updatedAt 與刪除時間戳決定最新版本）
 */
function mergeLocalAndCloud(localRecords, localDeletedIds, cloudRecords, cloudDeletedIds) {
  const mergedDeleted = { ...cloudDeletedIds };
  for (const [id, ts] of Object.entries(localDeletedIds || {})) {
    mergedDeleted[id] = Math.max(Number(mergedDeleted[id] || 0), Number(ts || 0));
  }

  const recordMap = new Map();
  const upsertLatest = (rec) => {
    if (!rec || !rec.id) return;
    const recTime = Number(rec.updatedAt || rec.createdAt || 0);
    const prev = recordMap.get(rec.id);
    if (!prev) {
      recordMap.set(rec.id, rec);
      return;
    }
    const prevTime = Number(prev.updatedAt || prev.createdAt || 0);
    if (recTime >= prevTime) {
      recordMap.set(rec.id, rec);
    }
  };

  for (const r of cloudRecords || []) upsertLatest(r);
  for (const r of localRecords || []) upsertLatest(r);

  // 移除已被較新刪除操作標記的足跡
  const finalRecords = [];
  for (const [id, rec] of recordMap.entries()) {
    const deletedAt = Number(mergedDeleted[id] || 0);
    const recTime = Number(rec.updatedAt || rec.createdAt || 0);
    if (deletedAt > recTime) {
      continue;
    }
    finalRecords.push(rec);
  }

  finalRecords.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return {
    records: finalRecords,
    deletedIds: mergedDeleted,
  };
}

/**
 * 執行完整的 Google Drive 雙向同步
 * @param {{ localRecords: Array, localDeletedIds: Record<string, number> }} input
 * @returns {Promise<{ records: Array, deletedIds: Record<string, number>, syncedAt: string, createdCloudFile: boolean }>}
 */
export async function syncWithGoogleDrive({ localRecords, localDeletedIds }) {
  const folderId = await findOrCreateAppFolder();
  const existingFile = await findDataFile(folderId);

  let cloudData = { records: [], deletedIds: {} };
  if (existingFile) {
    cloudData = await downloadDataFile(existingFile.id);
  }

  const merged = mergeLocalAndCloud(
    localRecords,
    localDeletedIds,
    cloudData.records,
    cloudData.deletedIds
  );

  const syncedAt = new Date().toISOString();
  const payload = {
    app: 'TaiwanTravelLog',
    version: 1,
    updatedAt: syncedAt,
    records: merged.records,
    deletedIds: merged.deletedIds,
  };

  await uploadDataFile({
    folderId,
    existingFileId: existingFile?.id || null,
    payload,
  });

  setLastSyncTime(syncedAt);

  return {
    records: merged.records,
    deletedIds: merged.deletedIds,
    syncedAt,
    createdCloudFile: !existingFile,
  };
}
