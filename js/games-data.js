// 六關公開設定與共用引擎參數（不含任何題庫、隱藏規則細節或答案）

// 需求書確認之個人積分換算表
export const SCORING_TABLES = {
  team2: { win: 10, tie: 6, loss: 3 },
  rank5: [10, 8, 6, 4, 3],
  rank6: [10, 9, 7, 6, 4, 3],
  solo: [10, 9, 8, 7, 7, 6, 6, 5, 5, 4, 3, 3]
};

// 預設命運寄生快選編號（開局前每關皆可自由調整）
export const DEFAULT_PARASITE_IDS = ['01', '04'];

export const TEAM_PALETTES = [
  { name: '聖誕紅隊', color: '#E11D48', soft: 'rgba(225, 29, 72, 0.16)' },
  { name: '松針綠隊', color: '#16A34A', soft: 'rgba(22, 163, 74, 0.16)' },
  { name: '香檳金隊', color: '#D97706', soft: 'rgba(217, 119, 6, 0.16)' },
  { name: '星夜藍隊', color: '#2563EB', soft: 'rgba(37, 99, 235, 0.16)' },
  { name: '極光紫隊', color: '#9333EA', soft: 'rgba(147, 51, 234, 0.16)' },
  { name: '雪霜青隊', color: '#0891B2', soft: 'rgba(8, 145, 178, 0.16)' }
];

export const GAMES = [
  {
    id: '01',
    code: 'GAME 01',
    category: '團體尋寶',
    name: '胖子失蹤案',
    tagline: '全員出動，尋找失蹤的胖子！',
    meta: ['2 隊 × 5 人', '限時 5 分鐘', '多階段結算'],
    desc: '兩隊同時出發於限時 5 分鐘內盡可能蒐集薑餅人，時間到後集合進行身價鑑定大會並依最終總分決出勝負。',
    rules: [
      '兩隊同時出發，搜尋時間為 5 分鐘。',
      '盡可能蒐集所有薑餅人。',
      '撿起來就得帶回來，不得搶奪別人已取得的物品，亦不可丟棄、交換或重藏。',
      '時間到立刻停手集合，依主持人引導揭曉身價。可能加分、扣分或零分，總分高的隊伍獲勝。'
    ],
    mode: 'team',
    teamCount: 2,
    teamSize: 5,
    defaultSeconds: 300,
    scoringType: 'team2',
    defaultParasiteSuggested: true,
    spanClass: 'span-7',
    darkCard: true,
    bg: 'radial-gradient(120% 105% at 80% 22%, rgba(46, 152, 108, 0.78) 0%, rgba(26, 92, 66, 0.72) 52%, rgba(16, 54, 41, 0.76) 100%)'
  },
  {
    id: '02',
    code: 'GAME 02',
    category: '雙人默契',
    name: '紅鼻子小丑',
    tagline: '相信你的隊友，把生死交給他！',
    meta: ['2 人一組 × 6 組', '限時 60 秒', '三順位判定勝負'],
    desc: '蒙眼原地轉 3 圈後，在全場干擾聲中只靠隊友口頭指揮將紅鼻子貼到指定位置，最精準者勝出並獲得特調權。',
    rules: [
      '兩人一組，自訂蒙眼者 1 人與指揮官 1 人，每組限時 60 秒（含旋轉時間）。',
      '計時開始後蒙眼者原地轉 3 圈，僅能憑直覺與隊友聲音指引前進黏貼。',
      '其餘參賽者可出聲干擾或模仿指令，但禁止肢體接觸或阻擋。',
      '每組僅一次黏貼機會，全數挑戰完畢後依三順位判定名次與調酒獎懲。'
    ],
    mode: 'pairs',
    teamCount: 6,
    defaultSeconds: 60,
    scoringType: 'rank6',
    defaultParasiteSuggested: false,
    spanClass: 'span-5',
    darkCard: true,
    bg: 'radial-gradient(115% 110% at 74% 22%, rgba(202, 62, 96, 0.78) 0%, rgba(128, 36, 62, 0.72) 54%, rgba(68, 20, 36, 0.76) 100%)'
  },
  {
    id: '03',
    code: 'GAME 03',
    category: '團體接力',
    name: '人臉拼拼湊湊',
    tagline: '認識這麼多年，你真的記得我長怎樣嗎？',
    meta: ['2 人 × 5 組', '資格賽 → 敗部 → 三強', '最多驗收 3 次'],
    desc: '雙人接力五官拼組對決，歷經資格賽、敗部排名賽與最終三強爭霸賽，依完成正確拼組的累積時間排名。',
    rules: [
      '2 人一組共 5 組參賽，隨機抽選 1 組種子直接晉級三強，其餘 4 組兩兩對決。',
      '採雙人接力完成 5 處五官拼圖，每場每隊最多可向裁判驗收 3 次。',
      '敗部排名賽決定第 4、5 名，三強爭霸賽依正確完成累積時間決定冠亞季軍。',
      '冠軍為第五名調酒、亞軍為第四名調酒，季軍安全過關。'
    ],
    mode: 'pairs',
    teamCount: 5,
    defaultSeconds: 180,
    scoringType: 'rank5',
    defaultParasiteSuggested: true,
    spanClass: 'span-4',
    darkCard: false,
    bg: 'linear-gradient(155deg, #FFFFFF 0%, #ECF6F1 58%, #D6EBE0 100%)',
    darkBgOverride: 'radial-gradient(120% 100% at 80% 20%, rgba(44, 142, 134, 0.78) 0%, rgba(26, 86, 84, 0.72) 56%, rgba(18, 52, 54, 0.76) 100%)'
  },
  {
    id: '04',
    code: 'GAME 04',
    category: '團體記憶',
    name: '友情排序',
    tagline: '那些年，我們一起幹過的蠢事。',
    meta: ['2 隊 × 5 人', '15 張共同回憶', '限時 5 分鐘'],
    desc: '憑共同回憶將 15 張相同照片由最早至最近排成時間線，逐格對位每格 1 分；平手或不服輸即進入三戰兩勝延長賽。',
    rules: [
      '兩隊各取得 15 張相同、順序隨機的共同回憶照片，限時 5 分鐘排序。',
      '依拍攝時間由最早至最近排成完整時間線，禁止使用手機或相簿查詢。',
      '可於自己區域偷看與偷聽對手討論，但不得離開指定區域或觸碰對方照片。',
      '時間到後逐張揭曉正確日期與回憶，每格位置正確得 1 分（滿分 15 分），平手或不服輸可進三戰兩勝延長賽。'
    ],
    mode: 'team',
    teamCount: 2,
    teamSize: 5,
    defaultSeconds: 300,
    scoringType: 'team2',
    defaultParasiteSuggested: true,
    spanClass: 'span-4',
    darkCard: false,
    bg: 'linear-gradient(155deg, #FFFFFF 0%, #FAF5EE 56%, #EFE2D2 100%)',
    darkBgOverride: 'radial-gradient(120% 100% at 80% 20%, rgba(162, 118, 76, 0.78) 0%, rgba(102, 74, 48, 0.72) 56%, rgba(56, 41, 28, 0.76) 100%)'
  },
  {
    id: '05',
    code: 'GAME 05',
    category: '個人辨識',
    name: '一個眼神就把你電暈',
    tagline: '你到底有沒有把我放在眼裡？',
    meta: ['個人賽 · 限時 5 分鐘', '15 隻眼神雪人', '答對加分・答錯倒扣'],
    desc: '獨立觀察 15 隻專屬雪人的雙眼並填寫對應人物姓名（含「人沒到，眼睛到」隱藏人物），結算個人最終積分，前三名將替後三名親手特調。',
    rules: [
      '個人獨立競賽，限時 5 分鐘觀察 15 隻編號雪人的雙眼，照雪人編號在考卷填寫對應人名（本名或綽號皆可）。',
      '每題只能寫一人：答對 1 題得 +1 分；答錯、空白或填寫兩人以上皆倒扣 1 分。',
      '不准串供偷看、不准查手機相簿，也不能叫人摘眼鏡或瞪大眼配合；認出自己先忍住別說！',
      '時間到立刻收卷，逐題動態揭曉身分（含隱藏人物），依最終積分前 3 名為後 3 名親手調酒。'
    ],
    mode: 'solo',
    teamCount: 0,
    defaultSeconds: 300,
    scoringType: 'solo',
    defaultParasiteSuggested: false,
    spanClass: 'span-4',
    darkCard: true,
    bg: 'radial-gradient(115% 110% at 76% 22%, rgba(126, 86, 182, 0.78) 0%, rgba(74, 50, 118, 0.72) 54%, rgba(40, 28, 68, 0.76) 100%)'
  },
  {
    id: '06',
    code: 'GAME 06',
    category: '團體猜題',
    name: '問題人物',
    tagline: '你問得真好，下次別問了。',
    meta: ['2 隊 × 6 人', '6 回合 · 每次 3 分鐘', '是非／二選一提問'],
    desc: '兩隊輪流由敵隊出題，每人各擔任 1 次猜題者，只能提出是非題或二選一縮小範圍，較快猜中者搶下回合分。',
    rules: [
      '分為 2 隊共進行 6 回合，每位成員須輪流擔任 1 次猜題者，每次限時 3 分鐘。',
      '由敵隊出題，猜題者只能提出「是非題」或「二選一」，答題者不得額外提示。',
      '猜出正確人名立即停錶記秒；每回合較快猜中隊伍得 1 分（平手各 0.5 分）。',
      '6 回合累積高分勝出；若平手則比累積總秒數，超時以 180 秒計。'
    ],
    mode: 'team',
    teamCount: 2,
    teamSize: 6,
    defaultSeconds: 180,
    scoringType: 'team2',
    defaultParasiteSuggested: false,
    spanClass: 'span-12',
    darkCard: true,
    bg: 'radial-gradient(110% 120% at 76% 32%, rgba(72, 132, 194, 0.78) 0%, rgba(42, 80, 126, 0.72) 54%, rgba(24, 46, 76, 0.76) 100%)'
  }
];
