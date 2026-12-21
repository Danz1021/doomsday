# 跨年團康網站進度｜2026-12-21

**已完成首頁大廳與「參與人員」管理模組初版**（純靜態 HTML / CSS / ES Modules＋內建 Three.js r167，無須後端與建置工具，可直接部署至 GitHub Pages）。目前僅在本機驗證完成，尚未 commit／push 至 GitHub。

## 已確認與已完成

- **活動與名單**：活動日期 2026/12/31，正式名單共 12 人（排除 `07`，保留原字串編號 `01`–`06`、`08`–`13`）。詳見 [人像索引](HANDOFF.md#人像索引)。
- **運行模式**：**A 模式（單一裝置鏡像投影）**，由主持人操作手機或平板鏡像至大螢幕（亦支援桌機），採純靜態網站發布至 GitHub Pages，資料存於本機 `IndexedDB` / `LocalStorage`。
- **首頁視覺定案（Apple 官網 Holiday × iOS Liquid Glass）**：
  - 預設**深色模式（聖誕墨綠 × 絲絨酒紅 × 香檳金氛圍光＋柔焦聖誕燈光散景＋四芒金星與飄雪）**，保留一鍵切換淺色。
  - 非均等旗艦 Bento 佈局（桌機／平板 7:5 → 4:4:4 → 12，手機直向單欄）、**Keynote 黑體**、無邊界漸進式毛玻璃文字遮罩、單一共享 `WebGLRenderer` 驅動 Three.js 實機 3D 立體模型（含 360° 拖曳檢視）。
  - 頁首採極簡靠右控制列（聖誕音樂膠囊＋彈窗、進度條、深淺切換、全螢幕）；底部採懸浮 iOS Liquid Glass 導覽列。
- **開源聖誕背景音樂系統（已完成）**：
  - 內建 3 首 **CC BY 4.0** 授權聖誕配樂（Kevin MacLeod / Incompetech）：`deck-the-halls.mp3`、`jingle-bells.mp3`、`sugar-plum-fairy.mp3`，授權聲明置於 `assets/audio/CREDITS.md`。
  - 支援點擊即播、平順淡入淡出、自動連播、切歌、音量保存與未來旁白自動壓低 BGM。
- **參與人員管理模組（已完成）**：
  - 本機開啟時自動讀取 `players.json` 與 12 張調整好臉部比例的白底去背頭像（`assets/avatars/01.png`–`13.png`，跳過 `07`）。
  - 依 `Game1.pptx` 介紹替 12 位成員打造各自專屬的卡片主題色光、幾何微浮水印、頭像徽章、角色稱號與介紹文案（個人文字僅存於本機 `.gitignore` 保護的 `players.json`）。
  - 支援新增／編輯成員、出席狀態切換、更換頭像、匯入名單與重置預設名單，資料離線存於本機 `IndexedDB`。

## 本機檔案結構（可公開程式碼）

- `index.html`：首頁大廳＋參與人員頁面＋遊戲與成員彈窗
- `css/styles.css`：Apple Holiday 淺深色主題、無縫漸進毛玻璃與全斷點 RWD
- `js/games-data.js`：六關公開概覽資料（不含題庫與隱藏答案）
- `js/storage.js`：`IndexedDB` / `LocalStorage` 持久化與人員包匯入匯出工具
- `js/three-stage.js`：單一 WebGL Context 之 Three.js r167 3D 渲染引擎與 7 組模型
- `js/players-ui.js`：參與人員卡片牆、編輯抽屜與個人六關戰績檢視
- `js/app.js`：頁面導覽、主題／全螢幕切換與主動畫迴圈
- `vendor/three.module.min.js`：本機打包之 Three.js r167 模組（離線與 GitHub Pages 可直接載入）

## 下一步待討論與實作

1. 確認參與人員頁面與首頁實機體驗是否滿意，通過後再執行 `git status` 檢查並 commit & push。
2. 確認「阿姍」與「鄭玄」對應正式名單的哪兩位 `id`，以及同畫面操作時的**防爆雷分步揭曉**互動細節。
3. 建立共用關卡引擎（開場旁白、參賽者確認、命運寄生鎖定、隨機／手動分組、倒數與音效、計分與自動保存）。
4. 逐關核對原始規則與各關積分換算表，先從 **GAME 01 胖子失蹤案** 開始實作。
