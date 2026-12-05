// data.js — 角色資料與角色名稱（名稱的唯一來源）
window.Q = window.Q || {};
(function (Q) {
  // 角色設定來自 Manus 企劃（星鴻彰化大亂鬥）。索引 = 角色圖順序（tools/make_sprites.py 的 SRC）
  // 對應依使用者給的原圖順序 B→G（B_01 = 小昕）：綠衣眼鏡＝E 牛牛、口罩＝F 靖雯、男生＝G 阿米、比 YA＝D 小閑、條紋外套＝C 雯雯
  // spd 移動速度 / jmp 跳躍力 / wt 重量（越重越難被打飛）；atk/s1/s2/sp 的數值在 game.js 的 KIT、SP
  Q.CHARS = [
    { id: 'xin', def: '小昕', title: '正能量補槍王', spd: 480, jmp: 980, wt: 0.95,
      sp: 'wrap',    spName: '真人包膜', spDesc: '張開大保鮮膜把前方的人整個包起來，動彈不得',
      atk: { n: '噴瓶淨化', d: '噴瓶往前噴水' }, s1: { n: '偷補一槍', d: '閃到最近對手背後補一槍' }, s2: { n: '貼紙暈眩', d: '貼紙機射出貼紙，貼到的人暈 1 秒' } },
    { id: 'niu', def: '牛牛', title: '酒空', spd: 400, jmp: 900, wt: 1.3,
      sp: 'booze',   spName: '自殺式灌酒', spDesc: '自己先灌一口（自傷），再灌前方對手；對方越健康傷害越高',
      atk: { n: '保麗龍棒', d: '慢但打得遠的大棒子' }, s1: { n: '聽不到', d: '1.5 秒內不吃暈眩、禁技、減速等負面效果' }, s2: { n: '爆哭', d: '先哭 1 秒，然後淚水在身邊爆開' } },
    { id: 'geng', def: '小耕', title: '紫微斗數大師', spd: 380, jmp: 880, wt: 1.35,
      sp: 'ballet',  spName: '芭蕾論命', spDesc: '開羅盤抽命運牌，召喚芭蕾分身繞圈把人轉飛',
      atk: { n: '紫微卡牌', d: '射出紫微斗數卡牌' }, s1: { n: '羅盤護盾', d: '3 秒內擋下一次攻擊' }, s2: { n: '命盤法陣', d: '腳下展開法陣，裡面的人變慢、不能跳' } },
    { id: 'jing', def: '靖雯', title: '行政', spd: 420, jmp: 920, wt: 1.2,
      sp: 'reject',  spName: '退件', spDesc: '最近的對手身上噴出一堆公文，整個人被退件彈飛',
      atk: { n: '眼神攻擊', d: '又快又短的眼神光束' }, s1: { n: '午休', d: '睡 1.5 秒，這段時間打不到她' }, s2: { n: '公司章', d: '往前蓋章，對方身上留下「星鴻」' } },
    { id: 'ami', def: '阿米', title: '不知道', spd: 540, jmp: 1040, wt: 0.8,
      sp: 'incense', spName: '倒香爐', spDesc: '變小爬上供桌，把香爐的香灰往前方倒下去',
      atk: { n: '裝傻', d: '頭上冒問號，出手後 2 秒閃避率 +25%' }, s1: { n: 'AI 拖鞋', d: '電腦視窗跑出一隻手，拿拖鞋打最近對手的頭' }, s2: { n: '吐菸', d: '往前吐一團煙，煙裡的人命中率 -25%' } },
    { id: 'xian', def: '小閑', title: '豆花西施', spd: 460, jmp: 1000, wt: 0.95,
      sp: 'iching',  spName: '數字易經', spDesc: '附近的人身上跳出 1～9，數字越大傷害越大',
      atk: { n: '紅豆芋圓綠豆', d: '一次撒出三顆拋物線豆子' }, s1: { n: '媚眼', d: '射出愛心，打到的人眼冒愛心暈 1 秒' }, s2: { n: '慢半拍', d: '前方的人被做記號，1 秒後才爆開' } },
    { id: 'wen', def: '雯雯', title: '活動王', spd: 440, jmp: 1000, wt: 1.05,
      sp: 'pei',     spName: '欸～～陳翔沛', spDesc: '拿大聲公一喊，小耕從對手身邊冒出來，旁邊的人笑到飛起來',
      atk: { n: '嘲諷', d: '「略略略」音波' }, s1: { n: '教學', d: '前方的人 1 秒內不能用技能和必殺' }, s2: { n: '發起活動', d: '3 秒內把周圍的人往她身邊拉' } },
  ];
  Q.PCOLORS = ['#e53935', '#1e88e5', '#43a047', '#f9a825'];
  Q.PTEXT = ['#fff', '#fff', '#fff', '#23222e'];   // 名牌底色上的字色：P4 黃底用深字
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

  const KEY = 'qsj.names';
  let saved = [];
  // 本機儲存：瀏覽器封鎖（無痕、內嵌框架）時會丟錯，一律包起來，存不了就只在這次遊玩有效
  Q.store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 存不了就算了 */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* 同上 */ } },
  };
  try { saved = JSON.parse(Q.store.get(KEY)) || []; } catch (e) { saved = []; }
  Q.MAP0 = Q.okMap(+Q.store.get('qsj.map')) ? +Q.store.get('qsj.map') : 0;   // 上次選的地圖（沒有就 map_01）
  let override = null; // 線上模式時 = 房主的名稱

  Q.clean = (v, i) => {
    const s = Array.from(String(v || '').trim()).slice(0, 8).join('');
    return s || Q.CHARS[i].def;
  };
  Q.nameOf = (i) => override ? override[i] : Q.clean(saved[i], i);
  Q.allNames = () => Q.CHARS.map((_, i) => Q.nameOf(i));
  Q.setName = (i, v) => { saved[i] = Q.clean(v, i); Q.store.set(KEY, JSON.stringify(saved)); };
  Q.resetNames = () => { saved = []; Q.store.del(KEY); };
  Q.label = (f) => (f.cpu ? '電腦' : 'P') + (f.slot + 1);   // 名牌、血量、結算共用的玩家標示
  Q.setOverride = (names) => { override = names ? names.slice(0, Q.CHARS.length).map((n, i) => Q.clean(n, i)) : null; };

})(window.Q);
