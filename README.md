# 島嶼足跡 — 台灣旅行地圖日誌

以全螢幕互動地圖為主題的免費 PWA 旅行記錄 App，支援手機與電腦使用。

## 功能特色

- **全螢幕台灣互動地圖**：內建免費台灣電子地圖（NLSC）、OpenStreetMap 全球街道與衛星影像切換。
- **照片 EXIF 自動偵測**：上傳手機原圖自動讀取 GPS 座標與拍攝日期，反查台灣大致區域。
- **補充資料精準定位**：結合輸入的店名與地點優先搜尋周邊，並支援在地圖上直接點選或拖曳圖釘微調。
- **風景／美食分類圖釘**：點擊圖釘滑出詳情抽屜，檢視照片、店家、食物與旅行筆記。
- **本機儲存＋Google Drive 雲端同步**：離線自動存於瀏覽器 IndexedDB，登入 Google 帳號後可雙向同步至自己的 Google Drive（`IslandFootprints` 資料夾）。

## 本機開發啟動

```powershell
node server.js
```

啟動後於瀏覽器開啟 `http://127.0.0.1:3000`。

## 部署至 GitHub Pages

1. 將本專案推送至 GitHub 儲存庫。
2. 到儲存庫的 **Settings → Pages**，將 Source 設為 `Deploy from a branch`，Branch 選 `main` / `/ (root)` 並儲存。
3. 到 Google Cloud Console 的 OAuth 用戶端設定中，將 `https://<你的GitHub帳號>.github.io` 加入「已授權的 JavaScript 來源」，即可在手機瀏覽器登入 Google Drive 同步。
