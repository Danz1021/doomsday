// 六關公開概覽資料（不含任何題庫、隱藏規則細節或答案）
export const GAMES = [
  {
    id: '01',
    code: 'GAME 01',
    category: '團體尋寶',
    name: '胖子失蹤案',
    tagline: '全員出動，尋找失蹤的胖子！',
    meta: ['2 隊 × 5 人', '限時 5 分鐘', '多階段結算'],
    desc: '兩隊同時出發於限時 5 分鐘內盡可能蒐集薑餅人，時間到後集合進行身價鑑定大會並依最終總分決出勝負。',
    spanClass: 'span-7',
    darkCard: true,
    bg: 'radial-gradient(120% 100% at 80% 24%, #15563B 0%, #092B1E 48%, #04130D 100%)'
  },
  {
    id: '02',
    code: 'GAME 02',
    category: '雙人默契',
    name: '紅鼻子小丑',
    tagline: '相信你的隊友，把生死交給他！',
    meta: ['2 人一組 × 6 組', '限時 60 秒', '三順位判定勝負'],
    desc: '蒙眼原地轉 3 圈後，在全場干擾聲中只靠隊友口頭指揮將紅鼻子貼到指定位置，最精準者勝出並獲得特調權。',
    spanClass: 'span-5',
    darkCard: true,
    bg: 'radial-gradient(115% 110% at 74% 24%, #9B1237 0%, #4E091A 52%, #1B0309 100%)'
  },
  {
    id: '03',
    code: 'GAME 03',
    category: '團體接力',
    name: '人臉拼拼湊湊',
    tagline: '認識這麼多年，你真的記得我長怎樣嗎？',
    meta: ['2 人 × 5 組', '資格賽 → 敗部 → 三強', '最多驗收 3 次'],
    desc: '雙人接力五官拼組對決，歷經資格賽、敗部排名賽與最終三強爭霸賽，依完成正確拼組的累積時間排名。',
    spanClass: 'span-4',
    darkCard: false,
    bg: 'linear-gradient(155deg, #FFFFFF 0%, #ECF6F1 58%, #D6EBE0 100%)',
    darkBgOverride: 'radial-gradient(120% 100% at 80% 20%, #0E4D45 0%, #092624 55%, #061314 100%)'
  },
  {
    id: '04',
    code: 'GAME 04',
    category: '團體記憶',
    name: '友情排序',
    tagline: '那些年，我們一起幹過的蠢事。',
    meta: ['2 隊 × 5 人', '10 張共同回憶', '限時 5 分鐘'],
    desc: '憑共同回憶將 10 張相同照片由最早至最近排成時間線，逐格對位每格 1 分；平手即進入延長記憶加賽。',
    spanClass: 'span-4',
    darkCard: false,
    bg: 'linear-gradient(155deg, #FFFFFF 0%, #FAF5EE 56%, #EFE2D2 100%)',
    darkBgOverride: 'radial-gradient(120% 100% at 80% 20%, #3E2D1E 0%, #1F1812 58%, #110E0C 100%)'
  },
  {
    id: '05',
    code: 'GAME 05',
    category: '個人辨識',
    name: '一個眼神就把你電暈',
    tagline: '你到底有沒有把我放在眼裡？',
    meta: ['個人賽', '15 隻眼神雪人', '答對加分・答錯倒扣'],
    desc: '獨立觀察 15 隻專屬雪人的雙眼並寫出對應人物姓名，結算個人最終積分，前三名將替後三名親手特調。',
    spanClass: 'span-4',
    darkCard: true,
    bg: 'radial-gradient(115% 110% at 76% 24%, #3D1F63 0%, #1B102E 54%, #0B0614 100%)'
  },
  {
    id: '06',
    code: 'GAME 06',
    category: '團體猜題',
    name: '問題人物',
    tagline: '你問得真好，下次別問了。',
    meta: ['2 隊 × 6 人', '6 回合 · 每次 3 分鐘', '是非／二選一提問'],
    desc: '兩隊輪流由敵隊出題，每人各擔任 1 次猜題者，只能提出是非題或二選一縮小範圍，較快猜中者搶下回合分。',
    spanClass: 'span-12',
    darkCard: true,
    bg: 'radial-gradient(92% 130% at 76% 50%, #1C395E 0%, #0C1A2B 54%, #050B14 100%)'
  }
];
