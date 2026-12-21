# 跨年團康網站進度｜2026-12-21

**已完成階段 1（首頁大廳＋參與人員＋聖誕音樂＋效能優化）與階段 2（共用關卡流程引擎＋台灣自然人聲旁白試聽與派對音效）**。純靜態 HTML / CSS / ES Modules＋內建 Three.js r167，可直接部署至 GitHub Pages。

## 已完成項目

- **首頁視覺與效能優化（Apple 官網 Holiday × iOS Liquid Glass）**：
  - 預設**深色模式**（聖誕墨綠 × 絲絨酒紅 × 香檳金氛圍光＋柔焦聖誕燈光散景＋四芒金星與飄雪），保留一鍵切換淺色。
  - 非均等旗艦 Bento 佈局（移除卡片 `+` 鈕、頁首極簡靠右控制列）、**Keynote 黑體**、無邊界漸進式毛玻璃文字遮罩、單一共享固定緩衝區 `WebGLRenderer`（零每幀 Framebuffer 重配、單通道光學玻璃、可視範圍 `IntersectionObserver`、閒置自動降頻 30fps、彈窗與背景分頁自動暫停、頁首一鍵 ⚡ 省電模式）。
- **開源聖誕背景音樂與派對音效／人聲旁白**：
  - 內建 3 首 **CC BY 4.0** 聖誕配樂（Kevin MacLeod / Incompetech：`deck-the-halls.mp3`、`jingle-bells.mp3`、`sugar-plum-fairy.mp3`，授權聲明見 `assets/audio/CREDITS.md`）。
  - 內建 Web Audio API 派對音效（抽籤滾動、鎖定綁定、答對／答錯、10 秒倒數、`GO!`、`Time's up!`、勝利音效）與旁白播放器（播報時自動壓低 BGM，支援暫停／重播／跳過）。
  - 已透過開源 `msedge-tts` 產出 3 款自然人聲試聽 MP3（`sample-hsiaochen.mp3` 曉臻台灣女聲、`sample-hsiaoyu.mp3` 曉雨台灣活潑女聲、`sample-yunjhe.mp3` 雲希沉穩男聲）與 3 段共用倒數語音（`cue-ready-go.mp3`、`cue-30s.mp3`、`cue-timeup.mp3`），待使用者挑選最終聲線。
- **參與人員系統**：
  - 本機開啟自動載入 `players.json` 與 12 張臉部比例對齊之白底去背頭像（`assets/avatars/01.png`–`13.png`，跳過 `07`）。
  - 12 套獨立角色卡主題色光、幾何微浮水印與頭像徽章（個人稱號與介紹文案存於 `.gitignore` 保護之本機 `players.json`，公開程式碼零個資）。
  - 支援新增／編輯成員、出席狀態切換、更換頭像、匯入名單與重置預設名單，離線存於 `IndexedDB`。
- **共用關卡流程引擎（`js/game-engine.js`）**：
  - 完整 5 階段流程：`1. 開場規則與語音旁白` → `2. 參賽確認與命運寄生綁定（預設快選 #01／#04，開局鎖定、允許共用宿主與跨關重選）` → `3. 隨機抽籤／點擊互換手動分組與隊名編輯` → `4. Keynote 圓環倒數計時（含 3-2-1 GO!、30 秒語音、10 秒倒數、Time's up!）與即時計分台` → `5. 單關排名、需求書積分換算表、寄生者自動同步與 IndexedDB 覆寫入帳`。

## 公開檔案結構

- `index.html`：首頁大廳、參與人員頁、共用關卡舞台與互動彈窗
- `css/styles.css`：深淺雙主題、聖誕氛圍光、無縫漸進毛玻璃、角色卡主題與關卡舞台樣式
- `js/app.js`：主控台、視圖導覽、效能排程與雪景散景
- `js/three-stage.js`：固定緩衝區單一 WebGL Context 3D 渲染引擎與 7 組模型
- `js/players-ui.js`：參與人員角色卡牆與編輯抽屜（12 套通用主題）
- `js/audio.js`：聖誕背景音樂與 iOS 控制面板
- `js/sfx-voice.js`：Web Audio API 派對音效與人聲旁白管理器
- `js/game-engine.js`：五階段共用關卡引擎（規則／寄生／分組／計時／結算）
- `js/games-data.js`：六關公開設定與個人積分換算表（無題庫與隱藏答案）
- `js/storage.js`：`IndexedDB` / `LocalStorage` 持久化工具
- `assets/audio/`：CC BY 4.0 聖誕配樂與 `voice/` 旁白試聽與倒數語音
- `vendor/three.module.min.js`：本機 Three.js r167 模組

## 下一步待辦

1. 確認使用者從 3 款自然人聲（曉臻／曉雨／雲希）中選定的最終聲線，統一補齊共用倒數與各關開場規則旁白 MP3。
2. 實作 **階段 3：GAME 01｜胖子失蹤案** 專屬互動舞台（三階段防爆雷揭曉：22 款胖子鑑定 → 自戀無罪獎 → 3 位隱藏人物，並確保題庫／圖片依隱私原則處理）。
3. 依序實作 **GAME 02–06** 專屬玩法，最後完成 **總排行榜、平手加賽與頒獎典禮**。
