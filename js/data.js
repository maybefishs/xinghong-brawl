// data.js — 角色資料與角色名稱（名稱的唯一來源）
window.Q = window.Q || {};
(function (Q) {
  // 角色設定來自 Manus 企劃（星鴻彰化大亂鬥）。索引 = 角色圖順序（tools/make_sprites.py 的 SRC）
  // 對應依使用者給的原圖順序 B→H（B_01 = 小昕、H = 琪琪）：綠衣眼鏡＝E 牛牛、口罩＝F 靖雯、男生＝G 阿米、比 YA＝D 小闲、條紋外套＝C 雯雯
  // spd 移動速度 / jmp 跳躍力 / wt 重量（越重越難被打飛）；atk/s1/s2/sp 的數值在 game.js 的 KIT、SP
  // ===== 角色設定檔：名字、速度、血量、傷害、冷卻、射程、控制時間全部在這裡調，遊戲程式（game.js）只讀不寫死 =====
  // spd 移動速度、jmp 跳躍力、wt 重量（越重越難打飛）、dodgeCd 滑鏟冷卻倍率（阿米 0.8 = 短 20%）
  Q.CHARS = [
    { id: 'xin', def: '小昕', title: '正能量補槍王', role: '高速補刀型', spd: 540, jmp: 980, wt: .95,
      weak: '沒有防禦技能，對滿血敵人爆發普通',
      sp: 'wrap',    spName: '真人包膜', spDesc: '前方的人被保鮮膜包住，30 傷害並束縛 1.2 秒',
      atk: { n: '噴瓶淨化', d: '中短程噴水' }, s1: { n: '偷補一槍', d: '閃到最近對手背後補一槍 14，對手血量低於 30% 時 20' }, s2: { n: '貼紙暈眩', d: '貼紙機射出貼紙，6 傷害並暈 1 秒' } },
    { id: 'niu', def: '牛牛', title: '酒空', role: '近戰鬥士型', spd: 440, jmp: 900, wt: 1.3,
      weak: '攻擊距離短，必殺對殘血敵人較弱',
      sp: 'booze',   spName: '自殺式灌酒', spDesc: '自己先灌一口（扣 5），再灌前方對手：23 ＋ 對手目前血量的 15%',
      atk: { n: '保麗龍棒', d: '近戰大棒子' }, s1: { n: '聽不到', d: '1.5 秒內不吃控制與負面效果（仍會受傷）' }, s2: { n: '爆哭', d: '當場大哭，身邊的人受 14 傷害並被震開' } },
    { id: 'geng', def: '小耕', title: '紫微斗數大師', role: '召喚控場型', spd: 380, jmp: 880, wt: 1.15,
      weak: '移動慢，被近身圍攻不容易逃',
      sp: 'ballet',  spName: '芭蕾論命', spDesc: '召喚 6 個芭蕾分身繞圈連打，每下 7，同一人最多 35',
      atk: { n: '紫微卡牌', d: '遠程卡牌' }, s1: { n: '沛董佳麗團', d: '五位女神現身圍繞，自己回 20% 血，身邊對手羨慕嫉妒、減速 20%（3 秒）' }, s2: { n: '命盤法陣', d: '腳下法陣 8 傷害，裡面的人減速 40%、不能跳（2 秒）' } },
    { id: 'jing', def: '靖雯', title: '行政', role: '防禦反擊型', spd: 390, jmp: 920, wt: 1.4,
      weak: '移動慢，要抓午休時機和印章連招',
      sp: 'reject',  spName: '退件', spDesc: '最近的對手被公文淹沒 30 傷害；身上有星鴻印記則 38 並消除印記',
      atk: { n: '眼神攻擊', d: '中程眼神光束' }, s1: { n: '午休', d: '睡 1.5 秒，打不到她，但這段時間不能出手' }, s2: { n: '公司章', d: '往前蓋章 12 傷害，留下「星鴻」印記 5 秒' } },
    { id: 'ami', def: '阿米', title: 'AI裝傻王', role: '迴避干擾型', spd: 560, jmp: 1040, wt: .85, dodgeCd: 0.8,
      weak: '沒有護盾、無敵或硬控，靠走位生存',
      sp: 'incense', spName: '倒香爐', spDesc: '變小爬上供桌往前倒香灰，32 傷害並減速 35%（1.5 秒）',
      atk: { n: '裝傻', d: '頭上冒問號並射出去；跑最快、滑鏟冷卻短 20%' }, s1: { n: 'AI 拖鞋', d: '電腦視窗伸手，拿拖鞋打最近對手的頭 16' }, s2: { n: '吐菸', d: '往前吐煙，被嗆到的人 2 秒內傷害 -25%' } },
    { id: 'xian', def: '小闲', title: '豆花西施', role: '延遲爆發型', spd: 440, jmp: 1000, wt: .95,
      weak: '高傷害招式有延遲，會被看穿閃掉',
      sp: 'iching',  spName: '數字易經', spDesc: '附近的人身上跳出 1～9，傷害 26～42（平均 34）',
      atk: { n: '紅豆芋圓綠豆', d: '一次撒出三顆拋物線豆子' }, s1: { n: '媚眼', d: '射出愛心，6 傷害並暈 1 秒' }, s2: { n: '慢半拍', d: '前方地上出現提示圈，1 秒後爆炸 20 傷害（看到可以躲）' } },
    { id: 'wen', def: '雯雯', title: '活動王', role: '群體控制型', spd: 440, jmp: 1000, wt: .95,
      weak: '單挑傷害普通，要先把人聚起來',
      sp: 'pei',     spName: '欸～～陳翔沛', spDesc: '拿大聲公一喊，沛董幻影在她前方冒出來，旁邊的人笑到胃痛 32 傷害',
      atk: { n: '嘲諷', d: '「略略略」音波' }, s1: { n: '教學', d: '前方的人 10 傷害，1 秒內不能用技能和必殺' }, s2: { n: '發起活動', d: '0.8 秒內把周圍的人拉到她身邊' } },
    { id: 'qi', def: '琪琪', title: '網紅', role: '控場續航型', spd: 470, jmp: 960, wt: 1,
      weak: '單挑傷害普通，被動只對小耕有用',
      sp: 'strip',   spName: '脫掉', spDesc: '鎖定最近的對手，先扒掉他的聽不到、午休，再打 30 傷害',
      atk: { n: '專櫃化妝品', d: '丟出口紅' }, s1: { n: '網紅Pose', d: '擺 Pose 拍照，身邊的人定格 2 秒（3 傷害）' }, s2: { n: '沛董你不懂', d: '被動，不用按：靠近小耕就每秒吸他 3 血補自己，對其他人沒效果' } },
    // 隱藏角色兼最終魔王（打贏合作關卡才解鎖）。當魔王時另外套 Q.BOSS 與 game.js 的魔王機制
    { id: 'kai', def: '凱哥', title: '神秘人物', role: '隱藏角色', spd: 460, jmp: 940, wt: 1.2, hidden: true,
      weak: '出招前會先擺架子，看到起手就閃',
      sp: 'dark', spName: '戰勝自己', spDesc: '每位對手旁邊冒出他的暗黑分身（血量 = 他目前血量的一半）由電腦操控幫你打；凱哥飛上空中觀戰，不能動也不會被打，分身全倒才降落',
      atk: { n: '彈指', d: '近身彈一下' },
      s1: { n: '給你選擇', d: '場上兩端出現兩個問號圈，對手 5 秒內要走進其中一圈：一圈沒事、一圈扣目前血量 10%（開了才知道），沒走進任何圈扣 15%' },
      s2: { n: '聽大於說', d: '1.5 秒內被打不扣血，傷害全部彈回攻擊者（必殺也彈）' } },
  ];
  // 共用數值：血量、控制上限、必殺能量、滑鏟、跳躍
  // 線上對戰中繼（relay-worker 部署到 Cloudflare 後的 wss:// 網址）；空白＝只用兩台直連
  Q.NET = { relay: 'wss://xinghong-relay.xinghong-brawl.workers.dev' };
  Q.TUNE = {
    hp: 100,                     // 每個人的血量
    stunMax: 1, rootMax: 1.2,    // 暈眩、束縛最長秒數
    poseMax: 2,                  // 特例：琪琪網紅Pose 定格秒數（她的被動只剋小耕，技一刻意比別人強）
    ccImmune: 1.5,               // 暈眩／束縛結束後幾秒內不會再被控（避免多人輪流控到不能動）
    spCharge: 36,                // 必殺能量：什麼都不做 36 秒充滿
    spStart: 0.5,                // 開場已經充好的比例
    spGainHit: 0.25,             // 打中對手：每 1 點傷害少等 0.25 秒
    spGainHurt: 0.15,            // 被打：每 1 點傷害少等 0.15 秒
    dodge: { cd: 3, t: 0.3, inv: 0.25, v: 900 },   // 滑鏟閃避：冷卻、全長、前段無敵、速度（px/秒）
    jumps: 2, jump2: 0.85,       // 二段跳：可跳次數、第二段跳力比例
    weakCut: 0.25,               // 被煙嗆到：輸出傷害 -25%
  };
  // ===== 招式數值 =====
  // d = [傷害, 基礎擊退, 擊退成長, 角度]；cd 冷卻（普攻也有，= 兩次普攻最短間隔）；t 動作全長（施放中原地不動）；fire 生效時間點
  // 普攻：box = 近戰判定 [前方距離, 寬, 高]、from~to 判定時間；p = 投射物（n = 一次幾顆，同一次普攻同一人只吃一顆）
  // 技能：buff = 立刻給自己的狀態（秒）；p = 投射物；box = 前方範圍；ring = 以自己為中心的圓；z = 場上區域
  // eff = 命中附加：stick 貼紙暈 / charm 愛心暈（秒，受 TUNE.stunMax 限制）、mute 禁技、stamp 星鴻印記
  Q.KIT = {
    xin: {
      atk: { cd: 0.45, t: 0.25, fire: 0.08, p: { k: 'spray', v: 900, life: 0.25, r: 24, d: [5, 150, 6, 30] } },
      s1: { cd: 7, t: 0.35, fire: 0.12, r: 600, d: [14, 260, 9, 35], low: 0.3, dLow: 20 },   // 偷補一槍：對手剩不到 30% 血改成 dLow
      s2: { cd: 9, t: 0.35, fire: 0.15, p: { k: 'sticker', v: 800, life: 0.6, r: 20, d: [6, 60, 1, 10], eff: { stick: 1 } } },
    },
    niu: {
      atk: { cd: 0.7, t: 0.4, from: 0.12, to: 0.26, box: [64, 128, 80], d: [8, 230, 9, 40] },   // 2026-12-05 平衡：原 cd 0.65、9 傷（困難電腦互打勝率 67% → 55%）
      s1: { cd: 10, t: 0.2, buff: { tough: 1.5 } },
      s2: { cd: 8, t: 0.4, fire: 0.2, ring: 200, d: [14, 380, 10, 45] },               // 爆哭：當場爆開，往外震
    },
    geng: {
      atk: { cd: 0.7, t: 0.3, fire: 0.1, p: { k: 'card', v: 950, life: 0.5, r: 18, d: [6, 170, 7, 30] } },
      s1: { cd: 12, t: 0.5, fire: 0.2, belle: { r: 300, heal: 0.2, slow: 3, slowF: 0.8, show: 3 } },   // 沛董佳麗團：回 heal×血量上限，r 內對手速度 ×slowF 持續 slow 秒；女神圍繞 show 秒
      s2: { cd: 9, t: 0.45, fire: 0.3, z: { k: 'ziwei', r: 260, life: 2, d0: [8, 120, 4, 30], slow: 0.6 } },   // 展開當下 8 傷害，之後裡面速度 ×0.6
    },
    jing: {
      atk: { cd: 0.7, t: 0.3, fire: 0.1, p: { k: 'glare', v: 1300, life: 0.32, r: 16, d: [6, 170, 7, 25] } },
      s1: { cd: 12, t: 1.5, buff: { nap: 1.5 } },
      s2: { cd: 8, t: 0.4, fire: 0.2, box: [0, 110, 120], d: [12, 250, 9, 70], eff: { stamp: 5 } },
    },
    ami: {
      atk: { cd: 0.6, t: 0.25, fire: 0.08, p: { k: 'qmark', v: 850, life: 0.4, r: 20, d: [6, 150, 6, 30] } },
      s1: { cd: 7, t: 0.3, fire: 0.15, r: 700, z: { k: 'ai', r: 0, life: 0.5, d: [16, 240, 9, 70] } },
      s2: { cd: 10, t: 0.4, fire: 0.25, z: { k: 'smoke', r: 200, life: 2, ahead: 200, weak: 2 } },   // 碰到煙：weak 秒內傷害 -TUNE.weakCut
    },
    xian: {
      atk: { cd: 0.75, t: 0.3, fire: 0.1, n: 3, p: { k: 'bean', v: 600, vy: -380, g: 1800, life: 0.8, r: 14, d: [7, 120, 4, 35] } },
      s1: { cd: 9, t: 0.35, fire: 0.15, p: { k: 'heart', v: 700, life: 0.8, r: 22, d: [6, 40, 1, 10], eff: { charm: 1 } } },
      s2: { cd: 8, t: 0.35, fire: 0.15, z: { k: 'late', r: 140, life: 1, ahead: 240, d: [20, 290, 9, 55] } },   // 慢半拍：地上提示圈 1 秒後爆
    },
    wen: {
      atk: { cd: 0.7, t: 0.3, fire: 0.1, p: { k: 'taunt', v: 650, life: 0.55, r: 26, d: [6, 180, 8, 35] } },
      s1: { cd: 7, t: 0.35, fire: 0.15, box: [0, 240, 160], d: [10, 120, 4, 30], eff: { mute: 1 } },   // 2026-12-05 平衡：原 cd 8、8 傷（29% → 36%）
      s2: { cd: 12, t: 0.4, fire: 0.2, z: { k: 'event', r: 360, life: 0.8, pull: 420 } },   // 發起活動：0.8 秒往中心拉（px/秒）
    },
    qi: {
      atk: { cd: 0.6, t: 0.25, fire: 0.08, p: { k: 'makeup', v: 820, life: 0.45, r: 20, d: [6, 160, 7, 30] } },
      s1: { cd: 12, t: 0.5, fire: 0.2, ring: 220, fx: 'pose', d: [3, 0, 0, 0], eff: { pose: 2 } },   // 網紅Pose：原地定格（不擊退），秒數上限是 TUNE.poseMax
      s2: { passive: true, near: 'geng', r: 320, dps: 3 },   // 沛董你不懂（被動）：離小耕 r 以內就每秒吸 dps 血補自己；技二鍵沒作用
    },
    kai: {   // 解鎖後玩家用的凱哥：比其他角色強，但沒有魔王的血量與機制。2026-12-06 必殺改召喚分身後，普攻 6 傷 82% 太強 → 5 傷約 70%（其他角色最高約 60%）
      atk: { cd: 0.75, t: 0.4, from: 0.12, to: 0.26, box: [64, 120, 88], d: [5, 230, 9, 40] },
      s1: { cd: 14, t: 0.5, fire: 0.25, gate: { t: 5, r: 96, cut: 0.1, miss: 0.15 } },   // 給你選擇：cut = 壞門扣目前血量比例、miss = 沒進圈
      s2: { cd: 10, t: 0.3, buff: { listen: 1.5 } },                                     // 聽大於說：listen 秒內傷害彈回攻擊者
    },
    kaiBoss: {   // 魔王凱哥的一般招（大招在 Q.BOSS／stepBoss）；n 招名、info 技能說明（d 是傷害）
      atk: { cd: 0.75, t: 0.4, from: 0.12, to: 0.26, box: [64, 120, 88], d: [7, 230, 9, 40] },
      s1: { n: '從容不迫', info: '原地震開身邊的人', cd: 10, t: 0.4, fire: 0.2, ring: 200, fx: 'boom', d: [12, 380, 10, 45] },
      s2: { n: '聽大於說', info: '前方地上出現提示圈，1 秒後爆炸', cd: 9, t: 0.35, fire: 0.15, z: { k: 'late', r: 140, life: 1, ahead: 240, d: [18, 290, 9, 55] } },
    },
  };
  // 必殺技：cd = 充滿能量要幾秒（見 TUNE）；t 全長、fire 生效時間點（施放中原地不動，有過場與前搖，看到可以逃）
  // d = 傷害；必殺命中一定把人打飛倒地（包膜除外：原地束縛）
  Q.SP = {
    wrap:    { cd: 36, t: 0.9, fire: 0.3, w: 260, d: 30, root: 1.2 },
    iching:  { cd: 36, t: 1.1, fire: 0.6, r: 300, d: 24, dn: 2 },            // 每人 1～9：d + 數字 × dn（26～42）
    ballet:  { cd: 36, t: 1.3, cast: 0.5, r: 260, n: 6, gap: 0.15, d: 7, cap: 35 },   // 抽完牌後每 gap 秒一個分身打一圈，同一人最多 cap
    reject:  { cd: 36, t: 0.9, fire: 0.35, r: 560, d: 30, dMark: 38 },      // 最近一人；有星鴻印記改 dMark 並消除
    booze:   { cd: 36, t: 0.8, fire: 0.4, w: 220, self: 5, d: 23, pct: 0.15 },   // 23 ＋ 對手目前血量 × pct
    pei:     { cd: 36, t: 1.2, pop: 0.3, fire: 0.65, ahead: 240, r: 210, d: 32 },   // 幻影出現在雯雯前方 ahead 處
    incense: { cd: 36, t: 1.3, fire: 0.65, w: 280, d: 32, slow: 1.5, slowF: 0.65 },
    strip:   { cd: 36, t: 1.1, fire: 0.45, r: 560, d: 30 },
    dark:    { cd: 36, t: 0.9, fire: 0.35, r: 1600, hp: 0.5, min: 10, dmgX: 1 },   // 玩家凱哥戰勝自己：對手分身血量 = 對手目前血量 × hp（至少 min）、攻擊 × dmgX；r 只給電腦判斷（全場有效）   // 最近一人；先清掉聽不到、午休再打
  };
  // 大亂鬥獎勵：依名次輪流挑（電腦不佔名額），只在合作關卡有效果。img = 挑寶卡的圖
  Q.ITEMS = {
    sword:   { n: '黃金武器', d: '攻擊傷害 +25%', img: 'art/items/sword.webp', dmgX: 1.25 },
    shield:  { n: '守護之盾', d: '開場全隊每人 20 點護盾', img: 'art/items/shield.webp', shield: 20 },
    potion:  { n: '生命藥水', d: '血量低於 30% 自動回 40%（一次）', img: 'art/items/potion.webp', at: 0.3, heal: 0.4 },
    feather: { n: '復活羽毛', d: '隊上第一個倒下的人 3 秒後復活（一次）', img: 'art/items/feather.webp', t: 3, hp: 0.5 },
  };
  Q.ITEM_KEYS = Object.keys(Q.ITEMS);
  Q.PCOLORS = ['#e53935', '#1e88e5', '#43a047', '#f9a825', '#6a1b9a', '#311b92', '#311b92', '#311b92', '#311b92'];   // 第 5 個：魔王、6～9：黑化分身
  Q.PTEXT = ['#fff', '#fff', '#fff', '#23222e', '#fff', '#fff', '#fff', '#fff', '#fff'];   // 名牌底色上的字色：P4 黃底用深字
  // 必殺命中動畫素材（命中瞬間全螢幕播放）：每個角色可放一段影片或一張圖，key 是角色 id。
  //   影片：{ video: 'cine/xin.mp4' }（mp4／webm，會靜音自動播放）
  //   圖片：{ img: 'cine/xin.webp' }（png／webp／gif；動圖會自己動）
  //   t：播放秒數（選填，沒填用 Q.CINE_T = 2.4 秒；遊戲在這段時間全場靜止）
  // 沒放素材的角色用內建的暫用動畫（招式立繪＋被打的人＋爆光）
  Q.CINE = {
    geng: { img: 'cine/geng.webp' },   // 小耕・芭蕾論命
  };
  // 地圖：只換背景，場地與規則都一樣。map_01 為預設
  // g = 圖中地面（可走的地板）從多高開始（0 = 頂、1 = 底），world3d.js 用它把地面接到場地上
  Q.MAPS = [
    { name: '辦公室', url: 'maps/map_01.webp', thumb: 'maps/map_01_s.webp', g: 0.7 },
    { name: '開彰祖廟', url: 'maps/map_02.webp', thumb: 'maps/map_02_s.webp', g: 0.7 },
    { name: '稅務局', url: 'maps/map_03.webp', thumb: 'maps/map_03_s.webp', g: 0.85 },
    { name: '行政大樓', url: 'maps/map_04.webp', thumb: 'maps/map_04_s.webp', g: 0.875 },
  ];
  Q.okMap = (i) => Number.isInteger(i) && i >= 0 && i < Q.MAPS.length;   // 線上收到的地圖編號也走這裡檢查

  // 本機儲存：瀏覽器封鎖（無痕、內嵌框架）時會丟錯，一律包起來，存不了就只在這次遊玩有效
  Q.store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 存不了就算了 */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* 同上 */ } },
  };
  Q.store.del('qsj.names');   // 角色名稱已固定：清掉以前自訂名稱留下的資料
  Q.MAP0 = Q.okMap(+Q.store.get('qsj.map')) ? +Q.store.get('qsj.map') : 0;   // 上次選的地圖（沒有就 map_01）
  Q.RND = Q.CHARS.length;   // 選角的「？」：開戰那一刻才抽角色（選單、大廳、網路訊息都用這個編號）
  Q.KAI = Q.CHARS.findIndex((C) => C.id === 'kai');
  Q.CAST = Q.CHARS.map((_, i) => i).filter((i) => !Q.CHARS[i].hidden);   // 首頁排排站、隨機抽角只用這些
  Q.kaiOpen = () => Q.store.get('qsj.kai') === '1';   // 打贏最終魔王後解鎖（存在這台裝置）
  // 最終魔王：hp、dmgX 依玩家隊人數（索引 = 人數）；機制在 game.js 的 stepBoss
  // 2026-12-06 模擬（node test/boss.js 30，困難電腦組隊）：1 人 17%、2 人 47%、3 人 73%、4 人 67%。電腦破不了反射法陣，真人組隊會更好打
  Q.BOSS = { cut: 3.2, slot: 4, hp: [0, 100, 140, 200, 220], dmgX: [0, 0.3, 0.38, 0.42, 0.47], spd: 520, scale: 1.35, poise: 2, flinch: 0.3,   // poise：兩次硬直最短間隔、flinch：硬直秒數
    hover: 5,                                                         // 空中漫步：跳起後滯空秒數
    sofa: { near: 200, t: 3, cd: 10, every: 1, r: 280, d: [6, 300, 4, 40] },   // 從容不迫：有人進 near 就坐沙發 t 秒免疫，每 every 秒彈指震波
    awe: { first: 8, cd: 12, win: 3, t: 10, life: 10 },                // 自我感動：開場 first 秒第一次；施放後 win 秒內打他的人 t 秒攻擊無效；金幣 life 秒消失
    gate: { at: 0.7, cd: 20, t: 5, r: 96, cut: 0.3, mute: 10 },        // 給你選擇：血量 ≤at；A 門扣目前血量 cut、B 門封技能 mute 秒
    refl: { at: 0.4, cd: 25, t: 8, solo: 5, win: 1, weak: 2, expo: 5 }, // 聽大於說（技二同名）：反射 t 秒（只有一位真人 solo 秒）；真人都在 win 秒內打中就破
    dark: { at: 0.2, cloneX: 1.5, cloneHp: 0.35, cloneMin: 20 },       // 戰勝自己：血量到 at 強制一次；黑化分身攻擊 ×cloneX、血量 = 本人剩餘血量 × cloneHp（至少 cloneMin）
    rage: { cdX: 0.5, spdX: 1.2 },                                     // 凱哥認真了：冷卻 ×cdX、移動 ×spdX
    gap: 5,                                                            // 沙發、自我感動、給你選擇、聽大於說：一招結束後至少 gap 秒才出下一招（認真了減半）
    expo: 5, expoX: 1.3 };                                             // 破綻：秒數、受傷倍率
  // 劇情台詞（背景圖不印字，台詞全部在這裡）
  Q.STORY = {
    intro: ['打完了？不錯嘛。', '不過……誰跟你們說遊戲結束了？', '剛剛那場，只是熱身而已。', '接下來，才是真正的考驗。'],
    twist: {
      1: ['一個人就敢來挑戰我？', '有勇氣，不過找幾個幫手，或許會比較好玩。'],
      2: ['你們兩個剛剛打得很開心嘛。', '現在，我倒想看看你們合作起來有多厲害。'],
      3: ['三個人啊？應該夠用了吧。', '別再互相扯後腿了，接下來有你們忙的。'],
      4: ['四個人都到齊了，很好。', '剛剛打得那麼認真，現在就讓我看看你們有多少本事。'],
    },
    choice: '這是你自己選的喔！',
    reflect: '你有沒有想過，問題可能出在你自己身上？',
    dark: '連自己都戰勝不了，還想打贏我？',
    rage: '不錯嘛！那現在，換我認真了。',
    moved: '沒有方向的努力，只是在自我感動。',
    ch: ['先過我這關：開口說對話，門才會開。', '稅務局的公文怪多到處理不完，撐住！', '來吧，祖廟見真章。'],   // 三章開場各一句
    win: '……有兩下子。下次可沒這麼簡單。',
    lose: '就這樣？再練練吧。',
  };
  // ===== 第二期：三章接力（行政大樓解謎 → 稅務局生存戰 → 開彰祖廟打凱哥）=====
  // 解謎題庫：每題一個情境、四個行動選項，只有一個 ok。圖片由 id 推得：art/story/<id>/scene.webp、a1～a4.webp（16:9、圖上不印字）
  // who＝說話的人（空字串＝旁白）、say＝選了之後的反應、kai＝答對後凱哥說的話（可省略）。PUZZLES[0] 固定第一題，其餘每局隨機抽
  // byChar：結果圖依「選的人的角色」換（a3-<角色 id>.webp）；沒有那個角色的圖就用代替圖
  Q.PUZZLES = [
    { id: 'door', scene: '你來到屋主家門口。', kai: '社宅只是敲門磚。',
      opts: [
        { n: '用手敲門喊「你好～」', who: '屋主', say: '……（沒有回應）' },
        { n: '按電鈴', who: '屋主', say: '按夠了沒有！不要來推銷！' },
        { n: '破門而入', who: '', say: '（警察來了）', byChar: 1 },
        { n: '「你知道社宅嗎？」', who: '屋主', say: '哦？那是什麼？', ok: 1 },
      ] },
  ];
  Q.PZ = { per: 3, bad: 0.1, show: 3, kai: 3 };   // 每局題數（題庫不夠就全出）、答錯每人扣血上限的比例、反應演出秒數、凱哥講話秒數
  // 生存戰：一波清光 gap 秒後出下一波；小怪血量依真人＋電腦隊友人數乘 hpX、傷害倍率 dmgX、電腦難度 lv（slot 每波重用，全程同一級）
  Q.WAVES = { list: [{ n: 2, hp: 30 }, { n: 3, hp: 35 }, { n: 4, hp: 40 }], hpX: [0, 1, 1.25, 1.5, 1.75], dmgX: 0.6, lv: 2, gap: 2 };
  Q.CHAPTERS = [
    { k: 'puz', map: 3, title: '第一章', place: '行政大樓' },
    { k: 'waves', map: 2, title: '第二章', place: '稅務局' },
    { k: 'boss', map: 1, title: '最終章', place: '開彰祖廟' },
  ];
  Q.CARRY = { heal: 0.3, outHp: 0.5 };   // 進下一章：先回 30% 血；上一章倒下的人以一半血量歸隊
  // 凱哥每招在每場魔王戰第一次出現的特寫：招名（技能讀角色設定）、出招圖、台詞、寓意（兼破解提示）。台詞跟上方橫幅共用 Q.STORY
  const KC = Q.CHARS[Q.KAI];
  Q.KAI_CUT = {
    atk:   { n: KC.atk.n, pose: 'attack', say: '輕輕一點，就夠了。', mean: '力氣用在對的地方，一點就通。' },
    sofa:  { n: Q.KIT.kaiBoss.s1.n, pose: 'sit', say: '急什麼？坐下來，慢慢看清楚。', mean: '越急越亂，先拉開距離、穩住再出手。' },
    hover: { n: '空中漫步', pose: 'jump', say: '站得高，才看得遠。', mean: '換個高度看問題，等他落地再打。' },
    awe:   { n: '自我感動', pose: 'cheer', say: Q.STORY.moved, mean: '先撿金幣找回方向，再出手。' },
    gate:  { n: '給你選擇', pose: 'wave', say: Q.STORY.choice, mean: '團隊要分工，兩扇門人數要平均。' },
    refl:  { n: KC.s2.n, pose: 'block', say: Q.STORY.reflect, mean: '先聽再出手：硬打會彈回自己身上，兩人一起打才破得了。' },   // 反射法陣＝技二「聽大於說」
    dark:  { n: '戰勝自己', pose: 'sp2', say: Q.STORY.dark, mean: '最難打的對手，是過去的自己。' },
    rage:  { n: '凱哥認真了', pose: 'sp3', say: Q.STORY.rage, mean: '對手認真了，代表你們真的變強了。' },
  };
  Q.nameOf = (i) => (i === Q.RND ? '隨機' : Q.CHARS[i].def);   // 角色名稱固定，不能自訂
  Q.label = (f) => (f.boss ? '魔王' : f.mob ? '小怪' : f.of !== undefined ? '分身' : (f.cpu ? '電腦' : 'P') + (f.slot + 1));   // 名牌、血量、結算共用的玩家標示

})(window.Q);
