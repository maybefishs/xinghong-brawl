// achv.js — 成就定義（資料驅動）：判定全部集中在這裡，各遊戲程式不寫成就判斷。
// 每項：id（與 relay-worker 的 ACHV 獎勵表同一組 id；獎勵數值只在伺服器）、n 名稱、d 說明、cat 分類、hidden 隱藏（解鎖前顯示問號）、
//       title 可裝備稱號（與伺服器一致）、ok(m, P)：m = 這一場的結算（profile.js matchFacts）、P = 已計入這一場的玩家紀錄
// m：{ mode: brawl|kart|pop|story, story: 章節種類（intro|kart|pop|boss）, kind: solo|cpu|multi, online, win, place, n 人數（真人＋電腦）, humans,
//      c 自己的角色, hpLeft 剩餘血量比例, dmg 受到的傷害, kos 擊倒數, combo 最高連擊, spKo 必殺擊倒, killedByChoice 被「給你選擇」擊倒,
//      drifts, walls, worst 最差名次, finished, items, popDouble, popEscape, knock 敲門答對, vsGeng 用雯雯擊倒沛董, hour 結束時的小時 }
window.Q = window.Q || {};
(function (Q) {
  const MAIN = 8;   // 八位主要角色（Q.CHARS 前 8 位；凱哥是隱藏角色）
  const winsOf = (P, c) => (P.stats.chars[c] || {}).wins || 0;
  const playedOf = (P, c) => (P.stats.chars[c] || {}).games || 0;
  const story = (k) => (m) => m.mode === 'story' && m.story === k && m.win;
  Q.ACHV_CATS = [
    { k: 'story', n: '劇情通關' }, { k: 'char', n: '角色使用' }, { k: 'brawl', n: '格鬥技巧' }, { k: 'kart', n: '卡丁車技巧' },
    { k: 'pop', n: '爆爆樂技巧' }, { k: 'multi', n: '多人遊玩' }, { k: 'egg', n: '隱藏彩蛋' },
  ];
  Q.ACHV = [
    { id: 'story_ch1', cat: 'story', n: '不打不相識', d: '劇情模式：打贏開場大亂鬥。', ok: story('intro') },
    { id: 'story_kart', cat: 'story', n: '八卦山飆速', d: '劇情第一章：跑完卡丁車賽。', ok: (m) => m.mode === 'story' && m.story === 'kart' && m.finished },
    { id: 'story_pop', cat: 'story', n: '清除雜念', d: '劇情第三章：爆爆樂過關。', ok: story('pop') },
    { id: 'story_clear', cat: 'story', n: '戰勝神秘人', d: '劇情最終章：打贏最終魔王。', title: '劇情制霸', ok: story('boss') },
    { id: 'story_kai_unlock', cat: 'story', n: '換我認真了', d: '使用凱哥贏得一場對戰。', ok: (m) => m.win && Q.CHARS[m.c]?.id === 'kai' },
    { id: 'first_game', cat: 'char', n: '星鴻新人', d: '完成第一場遊戲。', ok: (m, P) => total(P) >= 1 },
    { id: 'games_10', cat: 'char', n: '熟門熟路', d: '累計完成 10 場遊戲。', ok: (m, P) => total(P) >= 10 },
    { id: 'games_50', cat: 'char', n: '公司常客', d: '累計完成 50 場遊戲。', ok: (m, P) => total(P) >= 50 },
    { id: 'games_200', cat: 'char', n: '星鴻元老', d: '累計完成 200 場遊戲。', ok: (m, P) => total(P) >= 200 },
    { id: 'char_win_any8', cat: 'char', n: '八面玲瓏', d: '使用八位主要角色各獲勝一次。', title: '八面玲瓏', ok: (m, P) => [...Array(MAIN).keys()].every((c) => winsOf(P, c) > 0) },
    { id: 'char_master', cat: 'char', n: '本命角色', d: '同一位角色累計獲勝 10 次。', ok: (m, P) => Object.keys(P.stats.chars).some((c) => winsOf(P, c) >= 10) },
    { id: 'char_all_play', cat: 'char', n: '全員到齊', d: '八位主要角色都至少玩過一場。', ok: (m, P) => [...Array(MAIN).keys()].every((c) => playedOf(P, c) > 0) },
    { id: 'brawl_win', cat: 'brawl', n: '初嚐勝利', d: '星鴻快打：贏得一場。', ok: (m) => m.mode === 'brawl' && m.win },
    { id: 'brawl_win10', cat: 'brawl', n: '格鬥好手', d: '星鴻快打：累計獲勝 10 場。', ok: (m, P) => P.stats.brawl.wins >= 10 },
    { id: 'brawl_win50', cat: 'brawl', n: '格鬥大師', d: '星鴻快打：累計獲勝 50 場。', ok: (m, P) => P.stats.brawl.wins >= 50 },
    { id: 'brawl_comeback', cat: 'brawl', n: '絕地反擊', d: '剩下 5% 以下的血量逆轉獲勝。', title: '絕地反擊', ok: (m) => (m.mode === 'brawl' || m.mode === 'story') && m.win && m.hpLeft > 0 && m.hpLeft <= 0.05 },
    { id: 'brawl_flawless', cat: 'brawl', n: '毫髮無傷', d: '星鴻快打：一滴血都沒掉就獲勝。', ok: (m) => m.mode === 'brawl' && m.win && m.dmg === 0 },
    { id: 'brawl_triple_ko', cat: 'brawl', n: '一打三', d: '一場對戰擊倒 3 位對手。', ok: (m) => (m.mode === 'brawl' || m.mode === 'story') && m.kos >= 3 },
    { id: 'brawl_combo10', cat: 'brawl', n: '連擊不停', d: '打出 10 段以上的連擊。', ok: (m) => m.combo >= 10 },
    { id: 'brawl_sp_ko', cat: 'brawl', n: '必殺一擊', d: '用必殺技擊倒對手。', ok: (m) => m.spKo > 0 },
    { id: 'brawl_streak5', cat: 'brawl', n: '五連勝', d: '星鴻快打：連續獲勝 5 場。', ok: (m, P) => P.stats.brawl.best >= 5 },
    { id: 'kart_finish', cat: 'kart', n: '平安抵達', d: '玩命關頭：跑完一場比賽。', ok: (m) => (m.mode === 'kart' || m.story === 'kart') && m.finished },
    { id: 'kart_win', cat: 'kart', n: '第一名', d: '玩命關頭：拿下冠軍。', ok: (m) => m.mode === 'kart' && m.place === 1 },
    { id: 'kart_win10', cat: 'kart', n: '常勝車手', d: '玩命關頭：累計拿下 10 次冠軍。', ok: (m, P) => P.stats.kart.champ >= 10 },
    { id: 'kart_all_tracks', cat: 'kart', n: '彰化車神', d: '所有賽道都拿過第一名。', title: '彰化車神', ok: (m, P) => Q.KART_TRACKS.every((t) => P.stats.kart.tracks[t]) },
    { id: 'kart_drift_boost', cat: 'kart', n: '甩尾達人', d: '一場比賽甩尾 15 次以上並跑完。', ok: (m) => m.finished && m.drifts >= 15 },
    { id: 'kart_no_wall', cat: 'kart', n: '零擦撞', d: '一次都沒撞牆就拿下冠軍。', ok: (m) => m.mode === 'kart' && m.place === 1 && m.walls === 0 },
    { id: 'kart_comeback', cat: 'kart', n: '後來居上', d: '比賽中曾經最後一名，最後拿下冠軍。', ok: (m) => m.mode === 'kart' && m.place === 1 && m.n > 1 && m.worst >= m.n },
    { id: 'pop_win', cat: 'pop', n: '水球新手', d: '星鴻爆爆樂：贏得一場。', ok: (m) => m.mode === 'pop' && m.win },
    { id: 'pop_win10', cat: 'pop', n: '水球高手', d: '星鴻爆爆樂：累計獲勝 10 場。', ok: (m, P) => P.stats.pop.wins >= 10 },
    { id: 'pop_kos3', cat: 'pop', n: '一網打盡', d: '一場爆爆樂擊破 3 次以上。', ok: (m) => m.mode === 'pop' && m.kos >= 3 },
    { id: 'pop_double', cat: 'pop', n: '同歸於盡', d: '爆爆樂：同一顆水球同時困住自己和對手。', title: '同歸於盡', ok: (m) => m.popDouble },
    { id: 'pop_rescue', cat: 'pop', n: '死裡逃生', d: '爆爆樂：被水球困住後脫困。', ok: (m) => m.popEscape },
    { id: 'pop_items10', cat: 'pop', n: '道具收藏家', d: '一場爆爆樂撿到 10 個道具。', ok: (m) => m.items >= 10 },
    { id: 'pop_story_clear', cat: 'pop', n: '雜念全消', d: '劇情爆爆樂：打倒所有雜念與頭目。', ok: story('pop') },
    { id: 'multi_first', cat: 'multi', n: '揪團成功', d: '完成第一場多人對戰。', ok: (m) => m.kind === 'multi' },
    { id: 'multi_win', cat: 'multi', n: '朋友間的勝利', d: '多人對戰中獲勝。', ok: (m) => m.kind === 'multi' && m.win },
    { id: 'multi_10', cat: 'multi', n: '揪團常客', d: '累計完成 10 場多人對戰。', ok: (m, P) => P.stats.multi.games >= 10 },
    { id: 'multi_full_room', cat: 'multi', n: '四人到齊', d: '四位真人一起完成一場線上對戰。', ok: (m) => m.online && m.humans >= 4 },
    { id: 'egg_kai_choice', cat: 'egg', hidden: 1, n: '自己選的喔', d: '被凱哥的「給你選擇」擊倒。', title: '自己選的喔', ok: (m) => m.killedByChoice },
    { id: 'egg_knock', cat: 'egg', hidden: 1, n: '有人在家嗎', d: '劇情第二章：敲門答對。', ok: (m) => m.knock },
    { id: 'egg_peiname', cat: 'egg', hidden: 1, n: '欸～～沛董', d: '用雯雯擊倒沛董。', ok: (m) => m.vsGeng },
    { id: 'egg_night_owl', cat: 'egg', hidden: 1, n: '夜貓子', d: '在凌晨 0 點到 5 點之間完成一場遊戲。', ok: (m) => m.hour >= 0 && m.hour < 5 },
    { id: 'legend', cat: 'story', n: '星鴻傳奇', d: '完成全部非隱藏成就。', title: '星鴻傳奇', ok: (m, P) => Q.ACHV.every((a) => a.hidden || a.id === 'legend' || P.achv[a.id]) },
  ];
  const total = (P) => ['brawl', 'kart', 'pop', 'story'].reduce((s, k) => s + P.stats[k].games, 0);
  Q.KART_TRACKS = [0];   // 目前只有一條賽道（第一章彰化街區・八卦山）；加賽道時補編號，「彰化車神」自動跟著要求
  Q.achvById = Object.fromEntries(Q.ACHV.map((a) => [a.id, a]));
  // 這一場之後新解鎖的成就（已解鎖的不再判定，同一成就不會重複發放）；legend 放最後，吃得到同一場剛解的
  Q.achvCheck = (m, P) => {
    const got = [];
    for (const a of Q.ACHV) {
      if (P.achv[a.id]) continue;
      let ok = false; try { ok = !!a.ok(m, P); } catch (e) { ok = false; }
      if (ok) { P.achv[a.id] = Date.now(); got.push(a.id); }
    }
    return got;
  };
})(window.Q);
