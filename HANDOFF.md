# 協作交接

先讀 [進度紀錄](PROGRESS.md)。GAME 01（[規格](docs/GAME01.md)）、GAME 02（[規格](docs/GAME02.md)）、GAME 03（[規格](docs/GAME03.md)）、[GAME 04 友情排序](README.md#game-04-友情排序)、[GAME 05 一個眼神就把你電暈](README.md#game-05-一個眼神就把你電暈) 與 [GAME 06 問題人物](README.md#game-06-問題人物) 皆已實作完成。

## 總排行榜維護

- [主持流程](README.md#總排行榜)由 `js/app.js` 的大廳入口啟動。以 `GAMES` 逐關核對 `completedIds`，重複 ID 不會提早解鎖。部署時需包含 `js/standings.js` 與 `css/standings.css`。
- `standings()` 按玩家 ID 讀取 `results[gameId].playerResults`，只加總 `points`，以 `rank === 1` 統計第一名次數。寄生分數已在單關結算時寫入，勿再次加上宿主分數。個人明細以宿主取得第一名計為寄生成功，受罰次數依各關報告判讀，跳過處罰不計。
- `openStandings()` 使用原生 dialog。localStorage 的 `doomsday_standings_v1` 保存已確認的加賽順序與揭曉階段。各關入帳時間、玩家 ID 或各關角色、積分、名次改變時，舊紀錄失效。未確認的加賽草稿不保存。
- 回歸測試需涵蓋未完賽鎖定、同分比第一名次數、多人加賽與撤回、分段揭曉、重載續看及重玩後舊裁決失效。測試請用隔離瀏覽器，避免寫入正式活動存檔。

## GAME 06 維護

- js/game06.js 管理 session.arena。每回合的 players 和 legs 固定按紅、藍隊索引儲存，first 決定先攻。重新抽籤只改未出戰者。返回大廳會暫停，直接重載則按原起始時間續計。
- js/arena-score.js 以整數記錄百分之一秒。正賽上限 18000，加賽上限 9000。totals 只加總前六回合，再依分數、耗時、加賽判勝。更正較早成績時，需先確認是否清除後續加賽。
- js/game-engine.js 依勝方調整結算排名，避免正賽同分時誤發平手積分。arenaReady 核對出場、時間、配對與處罰狀態。js/app.js 儲存 arenaReport，包含各棒結果與配對。原始題目保留在本機場次進度，不寫入結算報表。
- js/arena-bank.js 內含 100 題。首次載入再帶入成員，已儲存題庫優先讀取 IndexedDB 的 arena-questions-06-v1。姓名與別名正規化後排除重複。還原預設前先匯出自訂清單，避免遺失修改。
- css/game06.css 負責競速、驟死賽與配對畫面。assets/game06/ 含 30 段曉臻播報，開賽沿用共用倒數。觸控在按下時停錶，驗收時確認放開手指不會連帶確認成績。

## GAME 05 維護（含主持人保密規則）

- js/snow-deck.js 將 12 張既有頭像與 assets/game05/guests.png 的 3 個圖格組成 15 題。題庫另存於 IndexedDB 的 snow-deck-05-v1。網站與列印共用裁切結果及編號。修改內建素材後，舊裝置仍會讀取已存題庫，測試時請使用隔離瀏覽器。
- js/game05.js 管理 session.snow。計時以 180 秒為準，切換檢視不重設截止時間。題庫版本或出戰名單改變時，須返回名單重開。js/three-stage.js 的 snowFigure 共用既有渲染器，版面與動畫在 css/game05.css。
- js/snow-score.js 從每題答對者 ID 重算基本分（答對數 × 2 − 15）。未登記為 null，全錯為空陣列。先展示基本排名，揭曉隱藏規則後，沒認出自己的玩家再扣 10 分。例如答對 14 題但錯認自己，基本 13 分、最終 3 分。
- 同分採並列跳號排名，主持人裁決只影響調酒順序。以倒數第三人的分數為受罰門檻，輪流配對並避開本人。寄生者跟隨宿主。snowReady 驗證批改、配對及處罰狀態，js/app.js 保存 snowReport。個人積分按最終排名套用 solo 表。
- role0 至 role14 對應人物角色，洗牌後仍按角色播放。另有 intro、alert、secret、safe、final、mix 六段流程提示。自訂旁白與匯入備份只在主持裝置操作，勿提交私人題庫。

## GAME 04 維護

- js/game04.js 管理 session.memory。流程為 clock → enter → reveal，同分再走 bonus → judge，最後進入 result。回大廳暫停計時，重新整理依 until 恢復。回到分隊調整會清除本局進度。
- 分數由 scores 依兩隊答案與已公布格數重算，回看不重複加分。加賽只決定排名。js/game-engine.js 在正賽同分時採用 memoryWinner，0、1 表示隊伍索引，-1 表示平手。memoryReady 檢查答案、裁決與處罰狀態，js/app.js 將 memoryReport 寫入本關結果。
- js/album04.js 負責管理、驗證、備份與列印。自訂相簿使用 IndexedDB 的 memory-album-04-v1，獨立於遊戲進度。相簿版本不符時須回分隊重開。修改內建題序時請同步更新預設版本 sample-1，避免續玩時套用新答案。
- js/memories04.js 依代號記錄日期、圖格及故事。css/game04.css 與列印樣式共用 assets/game04/album.png 的 4 × 3 圖格。A–J 和 X 各有一段同名 MP3，另有 intro、bonus、end 三段。替換示範內容時同步核對圖格、印刷卡及旁白。
- 示範正解為 D B H F A J E I C G，X 在 H 與 F 之間。驗收時可讓其中一隊交換首兩張，應為 8 比 10。再讓兩隊都填 A 到 J，應為 1 比 1，可測加賽與人工裁決。

## GAME 03 維護

- js/game03.js 管理抽籤、四場比賽、賞罰與改判。css/game03.css 的 .g3-live 是正式開錶後的全螢幕裁判介面。測試三強賽時應同時看見三隊的六個按鈕，選填失敗部位時其餘按鈕不能移位。
- session.puzzle 保存 drawn、seedId、matches、activeMatch 和 penalty。比賽以 startedAt 和 elapsedBaseMs 續計。未開錶、暫停或倒數中不可驗收。tieOrder 只處理同部位且同秒的隊伍，三隊同分要依序選兩次。
- revision 暫存原資格賽結果。改判確認前勿重建下游賽程。更改晉級名單會重建敗部及三強賽，未換隊則保留成績。js/app.js 將 puzzleReport 和個人積分一起寫入 IndexedDB，五名積分依序為 10、8、6、4、3，寄生者跟隨宿主。
- assets/game03/ 隨站提供五段曉臻旁白。場次說明與正式倒數分開，倒數使用共用 voice.countdown 及 assets/audio/voice/cue-ready-go.mp3。更換語音後請測試 GO 開錶與重載續計。

## GAME 02 維護

- js/game-engine.js 依實際出戰人數分成 2 至 6 組。GAME 02 採用全站一致的毛玻璃與 Three.js 3D 視覺風格，雙欄等高樣式在 css/game02.css。
- js/sfx-voice.js 的 countdown 從 assets/audio/voice/cue-ready-go.mp3 分段播放數字，同拍更新畫面，GO 觸發計時。若更換音檔，須重測分段位置與開局時間。音檔載入失敗時使用提示音。
- js/game02.js 以 session.clown 保存上場順序、角色、倒數截止時間、落點與海報內排序。改判或重測會清除 farthest。末名並列時須先選出一組，調酒權與受罰者不重疊，積分不變。
- computeClownRanking 計算名次和積分。js/app.js 同步寫入個人成績與 clownReport，fallbackTeamId 記錄保底受罰組。驗收時測試未開跑、暫停、超時瞬間、全體並列與重載後改判。

## GAME 01 維護

- js/case01.js 管理第四步的搜尋、鑑定與處罰。session.investigation 儲存進度，tally 依揭曉紀錄重算。owner 的 0、1、-1 依序代表紅、綠、未找到。空值表示尚未選擇。
- js/case-cards.js 按簡報順序對應 assets/case01 的 1–38.jpg 及同號 MP3。調序時同步檢查圖片、旁白、關係人物 ID 和舊存檔。新增素材含私人介紹及照片，公開前另行確認。
- js/game-engine.js 在第五步檢查完成條件，js/app.js 將 caseReport 與積分一併保存。樣式見 css/case01.css，翻牌沿用 js/three-stage.js 的渲染器。

## 已確認的操作方式

- 單一裝置鏡像投影。主持人和觀眾共用畫面，未揭曉答案不得放在操作區。
- 保留深綠、酒紅、毛玻璃和 Three.js。橫向投影 3×2 選關，直向平板 2×3，直向手機使用獨立捲動清單。
- 預設使用曉臻旁白，已備妥六段關卡語音、五段提示、三段聲線試聽及三首配樂。
- 寄生快選 01、04，可共用宿主、跨關重選。團體勝平負積分 10/6/3，五組 10/8/6/4/3，六組 10/9/7/6/4/3。個人排名換算見 js/games-data.js。

## 修改入口與注意事項

- js/storage.js 依序讀取本機 players.json、隨站 players.public.json、示範 players.example.json。舊示範快取會升級。保留自訂名單、頭像及成績，依字串 id 關聯。新增或調整正式玩家時同步檢查公開名單及圖片路徑大小寫。
- 僅正式 01–06、08–13 的白底 PNG 與精簡名單隨站發布。原圖、07、頭像總覽、完整人物故事、玩家資料包、Word、PPT 與私人題庫備份維持排除。發布請使用 Git 追蹤檔案，避免整個本機資料夾直接上傳。
- js/game-engine.js 管理步驟、陣容、倒數與計分。人數依 js/games-data.js 的 teamCount、teamSize 和 mode 檢查。重分組前確認清除當次分數，已入帳結果保留到明確覆寫為止。
- js/app.js 和 js/storage.js 以同一筆 IndexedDB 交易保存關卡結果及個人分數。實測請用隔離的瀏覽器，避免改動活動成績。
- CSS 位於 css/styles.css。必測手機直橫向、平板、桌機、短螢幕的浮層與底部觸控範圍。

## 下次驗收

以全新工作目錄測 12 人頭像、未出席及寄生、非法跳步、倒數重載、覆寫取消、六關完成後重開。實機仍需驗證鏡像投影、音效、休眠及長時間效能。另見 README 的遊戲規則來源。
