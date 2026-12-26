# VIDEO_STYLE.md — 影片製作、語意路由與 BGM 卡點規範

> 本文件整合並取代舊版三份 Prompt 指南，專責**影片分鏡、自動風格切換、BGM 音畫卡點與視覺自檢閉環**。
> 所有配色、字級、圓角、安全邊界與緩動曲線**一律引用同目錄的 [DESIGN.md](./DESIGN.md)**，此處不再重複定義不同 Hex 數值，以維持單一權威來源（Single Source of Truth）。

---

## 一、五維度 Prompt 撰寫架構（避開模糊形容詞）

撰寫分鏡與生成指令時，強制拆解為 5 個具體維度：

| 維度 | 錯誤寫法（模糊） | 正確寫法（引用 Design Token） |
| :--- | :--- | :--- |
| **1. 風格基準 (Reference)** | 「要有專業財經感」 | 「參考 *Bloomberg* / *The Plain Bagel* 極簡編輯風，高對比與克制留白」 |
| **2. 色彩與光影 (Palette)** | 「背景要暗一點」 | 「嚴格引用 `DESIGN.md`：背景 `--bg-primary` (`#0F1115`)、強調色 `--accent-main` (`#EAB308`，≤15%)」 |
| **3. 排版與構圖 (Layout)** | 「字要清楚」 | 「三分法構圖、安全邊界 `8%`、圖表呼吸留白 ≥ `20%`、單一畫面 ≤ 3 個視覺焦點」 |
| **4. 動態與節奏 (Pacing)** | 「剪得緊湊一點」 | 「依情緒曲線切換；入場使用 `easing_enter` (`0.4s`)、退場 `0.25s`，關鍵轉折對齊 `bgm_cue`」 |
| **5. 負面清單 (Negative)** | 「不要太花俏」 | 「套用 `DESIGN.md` 第 7 節負面清單：禁霓虹發光、3D 翻轉轉場、過度飽和漸層與卡通貼紙」 |

---

## 二、視覺風格模組（Style Presets）

| 風格標籤 | 視覺呈現方式 | 適用口播語意 | 對應的 Prompt 架構 |
| :--- | :--- | :--- | :--- |
| `STYLE_STORY` | 電影感 B-Roll、歷史情境重現、氛圍空鏡 | 時間年份、人物故事、情緒鋪陳、開場鉤子 | **C.L.M. 運鏡與光影架構** |
| `STYLE_DATA` | 極簡動態圖表、折線/長條圖、關鍵數字放大 | 百分比、金額、成長率、年份數據對比 | **金字塔數據視覺化（Data-Ink）** |
| `STYLE_CONCEPT` | 幾何圖形、流程圖、飛輪模型、重點卡片 | 原因拆解、商業邏輯、因果關係、步驟清單 | **Design Token 卡片／架構模式** |
| `STYLE_QUOTE` | 大留白單句金句卡、極簡強調線與來源標註 | 結論收尾、關鍵洞察、名人名言、情緒停頓 | **高對比 Typography 居中留白模式** |

---

## 三、語意路由與節奏規則（Semantic Router Prompt）

在將長篇講稿拆解成雙軌分鏡表或 `scenes.json` 時，直接嵌入以下規則：

```text
【視覺風格自動切換規則（Semantic Router）】
逐段分析講稿的語意重點，並強制指派唯一 `visual_style` 標籤：
1. 時間年份、人物故事、情緒鋪陳、開場鉤子 → `STYLE_STORY`
2. 百分比、金額、成長率、財務指標、數據對比 → `STYLE_DATA`
3. 原因拆解、商業邏輯、因果關係、步驟清單、架構總結 → `STYLE_CONCEPT`
4. 核心金句、結論收尾、強觀點定調 → `STYLE_QUOTE`

【切換節奏與連貫性約束】
- 防碎剪原則：同一種 `visual_style` 至少維持 2 個小節（約 6–12 秒），除非出現強烈語意轉折或 BGM 能量切換，否則禁止每 3 秒跨風格亂跳。
- 情緒曲線對比：開場前 15 秒節奏偏緊（每段 3–5 秒 + Hook 音效）；核心數據解釋拉長停留（5–8 秒）讓觀眾吸收資訊。
- 統一轉場：跨風格切換一律使用 `hard_cut` 或 `cross_dissolve_0.3s`，禁止花俏特效。
- 底層鎖定：所有風格共用 DESIGN.md 的色票、字體（含 tabular-nums）、圓角與 easing_enter 緩動曲線。
```

---

## 四、BGM 與音畫卡點規範（搭配 `edge-tts-voiceover` & Remotion）

為了讓影片不只是「配音＋幻燈片」，所有專案必須先設定 `audio_master` 並將每個段落對齊真實時間軸：

### 1. 全片 BGM 主設定（`audio_master`）
- **`bgm_mood`**：如 `tense_minimal_electronic`（開場懸疑）、`calm_analytical_piano`（分析鋪底）、`inspirational_pulse`（結論推進）。
- **`bpm`**：建議區間：
  - 知識／財經解析：**`85–105 BPM`**（沉穩、不搶口播）
  - 快節奏科技／產品展示：**`110–128 BPM`**（俐落、利於卡點）
- **`ducking_db`**：有人聲口播時，BGM 自動壓低至 **`-14dB ~ -18dB`**；無口播的片頭／過場／收尾可回升至 **`-6dB ~ -8dB`**。
- **`beat_sync`**：關鍵轉場、數字彈出（`KPI_Hero`）與 Hook 切換，優先吸附至最近的小節第 1 拍或強拍（容許誤差 ±`0.15s`）。

### 2. BGM 段落能量標籤（`bgm_cue`）
- `intro_build`：開場鋪陳、低音量引入或環境音建立懸念
- `steady_bed`：穩定節拍鋪底（適合 `STYLE_DATA` / `STYLE_CONCEPT`）
- `drop_accent`：音樂重點落拍／情緒轉折（搭配數據揭曉或強觀點切換）
- `strip_back`：抽掉鼓點只留環境音或鋼琴（製造反差與專注感）
- `outro_fade`：收尾淡出（配 `STYLE_QUOTE` 或 CTA，留白 `1.5–2s`）

### 3. 與配音時間軸對齊流程
1. 先用 **`edge-tts-voiceover`** 產出旁白 MP3 與精準 `.srt` 字幕。
2. 以 `.srt` 的真實起訖時間回填 JSON 的 **`start_sec` / `end_sec`**（而非僅靠預估 `duration_sec`）。
3. **Remotion** 以 `fps`（預設 `30fps`）換算為 `startFrame = Math.round(start_sec * fps)` 與 `durationInFrames`，同步掛載 BGM 音軌、`ducking` 音量關鍵影格與 `[SFX]` 音效。

---

## 五、四大分鏡撰寫模板

### 1. A-Roll / B-Roll 雙軌腳本模板（規劃期）
```markdown
【角色與任務】
你是一位資深商業紀錄片導演與剪輯師。請將講稿拆解為「雙軌分鏡表」，並引用 DESIGN.md 規範。

【輸出欄位】
1. 段落編號 & 時間區間（`start_sec–end_sec`，建議 3–8 秒）
2. Audio（口播原文 + **重音標示** + `bgm_cue` + `[SFX: 觸發音效]`）
3. `visual_style`（`STYLE_STORY` / `STYLE_DATA` / `STYLE_CONCEPT` / `STYLE_QUOTE`）
4. 畫面指令與 Visual Hook（每 15 秒至少設計 1 個視覺轉折點）
```

### 2. C.L.M. 運鏡與光影架構（適用 `STYLE_STORY`）
```markdown
【主體與場景】[具體人物、物件與環境]
【C - Camera】焦段/景深（35mm / 85mm）、機位角度、運鏡軌跡（Slow push-in / Truck right / 固定機位）
【L - Lighting & Atmosphere】打光方式（Chiaroscuro / Rim light）、色調對齊 #0F1115 暗調與微弱 #EAB308 琥珀光點綴
【M - Motion】主體微動、環境微動（雨滴/螢幕閃爍），保持 24fps 穩定電影感，禁肢體扭曲與劇烈晃動
```

### 3. 金字塔數據視覺化架構 Data-Ink（適用 `STYLE_DATA`）
```markdown
1. 核心結論標題（The One Thing）：寫出「事實結論」（例：「毛利率連三季攀升至 42%」），禁寫「2024–2026 毛利率圖表」。
2. Signal vs. Noise：主角數據僅使用 #EAB308；對照數據降噪使用 #4B5563。
3. 極致簡化：移除外框線與多餘垂直格線；取消獨立圖例，數字直接標於終點/柱頂並開啟 tabular-nums。
4. 呼吸留白：圖表周圍保留 ≥ 20% 空間，背景維持 #0F1115。
```

### 4. 修改時的「精準減法指令」模板
> 避免說「感覺不對，改高級一點」。改用具體座標指令：
> *「保留目前的 `#0F1115` 與 `#EAB308` 配色，將主副標間距拉開 `1.5` 倍、背景網格透明度降到 `8%`，移除所有多餘邊框線，確認單一畫面視覺焦點 ≤ 3 個。」*

---

## 六、標準化 JSON 分鏡格式（直接串接 Remotion / Python）

```json
{
  "project": "dotcom_bubble_analysis",
  "fps": 30,
  "resolution": [1920, 1080],
  "design_tokens_ref": "./DESIGN.md",
  "audio_master": {
    "voiceover_file": "audio/voiceover.mp3",
    "srt_file": "audio/voiceover.srt",
    "bgm_file": "audio/bgm_tense_minimal.mp3",
    "bgm_mood": "tense_minimal_electronic",
    "bpm": 96,
    "ducking_db": -16,
    "beat_sync": true
  },
  "thumbnail_spec": {
    "aspect_ratio": "16:9",
    "headline": "泡沫蒸發 78%",
    "accent_word": "78%",
    "visual_subject": "下跌折線與交易廳剪影對比（依 DESIGN.md 第 5 節）"
  },
  "scenes": [
    {
      "scene_id": 1,
      "start_sec": 0.0,
      "end_sec": 6.2,
      "audio_text": "1999年網際網路泡沫最狂熱的時候，幾乎所有人都相信傳統財報已經過時了。",
      "bgm_cue": "intro_build",
      "sfx": ["low_sub_riser@0.0s", "paper_flip@3.8s"],
      "visual_style": "STYLE_STORY",
      "transition_in": "fade_in",
      "visual_prompt": "1990s stock trading floor, frantic atmosphere, 35mm lens, slow push-in, rim lighting, dark charcoal (#0F1115) and muted amber (#EAB308) accents."
    },
    {
      "scene_id": 2,
      "start_sec": 6.2,
      "end_sec": 13.0,
      "audio_text": "但短短兩年內，那斯達克指數暴跌了將近百分之七十八，無數科技巨頭蒸發。",
      "bgm_cue": "drop_accent",
      "sfx": ["soft_impact@6.2s"],
      "visual_style": "STYLE_DATA",
      "transition_in": "hard_cut",
      "visual_prompt": "Minimalist line chart on #0F1115 background, 20% whitespace. Conclusion title: '那斯達克兩年內暴跌 78%'. Signal drop line in #EAB308, noise lines in #4B5563, direct endpoint label with tabular-nums, no outer box."
    },
    {
      "scene_id": 3,
      "start_sec": 13.0,
      "end_sec": 21.0,
      "audio_text": "這背後其實只有三個核心原因：過度槓桿、缺乏現金流，以及盲目的市場共識。",
      "bgm_cue": "steady_bed",
      "sfx": ["ui_tick@14.2s", "ui_tick@15.6s", "ui_tick@17.0s"],
      "visual_style": "STYLE_CONCEPT",
      "transition_in": "cross_dissolve_0.3s",
      "visual_prompt": "Three dark cards (#181B21, 12px radius, 1px rgba(255,255,255,0.08) border) entering sequentially with stagger 0.08s and cubic-bezier(0.22, 1, 0.36, 1). Bold headers for 過度槓桿, 缺乏現金流, 市場共識."
    },
    {
      "scene_id": 4,
      "start_sec": 21.0,
      "end_sec": 26.5,
      "audio_text": "潮水退去之前，你永遠不知道誰在裸泳。",
      "bgm_cue": "outro_fade",
      "sfx": [],
      "visual_style": "STYLE_QUOTE",
      "transition_in": "cross_dissolve_0.3s",
      "visual_prompt": "Centered minimalist quote on #0F1115 background, generous whitespace, thin #EAB308 horizontal accent rule above text."
    }
  ]
}
```

---

## 七、輸出前視覺自檢閉環（必做）

在正式渲染成片或定稿封面圖／網站前，必須執行一次快速驗收：

- [ ] **色碼一致性**：是否只使用 `DESIGN.md` 的 `#0F1115` / `#181B21` / `#EAB308`（覆蓋率 ≤ 15%）？
- [ ] **關鍵影格預覽**：是否已渲染每個 `visual_style` 至少 1 張靜態影格檢查文字遮擋、對比度與安全邊界（`8%`）？
- [ ] **字體與數字**：繁中黑體＋英數配對是否正確？動態數字是否開啟 `tabular-nums`？
- [ ] **焦點與留白**：單一畫面視覺焦點是否 ≤ 3 個？圖表周圍留白是否 ≥ `20%`？
- [ ] **音畫卡點**：BGM `ducking_db` 是否不壓過口播？關鍵數字／轉折切換是否對齊 `.srt` 時間與節拍？
- [ ] **封面小圖測試**：封面圖縮至 `320px` 寬度時，主標（4–8 字）是否 1 秒內清晰可讀？
- [ ] **負面清單**：確認無霓虹發光字、無 3D 翻轉轉場、無廉價漸層與多餘邊框線。
