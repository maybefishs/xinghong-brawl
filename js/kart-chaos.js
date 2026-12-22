// kart-chaos.js — 玩命關頭的載具、街頭事件、導演、坐騎盲盒。
// 2026-12-20 起玩命關頭只有一版：大家都從普通卡丁車出發，路上兩排坐騎盲盒，吃到就變山豬、步輪車或神轎（網址 ?car= 只給測試用）。
// 規則依 docs/DESIGN_CHARTER.md。只在房主／本機跑；客戶端只畫快照。劇情章節不呼叫 init，維持經典規則。
window.Q = window.Q || {};
(function (Q) {
  const K = Q.K, DT = Q.DT;

  // 載具：數值是對 Q.KART 的倍率；v＝加速鍵行為（nitro 氮氣、sprint 衝刺、tame 野性／收韁）
  // 極速照 data.js Q.KART 的速度表（卡丁車 8 格）：步輪車 3、山豬 7、神轎 5
  Q.VEHICLES = {
    kart: { n: '普通卡丁車', ic: '🏎️', vmax: 1, acc: 1, turn: 1, offX: 0.55, mass: 1, spinX: 1, v: 'nitro',
      strong: '均衡、有氮氣', weak: '出路面掉速多', counter: '臨檢最容易被攔', road: '長直線' },
    walker: { n: '步輪車', ic: '🦶', vmax: 3 / 8, acc: 1.5, turn: 1.25, offX: 0.85, mass: 0.8, spinX: 0.5, v: 'sprint',
      sta: { max: 100, drain: 15, regen: 30, pant: 2.2, sprint: 35 },
      strong: '起步快、彎道靈活、草地不太掉速、打轉恢復快', weak: '沒有氮氣；踩太快體力掉得兇，用完會喘', counter: '長直線被甩開；山豬撞得飛', road: '連續彎、地下道' },
    boar: { n: '山豬', ic: '🐗', vmax: 7 / 8, acc: 0.8, turn: 0.85, offX: 0.95, mass: 1.8, spinX: 0.8, v: 'tame',
      lure: { r: 14, eat: 0.6, boost: 1.2 }, bolt: { t: 1.2, x: 1.3 },
      strong: '極速高、很重撞不開、野地照跑', weak: '看到肉會被拉走、哨音一響就暴衝', counter: '丟豬肉引開；收韁可不受吸引但變慢', road: '寬路、野地' },
    // 神轎：四個轎班抬著走，比步輪車快、比山豬慢，沒有體力；看到路邊膜拜的信徒就衝過去（方向盤沒用），到了給一點加速
    jiao: { n: '神轎', ic: '🏮', vmax: 5 / 8, acc: 0.95, turn: 0.9, offX: 0.85, mass: 1.5, spinX: 0.7, v: 'none',
      pray: { r: 30, x: 7 / 5, bless: 0.8 },   // 衝向信徒：5 格 → 7 格
      strong: '比步輪車快、沒有體力問題、很重', weak: '看到路邊膜拜的信徒就失控衝過去', counter: '民生地下道前 8+9 攔轎，沒閃過被迫停下', road: '直線' },
  };
  // 事件：warn 預警秒數、ttl 生效後秒數、cd 冷卻、pri 優先、grp 互斥群組、cost 預算
  Q.KEVENTS = {
    sanbao: { n: '三寶騎士', ic: '🛵', warn: 2, ttl: 7, cd: 16, pri: 2, grp: 'road', cost: 1,
      avoid: '看到路邊閃燈就換線或減速', exploit: '近身閃過送一點氮氣／體力；暴衝山豬撞倒他會留下路障', recover: '被撞打轉 1 秒多；摔車的路障 3 秒後消失' },
    food: { n: '肉販掉豬肉', ic: '🚚', warn: 2, ttl: 0.6, cd: 20, pri: 1, grp: 'drop', cost: 1,
      avoid: '從豬肉旁邊開過', exploit: '撿起豬肉當道具，丟在後面引開山豬；山豬吃了會加速', recover: '豬肉 14 秒後消失' },
    police: { n: '警察臨檢', ic: '🚓', warn: 3, ttl: 10, cd: 28, pri: 3, grp: 'road', cost: 1, limit: 60 / 3.6 / Q.KART.vmax, len: 16, stop: 1,   // 限速時速 60
      avoid: '看到限速牌就減速，照限速通過沒事', exploit: '攔人時吹哨，附近山豬受驚暴衝（山豬玩家可以拿來衝刺）', recover: '攔停 1 秒；護身公文可擋' },
    // pri 0：導演不抽，神轎開近民生地下道才出現（step）；六個人排兩排交錯，只攔神轎
    gang: { n: '8+9 攔轎', ic: '💪', warn: 1.5, ttl: 8, cd: 0, pri: 0, grp: 'gang', cost: 0, at: 26, rows: [[-4.5, 0, 4.5], [-6.2, -2.25, 2.25]], gap: 6, r: 1.3, stop: 2,
      avoid: '從人牆的空隙鑽過去', exploit: '其他載具不受影響', recover: '被攔停 2 秒' },
    campaign: { n: '選舉宣傳車', ic: '📣', warn: 2, ttl: 9, cd: 20, pri: 2, grp: 'lane', cost: 1, spd: 5.5, len: 48,
      avoid: '走另一側車道', exploit: '貼尾流 0.8 秒獲得凍蒜加持加速；大聲公會嚇到 25 公尺內山豬暴衝', recover: '擦到只會微彈開不打轉' },
    delivery: { n: '彰化外送員', ic: '🛵', warn: 2, ttl: 7, cd: 18, pri: 2, grp: 'road', cost: 1,
      avoid: '看預警換線閃過待轉車陣', exploit: '近身鑽縫拿氮氣；步輪車經過獲得熱肉圓回滿體力；無敵牛牛／暴衝山豬撞翻會掉 2 份餐點', recover: '擦撞微減速不卡死' },
    firecracker: { n: '進香鞭炮陣', ic: '🧨', warn: 2.5, ttl: 5, cd: 22, pri: 2, grp: 'road', cost: 1, r: 4.4,
      avoid: '預警引信期間繞開紅煙範圍', exploit: '神轎衝進鞭炮陣觸發犁炮無敵加速（可直接衝散 8+9 人牆）；巨響嚇爆 25 公尺內山豬', recover: '一般車踏入微抖減速 0.7 秒後離開' },
    garbage: { n: '垃圾車出沒', ic: '🚛', warn: 2.5, ttl: 10, cd: 24, pri: 2, grp: 'lane', cost: 1, spd: 4.8, len: 48,
      avoid: '避開垃圾車與後方追車阿嬤', exploit: '並排順風得微加速；飛天／AI 代跑輕鬆越過；遇琪琪辣妹狂飆或擦撞會掉紅白塑膠袋軟障礙', recover: '撞到塑膠袋只噴紙屑減速 0.4 秒，3 秒後消失' },
    wedding: { n: '婚紗搶拍團', ic: '📸', warn: 2.2, ttl: 5, cd: 24, pri: 2, grp: 'photo', cost: 1, r: 5.6,
      avoid: '開出路邊取景框即可避開閃光', exploit: '甩尾或騰空／飛天入鏡搶拍成功送氮氣＋頭條小卡；凱哥瞬移進框直接嚇跌攝影師取消閃光', recover: '直開吃閃光僅 0.6 秒短暫白閃' },
  };
  // 混亂版專用道具（不進 Q.KITEMS，經典道具箱抽不到）
  Q.CHAOS_ITEMS = { meat: { n: '豬肉', ic: '🥩', d: '丟在車後，附近的山豬會被吸過去' } };
  // 坐騎盲盒：兩排（目標落在一圈的 at 附近、避開道具箱與不安全路段），每排 lat 三個；吃到換成另一種坐騎，respawn 秒後長回來
  // time：坐騎限時（秒）＝碰到招牌狀況要開的時間＋狀況效果長度＋pad，夾在 min～max；時間到變回自己的卡丁車（狀況進行中等它結束）
  Q.KMOUNT = { at: [0.22, 0.72], lat: [-3.2, 0, 3.2], r: 1.8, respawn: 8, mounts: ['boar', 'walker', 'jiao'], time: { pad: 3, min: 12, max: 24 } };
  // 路邊膜拜的信徒：一圈幾個固定位置（左右輪流，路邊內側），神轎到了就起身離開，respawn 秒後換人回來
  Q.KPRAY = { at: [0.1, 0.36, 0.5, 0.86], lat: 5.6, r: 2.2, respawn: 12 };
  // 導演硬限制（依 1,540m 賽道調優節奏）
  Q.KDIR = { tick: 0.5, quiet: 4.5, gcd: 4.2, live: 3, perLap: 5, perRace: 15, chainDepth: 2, chainPerMin: 4,
    ahead: 26, foodMax: 8, foodTTL: 14, bagMax: 6, bagTTL: 3, stuck: 4, whistle: 25, near: [1.6, 3.8] };

  const cx = (st) => st.cx;
  // mulberry32：狀態存在 st.cx.rs（整數），同種子同順序就同結果
  const rand = (st) => { const c = cx(st); let t = (c.rs = (c.rs + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const log = (st, e) => { const c = cx(st); c.clog.push({ t: +st.t.toFixed(2), ...e }); if (c.clog.length > 64) c.clog.shift(); };
  const fx = (st, k, f, n) => st.events.push({ k, x: Math.round(f.x), y: Math.round(f.y || 0), z: Math.round(f.z), n });
  const HW = () => Q.TRACK.w / 2;

  Q.chaos = {
    rand,
    // 線上相容版本：客戶端在 popReady 回報 chaos: V。快照、事件或大廳欄位改了就加一；房主開混亂版時，沒回報同一版的真人（舊版）不能開局
    // 2：大廳每人選載具（客戶端送 {t:'car'}，舊版不會送）
    // 3：合成一版、大廳不選載具；快照多坐騎盲盒 cx.mb，載具會在比賽中變
    // 4：神轎、路邊信徒 cx.pray、8+9 攔轎事件
    // 5：三座路口、騎士翻車時間與連撞、坡道物理
    // 6：路肩避車彎護欄開口座標、5 種台灣街邊活事件與連鎖、垃圾袋軟障礙 bags
    // 7：彎道內側台灣騎樓紅磚微捷徑（karcade）與八卦山大佛開光金光加持（kbuddha）
    // 8：賽道加長至 ~1,540m 與八大夥伴潮店專屬賽道互動機關（shopZones）
    // 9：台灣四段分區微氣候（雪地黑冰／雷雨積水與落雷／騎樓遮雨／海線順風）、警察守法獎勵、高速蛇行三寶與尾流超車
    V: 9,
    // 八卦山大佛開光週期（每 10 秒一輪：3.5~5.5s 眉心暖光預告，5.5~10s 金光束降臨跳台頂）
    buddhaPhase: (t) => { const m = ((t % 10) + 10) % 10; return m >= 5.5 ? 2 : m >= 3.5 ? 1 : 0; },
    ok: (players) => players.every((p) => !p.slot || p.cpu || p.chaos === Q.chaos.V),
    // 合法載具名：只認字串、Q.VEHICLES 自己的鍵（constructor 等原型鍵、陣列都不算）。選單、大廳、開局共用
    isCar: (k) => typeof k === 'string' && Object.hasOwn(Q.VEHICLES, k),
    // 坐騎盲盒的位置：一圈上的實體位置，每圈都在同一處（跟道具箱一樣）。只看賽道，不看種子
    mountRows() {
      const P = Q.trackPath, M = Q.KMOUNT, far = (s) => Q.TRACK.boxes.every((b) => Math.abs(s - b.at * P.L) > 24);
      return M.at.map((a) => {
        for (let d = 0; d < P.L / 4; d += 4) for (const s of [a * P.L + d, a * P.L - d]) if (this.safe(s, 8) && far(s)) return s;
        return null;
      }).filter((s) => s !== null);
    },
    // 信徒位置：跟坐騎盲盒一樣只看賽道
    prayRows() {
      const P = Q.trackPath, A = Q.KPRAY;
      return A.at.map((a, i) => {
        for (let d = 0; d < P.L / 8; d += 4) for (const s of [a * P.L + d, a * P.L - d]) if (this.safe(s, 4)) { const side = i % 2 ? 1 : -1, p = Q.trackPt(s, side * A.lat); return { s, side, x: p.x, y: p.y, z: p.z, t: 0 }; }
        return null;
      }).filter(Boolean);
    },
    // opt: { seed, car（真人起始載具，預設普通卡丁車）, cars（電腦對手依序輪用，沒給就跟真人一樣） }
    init(st, opt = {}) {
      const seed = (opt.seed >>> 0) || 1;
      const mb = this.mountRows().flatMap((s, row) => Q.KMOUNT.lat.map((lat) => { const p = Q.trackPt(s, lat); return { row, s, x: p.x, y: p.y, z: p.z, t: 0 }; }));
      st.cx = { seed, rs: seed, n: 0, ev: [], food: [], bags: [], bolts: [], clog: [], ccd: {}, caff: {}, next: 0, gcdT: 0, boltNext: 4.0, used: 0, laps: {}, chains: [], mb, pray: this.prayRows(), gl: {},
        cross: Q.TRACK.crossings.map((s, i) => {
          const side = i % 2 ? -1 : 1;
          return { s, side, lat: side * (HW() + 0.8), speed: 0, steps: 0, wait: 0 };
        }) };
      let i = 0;
      for (const f of st.fighters) {
        const want = f.cpu && f.team === 1 && opt.cars ? opt.cars[i++ % opt.cars.length] : opt.car;
        this.ride(f, Q.chaos.isCar(want) ? want : 'kart');
        Object.assign(f, { hold: 0, stk: 0, cprev: 0 });
      }
      if (Q.kpow) Q.kpow.init(st);   // 九人個人技
      return st;
    },
    // 換載具：體力回滿、野性、清掉暴衝與吃東西（攔停、打轉照舊）
    ride(f, car) {
      const V = Q.VEHICLES[car];
      Object.assign(f, { car, sta: V.sta ? V.sta.max : 0, pant: 0, wild: 1, bolt: 0, eat: 0, rush: 0 });
      delete f.boltFrom;
    },
    // 坐騎能騎多久：神轎＝開到下一位信徒的時間＋賜福加速；步輪車＝全力踩到沒體力＋喘＋體力回滿（完整一輪）；山豬＝兩次事件間隔（遇到豬肉、哨音的機會）＋吃東西＋暴衝
    mountTime(st, f, car) {
      const V = Q.VEHICLES[car], T = Q.KMOUNT.time, spd = Q.KART.vmax * V.vmax, L = Q.trackPath.L, here = ((f.prog % L) + L) % L;
      const t = V.pray ? Math.min(...(cx(st).pray || []).map((d) => (d.s - here + L) % L).filter((d) => d > V.pray.r * 0.5), L) / spd + V.pray.bless
        : V.sta ? V.sta.max / V.sta.drain + V.sta.pant + V.sta.max / V.sta.regen
        : V.lure ? Q.KDIR.gcd * 2 + V.lure.eat + V.bolt.t : 0;
      return Math.min(T.max, Math.max(T.min, t + T.pad));
    },
    // 吃到坐騎盲盒：抽一種跟現在不同的坐騎（走局內種子，可重現）
    mount(st, f) {
      const opts = Q.KMOUNT.mounts.filter((k) => k !== f.car), car = opts[Math.floor(rand(st) * opts.length) % opts.length];
      this.ride(f, car); f.mcd = 3; f.mT = this.mountTime(st, f, car);   // 3 秒內不再吃：開過兩個盒子中間不會連變兩次
      fx(st, 'kmount', f, f.slot); log(st, { k: 'mount', id: ++cx(st).n, from: -1, dep: 0, who: f.slot, car });
    },
    // 這一格的載具數值（含喘、暴衝、吃東西、收韁）
    car(st, f) {
      const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart;
      let vmax = V.vmax;
      if (f.pant > 0) vmax *= 0.5;
      if (f.eat > 0) vmax *= 0.3;
      if (f.bolt > 0) vmax *= V.bolt ? V.bolt.x : 1;
      else if (V.v === 'tame' && !f.wild) vmax *= 0.92;
      if (f.rush && V.pray) vmax *= V.pray.x;
      return { vmax, acc: V.acc, turn: V.turn, offX: V.offX, mass: V.mass, spinX: V.spinX, v: V.v };
    },
    // 規則前處理玩家按鍵：暴衝、攔停、吃東西、山豬被食物拉、加速鍵改意義。回傳給經典規則用的按鍵
    input(st, f, raw) {
      const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart, press = raw & ~(f.cprev | 0); f.cprev = raw;
      if (f.hold > 0) return raw & ~(K.U | K.V | K.A);   // 攔停優先：不能踩油門、衝刺、用道具（咖啡）
      let b = raw;
      if (V.v !== 'nitro') {
        b &= ~K.V;
        if (press & K.V) {
          if (V.v === 'sprint' && !(f.pant > 0) && f.sta >= V.sta.sprint) { f.sta -= V.sta.sprint; f.boost = Math.max(f.boost, 1); fx(st, 'kboost', f, f.slot); }
          if (V.v === 'tame') { f.wild = f.wild ? 0 : 1; fx(st, 'ktame', f, f.slot); }
        }
      }
      if (f.bolt > 0) return K.U;   // 暴衝：方向盤沒用、一路往前
      if (V.pray) {   // 神轎看到信徒：油門踩到底、方向自己轉過去（打轉中不算）
        const d = !(f.spin > 0) && this.prayOf(st, f);
        f.rush = d ? 1 : 0;
        if (d) { const a = Math.atan2(Math.sin(Math.atan2(d.x - f.x, d.z - f.z) - f.h), Math.cos(Math.atan2(d.x - f.x, d.z - f.z) - f.h)); return (b & ~(K.L | K.R | K.D)) | K.U | (Math.abs(a) > 0.04 ? (a > 0 ? K.L : K.R) : 0); }
      }
      if (f.eat > 0) b &= ~(K.U | K.V);
      if (V.lure && f.wild && !(f.eat > 0) && !(f.spin > 0)) {   // 打轉中不被肉拉
        const m = this.lureOf(st, f);
        if (m && (Math.round(st.t / DT) % 5) < 3) {   // 約六成時間被肉拉著走，玩家還搶得回來
          const d = Math.atan2(Math.sin(Math.atan2(m.x - f.x, m.z - f.z) - f.h), Math.cos(Math.atan2(m.x - f.x, m.z - f.z) - f.h));
          if (Math.abs(d) > 0.06) b = (b & ~(K.L | K.R)) | (d > 0 ? K.L : K.R);
        }
      }
      return b;
    },
    lureOf(st, f) {
      const V = Q.VEHICLES[f.car]; if (!V || !V.lure) return null;
      let best = null, bd = V.lure.r ** 2;
      for (const m of cx(st).food) {
        if (st.t < (m.arm || 0)) continue;
        const dx = m.x - f.x, dz = m.z - f.z, d = dx * dx + dz * dz;
        if (d < bd && dx * Math.sin(f.h) + dz * Math.cos(f.h) > 0.2 * Math.sqrt(d)) { bd = d; best = m; }
      }
      return best;
    },
    // 前方 r 公尺內、還在跪拜的信徒（最近的那位）
    prayOf(st, f) {
      const V = Q.VEHICLES[f.car]; if (!V || !V.pray) return null;
      let best = null, bd = V.pray.r ** 2;
      for (const d of cx(st).pray || []) {
        if (d.t > 0) continue;
        const dx = d.x - f.x, dz = d.z - f.z, q = dx * dx + dz * dz;
        if (q < bd && dx * Math.sin(f.h) + dz * Math.cos(f.h) > 0.5 * Math.sqrt(q)) { bd = q; best = d; }
      }
      return best;
    },
    throwMeat(st, f) {
      const c = cx(st); if (!c) return;
      c.food.push({ x: f.x - Math.sin(f.h) * 3, y: f.gy, z: f.z - Math.cos(f.h) * 3, t1: st.t + Q.KDIR.foodTTL, src: f.slot, arm: st.t + 0.5 });
      if (c.food.length > Q.KDIR.foodMax) c.food.shift();
      fx(st, 'kmeat', f, f.slot);
    },
    // 連鎖是否還能發生：深度與每分鐘上限
    chainOK(st, dep) {
      const c = cx(st), D = Q.KDIR;
      c.chains = c.chains.filter((t) => st.t - t < 60);
      return dep <= D.chainDepth && c.chains.length < D.chainPerMin;
    },
    chain(st, k, from, dep, who) { cx(st).chains.push(st.t); log(st, { k, id: ++cx(st).n, from, dep, who }); return cx(st).n; },
    // 每格：體力、計時、事件規則、食物、卡住救援、導演
    step(st, inputs) {
      const c = cx(st), D = Q.KDIR, fs = st.fighters;
      for (const f of fs) {
        if (f.gone || f.fin) continue;
        const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart, raw = inputs[f.slot] | 0;
        for (const k of ['pant', 'hold', 'bolt', 'mcd', 'mT']) if (f[k] > 0) f[k] = Math.max(0, f[k] - DT);
        if (f.mT === 0 && f.car !== 'kart' && !f.rush && !(f.bolt > 0) && !(f.eat > 0) && !(f.hold > 0) && !f.fly) {   // 坐騎時間到：變回自己的卡丁車
          delete f.mT; this.ride(f, 'kart'); f.mcd = 3;
          fx(st, 'kmount', f, f.slot); log(st, { k: 'unmount', id: ++c.n, from: -1, dep: 0, who: f.slot });
          continue;
        }
        if (V.pray) {
          for (const d of c.pray || []) if (!(d.t > 0) && (d.x - f.x) ** 2 + (d.z - f.z) ** 2 < Q.KPRAY.r ** 2) {   // 到了信徒面前：起身離開，神轎得到加速
            d.t = Q.KPRAY.respawn; f.rush = 0; f.boost = Math.max(f.boost, V.pray.bless); fx(st, 'kbless', f, f.slot); log(st, { k: 'bless', id: ++c.n, from: -1, dep: 0, who: f.slot });
          }
          this.gangNear(st, f);
        }
        if (f.bolt <= 0 && f.boltFrom !== undefined) delete f.boltFrom;
        if (f.bolt > 0 && f.wall > 0.35) f.bolt = 0;   // 暴衝撞牆就停
        if (f.eat > 0 && (f.eat -= DT) <= 0) { f.eat = 0; f.boost = Math.max(f.boost, V.lure.boost); fx(st, 'keat', f, f.slot); }
        if (V.sta) {   // 步輪車體力：越快踩越累（慢慢踩幾乎不耗），放開回得快；寒流雪區散熱 +20%；用完喘一下
          const on = (raw & K.U) && !(f.spin > 0) && !(f.hold > 0) && f.v > 2, k = Math.min(1, f.v / (Q.KART.vmax * V.vmax)) ** 2;
          const cool = Q.kartWeather?.(f.prog) === 'snow' ? 1.2 : 1;
          if (on && !(f.pant > 0)) f.sta += (V.sta.regen * 0.25 * cool * (1 - k) - V.sta.drain * k) * DT;
          else f.sta += V.sta.regen * cool * DT;
          f.sta = Math.min(V.sta.max, f.sta);
          if (f.sta <= 0) { f.sta = 0; f.pant = V.sta.pant; fx(st, 'kpant', f, f.slot); }
        }
        // 卡住救援：按著油門 4 秒還幾乎不動 → 拖吊回路中央
        f.stk = (raw & K.U) && !(f.spin > 0) && !(f.hold > 0) && !(f.eat > 0) && Math.abs(f.v) < 1 && st.intro <= 0 ? f.stk + DT : 0;
        if (f.stk > D.stuck) {
          const p = Q.trackPt(f.prog, 0);
          Object.assign(f, { x: p.x, z: p.z, y: p.y + Q.rampH(f.prog, 0), gy: p.y + Q.rampH(f.prog, 0), h: p.h, ti: p.i, v: 0, kx: 0, kz: 0, fly: 0, vy: 0, stk: 0, bolt: 0 });
          fx(st, 'ktow', f, f.slot); log(st, { k: 'tow', id: ++c.n, from: -1, dep: 0, who: f.slot });
        }
        // 食物：山豬（野性）吃、其他人撿成道具
        c.food = c.food.filter((m) => {
          if (st.t < (m.arm || 0) || (m.x - f.x) ** 2 + (m.z - f.z) ** 2 > 1.5 ** 2 || Math.abs(f.y - m.y) > 1.5) return true;
          if (V.lure && f.wild) { f.eat = V.lure.eat; fx(st, 'keat', f, f.slot); return false; }
          if (!f.it) { f.it = 'meat'; fx(st, 'kitem', f, f.slot); return false; }
          return true;
        });
        // 風景互動 1：彎道內側台灣騎樓／紅磚廟埕微捷徑（每圈每座騎樓領一次順暢切彎加速＋躲雨，步輪車額外回體力）
        const nNow = Q.trackNear(f.x, f.z, f.ti), lapNow = Q.trackLap(f.prog), localNow = f.prog - (lapNow - 1) * Q.trackPath.L;
        if (Q.inArcade?.(f.prog, nNow.lat) > 0 && Math.abs(nNow.lat) > HW() - 0.15) {
          const aid = lapNow + ':' + (Q.TRACK.arcades || []).findIndex((a) => Math.abs(localNow - a.s) < 100);
          if (f.arcKey !== aid) {
            f.arcKey = aid;
            if (V.sta) f.sta = Math.min(V.sta.max, f.sta + 28);
            f.boost = Math.max(f.boost, 1.1);
            fx(st, 'karcade', f, f.slot); log(st, { k: 'arcade', id: ++c.n, from: -1, dep: 0, who: f.slot });
          }
        }
        // 風景互動 2：八卦山大佛開光金光加持（金光期間從山頂跳台騰空、雯雯飛天或騎神轎經過山頂，每圈領一次大佛保佑加速）
        if (this.buddhaPhase(st.t) === 2 && localNow >= 346 && localNow <= 394 && (f.fly > 0 || f.khov > 0 || f.car === 'jiao') && f.budLap !== lapNow) {
          f.budLap = lapNow;
          f.boost = Math.max(f.boost, 1.45);
          fx(st, 'kbuddha', f, f.slot); log(st, { k: 'buddha', id: ++c.n, from: -1, dep: 0, who: f.slot });
        }
        this.stepShopZones(st, f, localNow, nNow, V);
        this.stepWeatherCar(st, f, localNow, nNow);
        this.stepSlipstream(st, f, nNow);
      }
      this.stepWeatherBolts(st);
      c.food = c.food.filter((m) => st.t < m.t1);
      c.bags = (c.bags || []).filter((b) => {
        if (st.t >= b.t1) return false;
        for (const f of fs) {
          if (f.gone || f.fin || f.fly || f.khov > 0 || f.kinv > 0) continue;
          if ((b.x - f.x) ** 2 + (b.z - f.z) ** 2 < 1.6 ** 2 && Math.abs(f.y - b.y) < 1.6) {
            f.v *= 0.82; f.hold = Math.max(f.hold || 0, 0.4); fx(st, 'ktrash', f, f.slot);
            return false;
          }
        }
        return true;
      });
      for (const d of c.pray || []) if (d.t > 0) d.t = Math.max(0, d.t - DT);
      for (const b of c.mb || []) {   // 坐騎盲盒：長回來之前不能吃；同一格只給最先碰到的那台
        if (b.t > 0) { b.t = Math.max(0, b.t - DT); continue; }
        const f = fs.find((g) => !g.gone && !g.fin && !(g.mcd > 0) && (b.x - g.x) ** 2 + (b.z - g.z) ** 2 < Q.KMOUNT.r ** 2 && Math.abs(g.y - b.y) < 2);
        if (f) { b.t = Q.KMOUNT.respawn; this.mount(st, f); }
      }
      for (const p of c.cross) this.crosswalk(st, p);
      for (const e of c.ev) this[e.k](st, e);
      c.ev = c.ev.filter((e) => st.t < e.t1);
      if (st.t >= c.next) { c.next = st.t + D.tick; this.direct(st); }
    },
    stepSlipstream(st, f, nNow) {
      if (st.intro > 0 || f.v < 12 || f.fly) return;
      const slp = cx(st).slp || (cx(st).slp = {}), k = f.slot;
      if (st.t < (slp[k + 'c'] || 0)) return;
      const hit = st.fighters.some((g) => g !== f && !g.gone && !g.fin && g.prog > f.prog + 3 && g.prog < f.prog + 13 && Math.abs(Q.trackNear(g.x, g.z, g.ti).lat - nNow.lat) < 2.1);
      slp[k] = hit ? (slp[k] || 0) + DT : 0;
      if (slp[k] >= 1.0) { slp[k] = 0; slp[k + 'c'] = st.t + 5; f.boost = Math.max(f.boost, 0.7); fx(st, 'kslipstream', f, f.slot); }
    },
    weatherMod(st, f) {
      const w = Q.kartWeather?.(f.prog);
      if (w === 'snow') return { grip: f.car === 'boar' ? 0.96 : 0.86, vmax: 1 };
      const WZ = w === 'overcast' && Q.TRACK.weatherZones?.overcast, ls = f.prog - (Q.trackLap(f.prog) - 1) * Q.trackPath.L;
      return { grip: 1, vmax: WZ && ls >= WZ.tailwindFrom && ls <= WZ.tailwindTo ? 1.03 : 1 };
    },
    stepWeatherCar(st, f, ls, nNow) {
      const WZ = Q.TRACK.weatherZones, lat = nNow.lat;
      if (!WZ || st.intro > 0 || f.prog >= Q.trackPath.branch || f.fly || f.khov > 0 || f.kinv > 0) return;
      const wcd = cx(st).wcd || (cx(st).wcd = {});
      const hit = (list, key, fn) => {
        for (const p of list || []) if (Math.abs(ls - p.s) <= p.len / 2 && Math.abs(lat - p.lat) <= p.w / 2) {
          if (st.t < (wcd[key] || 0)) break;
          wcd[key] = st.t + 4;
          if (f.ksh > 0) { f.ksh = 0; fx(st, 'kblock', f, f.slot); break; }
          fn(p); break;
        }
      };
      if (ls >= WZ.snow.from && ls < WZ.snow.to && f.car !== 'boar' && !f.dr)
        hit(WZ.snow.icePatches, f.slot + ':ice', (p) => { f.h = Math.atan2(Math.sin(f.h + (lat >= p.lat ? 0.14 : -0.14)), Math.cos(f.h + (lat >= p.lat ? 0.14 : -0.14))); f.slip = Math.max(f.slip || 0, 0.5); fx(st, 'kice', f, f.slot); });
      if (ls >= WZ.storm.from && ls < WZ.storm.to && f.car !== 'jiao' && Math.abs(f.v) > 10 && !(Q.inArcade?.(f.prog, lat) > 0 && Math.abs(lat) > HW() - 0.15))
        hit(WZ.storm.puddles, f.slot + ':pud', () => { f.v *= 0.84; f.slip = Math.max(f.slip || 0, 0.7); fx(st, 'ksplash', f, f.slot); });
    },
    stepWeatherBolts(st) {
      const c = cx(st), WZ = Q.TRACK.weatherZones?.storm; if (!WZ) return;
      c.bolts = c.bolts || [];
      if (st.intro <= 0 && !st.over && st.t >= (c.boltNext || 4) && c.bolts.length < 2) {
        const ins = st.fighters.filter((f) => !f.gone && !f.fin && f.prog < Q.trackPath.branch && Q.kartWeather?.(f.prog) === 'storm');
        c.boltNext = st.t + (ins.length ? 7.5 : 1.5);
        if (ins.length) {
          const tg = ins[Math.floor(rand(st) * ins.length) % ins.length];
          const s = Math.min(Q.trackPath.branch - 20, tg.prog + 22 + rand(st) * 14), lat = (rand(st) - 0.5) * Q.TRACK.w * 0.72, p = Q.trackPt(s, lat);
          c.bolts.push({ id: ++c.n, s, lat, x: p.x, y: p.y, z: p.z, born: st.t, t0: st.t + 1.6, t1: st.t + 2.5, struck: false, hit: [], dep: 0 });
        }
      }
      for (const b of c.bolts) if (!b.struck && st.t >= b.t0) {
        b.struck = true; st.events.push({ k: 'kthunder', x: Math.round(b.x), y: Math.round(b.y), z: Math.round(b.z), n: -1 }); this.scareBoars(st, b);
        for (const f of st.fighters) {
          if (f.gone || f.fin || b.hit.includes(f.slot)) continue;
          const d = Math.hypot(f.x - b.x, f.z - b.z), nl = Q.trackNear(f.x, f.z, f.ti).lat, dry = Q.inArcade?.(f.prog, nl) > 0 && Math.abs(nl) > HW() - 0.15;
          if (d < 3.4 && !dry) {
            b.hit.push(f.slot); if (f.kinv > 0 || f.khov > 0) continue;
            if (f.ksh > 0) { f.ksh = 0; fx(st, 'kblock', f, f.slot); continue; }
            f.v *= 0.65; f.hold = Math.max(f.hold || 0, 0.75); fx(st, 'kzap', f, f.slot);
          } else if (d < 7.2) {
            b.hit.push(f.slot);
            if (f.nb < Q.KART.nitro.max && (Q.VEHICLES[f.car] || Q.VEHICLES.kart).v === 'nitro') { f.n = (f.n || 0) + 0.5; if (f.n >= 1) { f.n -= 1; f.nb++; } }
            f.boost = Math.max(f.boost, 0.7); fx(st, 'kvolt', f, f.slot);
          }
        }
      }
      c.bolts = c.bolts.filter((b) => st.t < b.t1);
    },
    // 八大夥伴潮店專屬賽道互動機關（確定性、不依賴亂數、每車每區冷卻 4 秒；冷卻存於 st.cx.szcd 避免污染快照）
    stepShopZones(st, f, localNow, nNow, V) {
      const zones = Q.TRACK.shopZones;
      if (!zones || !zones.length || st.intro > 0 || f.prog >= Q.trackPath.branch) return;
      const lat = nNow.lat, KC = Q.KART, NI = KC.nitro, c = cx(st);
      const cd = c.szcd || (c.szcd = {});
      for (const z of zones) {
        if (Math.abs(localNow - z.s) > z.len / 2) continue;
        if (z.side !== 0 && Math.sign(lat) !== z.side && Math.abs(lat) > 2.2) continue;
        const key = f.slot + ':' + z.id;
        const onCd = st.t < (cd[key] || 0);
        if (z.id === 'ai') {
          // 持續效果：RGB 導引軌溫和對齊車道切線並每秒充 +0.45 氮氣
          const ang = Math.atan2(Math.sin(Math.atan2(nNow.fx, nNow.fz) - f.h), Math.cos(Math.atan2(nNow.fx, nNow.fz) - f.h));
          f.h = Math.atan2(Math.sin(f.h + ang * Math.min(1, 2.2 * DT)), Math.cos(f.h + ang * Math.min(1, 2.2 * DT)));
          if (f.nb < NI.max && (!V || V.v === 'nitro')) {
            f.n += 0.45 * DT;
            if (f.n >= 1) { f.n -= 1; f.nb++; }
          }
          if (!onCd) { cd[key] = st.t + 4; fx(st, 'kshop_ai', f, f.slot); }
          continue;
        }
        if (z.id === 'tofu') {
          // 內彎糖水區：直壓微減速，但甩尾（f.dr）切過秒滿甩尾火光！
          if (f.dr) {
            if (!onCd) {
              f.dc = Math.max(f.dc || 0, KC.driftCharge);
              f.boost = Math.max(f.boost, 0.55);
              cd[key] = st.t + 4;
              fx(st, 'kshop_tofu', f, f.slot);
            }
          } else if (f.v > 4 && !f.fly && !(f.kinv > 0)) {
            f.v = Math.max(4, f.v - 3.2 * DT);
          }
          continue;
        }
        if (onCd) continue;
        if (z.id === 'fortune') {
          // 每 6 秒輪替左右吉門：lat 符號符合 luckySide 即為金吉門
          const luckySide = Math.floor(st.t / 6) % 2 === 0 ? -1 : 1;
          if ((lat >= 0 ? 1 : -1) === luckySide) {
            if (f.nb < NI.max && (!V || V.v === 'nitro')) {
              f.n += 0.6;
              if (f.n >= 1) { f.n -= 1; f.nb++; }
            }
            if (!f.it) f.it = Math.floor(st.t) % 2 === 0 ? 'coffee' : 'shield';
            cd[key] = st.t + 4;
            fx(st, 'kshop_fortune', f, f.slot);
          }
        } else if (z.id === 'steam') {
          if (V.sta) { f.sta = V.sta.max; f.pant = 0; }
          f.boost = Math.max(f.boost, f.car === 'boar' ? 1.1 : 0.55);
          cd[key] = st.t + 4;
          fx(st, 'kshop_steam', f, f.slot);
        } else if (z.id === 'express') {
          if (f.v >= 19.4) { // >= 70 km/h
            f.boost = Math.max(f.boost, 0.85);
            cd[key] = st.t + 4;
            fx(st, 'kshop_express', f, f.slot);
          }
        } else if (z.id === 'pub') {
          if (!f.fly) {
            f.fly = 1;
            f.vy = Math.max(f.vy || 0, 6.2);
          }
          f.boost = Math.max(f.boost, 0.7);
          cd[key] = st.t + 4;
          fx(st, 'kshop_pub', f, f.slot);
        } else if (z.id === 'wrap') {
          f.blind = 0; f.slip = 0;
          if (f.km < 0) { f.km = 0; f.kmT = 0; f.kmk = ''; }   // 凶籤／補件章／電到的降速一起洗掉
          if (f.fate < 0) f.fate = 0;
          f.boost = Math.max(f.boost, 1.0);
          cd[key] = st.t + 4;
          fx(st, 'kshop_wrap', f, f.slot);
        } else if (z.id === 'bass') {
          f.boost = Math.max(f.boost, 1.2);
          cd[key] = st.t + 4;
          fx(st, 'kshop_bass', f, f.slot);
        }
      }
    },
    // 就近對齊開放的護欄避車彎／巷口（避免警察、三寶、貨車卡在護欄上）
    bayFor(s, side) {
      const L = Q.trackPath.L, ls = ((s % L) + L) % L, list = Q.TRACK.bays || [];
      let best = null, bestD = 32;
      for (const b of list) {
        const d = Math.abs(ls - b.s);
        if (d < bestD) { bestD = d; best = b; }
      }
      return best ? { s: s + (best.s - ls), side: best.side, bay: true } : { s, side, bay: false };
    },
    // 導演：開場安靜期、全域冷卻、同時數量、每圈與整局預算 → 選最久沒被影響的車 → 依優先加權抽事件 → 放到他前方
    direct(st) {
      const c = cx(st), D = Q.KDIR, t = st.t;
      if (st.intro > 0 || t < D.quiet || t < c.gcdT || st.over) return;
      if (c.ev.filter((e) => e.dep === 0).length >= D.live || c.used >= D.perRace) return;
      const lead = st.fighters.reduce((a, f) => (f.gone || f.fin ? a : Math.max(a, f.prog)), -1e9), lap = Q.trackLap(lead);
      if ((c.laps[lap] || 0) >= D.perLap) return;
      const can = st.fighters.filter((f) => !f.gone && !f.fin).sort((a, b) => (a.cpu - b.cpu) || ((c.caff[a.slot] ?? -1) - (c.caff[b.slot] ?? -1)) || a.slot - b.slot);
      for (const f of can) {
        const kinds = Object.entries(Q.KEVENTS).filter(([k, E]) => E.pri > 0 && t >= (c.ccd[k] || 0) && !c.ev.some((e) => Q.KEVENTS[e.k].grp === E.grp));
        if (!kinds.length) return;
        let r = rand(st) * kinds.reduce((a, [, E]) => a + E.pri, 0), pick = kinds[0];
        for (const kv of kinds) if ((r -= kv[1].pri) < 0) { pick = kv; break; }
        const [k, E] = pick;
        let s = f.prog + Math.max(D.ahead, Math.max(0, f.v) * (E.warn + 0.5) + 10);
        let side = rand(st) < 0.5 ? -1 : 1;
        const align = this.bayFor(s, side);
        if (align.bay && align.s > f.prog + 14 && this.safe(align.s, (E.len || 10) + 6)) { s = align.s; side = align.side; }
        const local = s - (Q.trackLap(s) - 1) * Q.trackPath.L;
        if (!this.safe(s, (E.len || 10) + 6) || c.cross.some(p => local < p.s + 16 && local + (E.len || 0) > p.s - 16)) continue;
        // 依事件類型決定相對路肩橫向位置：全部避開 ±8.0m 護欄線
        const latOff = k === 'police' ? HW() - 1.35
          : k === 'food' ? HW() - 0.15
          : k === 'campaign' ? HW() - 0.55
          : k === 'garbage' ? HW() - 0.65
          : k === 'delivery' ? HW() + 0.55
          : k === 'wedding' ? HW() + 0.45
          : k === 'firecracker' ? 2.2
          : HW() + 0.7;
        const p = Q.trackPt(s, side * latOff);
        const e = { id: ++c.n, k, s, lat: side * latOff, x: p.x, y: p.y, z: p.z, h: p.h, born: t, t0: t + E.warn, t1: t + E.warn + E.ttl, dep: 0, from: -1, who: f.slot, side, pass: [] };
        if (k === 'sanbao') { e.speed = 8.4; e.weave = 1; }
        if (k === 'delivery') e.speed = 4.6;
        c.ev.push(e); c.ccd[k] = t + E.cd; c.gcdT = t + D.gcd; c.used++; c.laps[lap] = (c.laps[lap] || 0) + 1; c.caff[f.slot] = t;
        log(st, { k, id: e.id, from: -1, dep: 0, who: f.slot });
        return;
      }
    },
    // 神轎開到民生地下道前 60～110 公尺：這一圈還沒出現過就在地下道口前 at 公尺排人牆（每圈最多一次，誰先到算誰的）
    gangNear(st, f) {
      const c = cx(st), E = Q.KEVENTS.gang, L = Q.trackPath.L, lap = Q.trackLap(f.prog), here = f.prog - (lap - 1) * L, s0 = Q.kartUnder.s0;
      if (here < s0 - 110 || here > s0 - 60 || c.gl[lap] || st.intro > 0) return;
      c.gl[lap] = 1;
      const s = (lap - 1) * L + s0 - E.at, flip = rand(st) < 0.5 ? -1 : 1, p = Q.trackPt(s, 0);
      const men = E.rows.flatMap((row, r) => row.map((lat) => { const q = Q.trackPt(s + r * E.gap, lat * flip); return { lat: lat * flip, r, x: q.x, y: q.y, z: q.z }; }));
      const e = { id: ++c.n, k: 'gang', s, lat: 0, x: p.x, y: p.y, z: p.z, h: p.h, born: st.t, t0: st.t + E.warn, t1: st.t + E.warn + E.ttl, dep: 0, from: -1, who: f.slot, side: 1, pass: [], men };
      c.ev.push(e); log(st, { k: 'gang', id: e.id, from: -1, dep: 0, who: f.slot });
    },
    // 只放在一般街道：避開起點、地下道、跳台、辦公室支線與終點
    safe(s, len) {
      const P = Q.trackPath, U = Q.kartUnder;
      if (s < 20 || s + len > P.branch - 20) return false;
      for (let d = -6; d <= len + 6; d += 4) {
        const q = s + d, local = q - (Q.trackLap(q) - 1) * P.L;
        if (Q.kartZone(q) !== 'street' || U.under(q, 12)) return false;
        if (Q.TRACK.ramps.some((r) => Math.abs(local - r.at * P.L) < 14)) return false;
      }
      return true;
    },
    // ===== 各事件規則（預警期間只顯示，不影響任何車）=====
    // 同一個實體路口供三圈共用。靠近才起步，過街途中即使車離開也會走完。
    crosswalk(st, p) {
      const edge = HW() + 0.8;
      if (p.fellAt != null) {
        if (st.t - p.fellAt < 3) return;
        p.side = -p.side; p.lat = p.side * edge; p.wait = st.t + 1;
        delete p.fellAt; delete p.hitBy; return;
      }
      if (st.t < p.wait) return;
      let near = Infinity;
      for (const f of st.fighters) {
        if (f.gone || f.fin) continue;
        const ahead = p.s - (f.prog - (Q.trackLap(f.prog) - 1) * Q.trackPath.L);
        if (ahead >= -2) near = Math.min(near, ahead);
      }
      if (!p.speed && near > 76) return;
      p.speed = near < 26 || p.speed > 2 ? 4.8 : 1.4;
      p.steps += p.speed * DT;
      p.lat -= p.side * p.speed * DT;
      if (p.lat * p.side <= -edge) {
        p.side *= -1; p.lat = edge * p.side; p.speed = 0; p.wait = st.t + 1.6;
        return;
      }
      const a = Q.trackPt(p.s, p.lat);
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0 || Math.abs(f.y - a.y) > 1.6 || Math.hypot(f.x - a.x, f.z - a.z) > Q.KART.r + 0.48) continue;
        p.hitBy = f.slot; p.fellAt = st.t; p.speed = 0;
        if (!(f.kinv > 0)) Object.assign(f, { v: 0, kx: 0, kz: 0, boost: 0, bolt: 0, rush: 0, dc: 0, dr: 0, stopUntil: st.t + 1.2 });
        fx(st, 'kwall', f, f.slot);
        break;
      }
    },
    // 翻車當下只波及緊鄰車，之後車輛直接碰到倒車才會受影響，每車最多一次。
    pileup(st, e, first) {
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0 || e.hit.includes(f.slot) || Math.abs(f.y - e.y) > 1.6) continue;
        const a = first || e, dx = f.x - a.x, dz = f.z - a.z, dist = Math.hypot(dx, dz);
        if (dist > (first ? Q.KART.r * 2 + 0.6 : 1.6)) continue;
        e.hit.push(f.slot);
        const block = f.ksh > 0;
        Q.kHit(st, f);
        if (!block && dist) { f.kx += 5 * dx / dist; f.kz += 5 * dz / dist; }
      }
    },
    sanbao(st, e) {
      if (st.t < e.t0) return;
      const W = HW() + 0.75, R = 1.5;
      if (e.down) return this.pileup(st, e);
      // s 固定，僅改道路法向座標（導演生成 e.weave=1 時高速斜切並 S 型蛇行猶豫擺動）
      const latSpd = e.weave ? (e.speed || 8.4) * (1 + 0.55 * Math.sin((st.t - e.t0) * 9.5)) : (e.speed || 3.2);
      e.lat -= e.side * latSpd * DT;
      if (e.weave) e.s += 5.2 * DT;
      const p = Q.trackPt(e.s, e.lat); e.x = p.x; e.y = p.y; e.z = p.z;
      if (Math.abs(e.lat) > W && Math.sign(e.lat) === -e.side) { e.t1 = st.t; return; }
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0 || Math.abs(f.y - e.y) > 2) continue;   // 飛天特斯拉從頭上飛過
        const d = Math.hypot(f.x - e.x, f.z - e.z);
        if (d < R) {
          Object.assign(e, { down: true, fellAt: st.t, hitBy: f.slot, hit: [f.slot], t1: st.t + 3 });
          if (f.bolt > 0 && f.boltFrom !== undefined && this.chainOK(st, f.boltDep + 1)) {
            e.dep = f.boltDep + 1; this.chain(st, 'fall', f.boltFrom, e.dep, f.slot);
          } else {
            Q.kHit(st, f);
            log(st, { k: 'fall', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
          }
          fx(st, 'kfall', e, f.slot);
          return this.pileup(st, e, f);
        }
        if (d < Q.KDIR.near[1] && d > Q.KDIR.near[0] && !e.pass.includes(f.slot)) {   // 驚險閃過：給一點獎勵
          e.pass.push(f.slot);
          const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart;
          if (V.v === 'nitro') { f.n = (f.n || 0) + 0.5; if (f.n >= 1 && f.nb < Q.KART.nitro.max) { f.n -= 1; f.nb++; } f.n = Math.min(f.n, 0.99); }
          else if (V.sta) f.sta = Math.min(V.sta.max, f.sta + 30);
          else f.boost = Math.max(f.boost, 0.6);
          fx(st, 'kclose', f, f.slot);
        }
      }
    },
    food(st, e) {
      if (st.t < e.t0 || e.drop) return;
      e.drop = true;
      for (let i = 0; i < 3; i++) {
        const p = Q.trackPt(e.s + i * 4, (i - 1) * 3);
        cx(st).food.push({ x: p.x, y: p.y, z: p.z, t1: st.t + Q.KDIR.foodTTL, src: -1, ev: e.id });
      }
      while (cx(st).food.length > Q.KDIR.foodMax) cx(st).food.shift();
      st.events.push({ k: 'kmeat', x: Math.round(e.x), y: Math.round(e.y), z: Math.round(e.z), n: -1 });
    },
    gang(st, e) {   // 人牆：只攔神轎，撞到任何一位就被迫停下（每場人牆一台車只攔一次）
      if (st.t < e.t0) return;
      const E = Q.KEVENTS.gang;
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.car !== 'jiao' || f.kinv > 0 || e.pass.includes(f.slot) || Math.abs(f.prog - e.s) > E.gap + 4) continue;
        if (!e.men.some((m) => (m.x - f.x) ** 2 + (m.z - f.z) ** 2 < E.r ** 2 && Math.abs(f.y - m.y) < 2)) continue;
        e.pass.push(f.slot);
        f.v = Math.min(f.v, 2); f.hold = E.stop; f.boost = 0; f.rush = 0; fx(st, 'kgang', f, f.slot);
        log(st, { k: 'block', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
      }
    },
    police(st, e) {
      if (st.t < e.t0) return;
      const E = Q.KEVENTS.police, lim = E.limit * Q.KART.vmax;
      for (const f of st.fighters) {
        if (f.gone || f.fin || e.pass.includes(f.slot) || f.prog < e.s - 2 || f.prog > e.s + E.len) continue;
        e.pass.push(f.slot);
        if (f.v <= lim) { if (f.v >= 8) { f.boost = Math.max(f.boost, 0.55); fx(st, 'kcop_ok', f, f.slot); } continue; }
        if (f.kinv > 0) continue;   // 酒駕無敵：警察也攔不住
        if (f.ksh > 0) { f.ksh = 0; fx(st, 'kblock', f, f.slot); continue; }
        f.v = Math.min(f.v, 3); f.hold = E.stop; f.boost = 0; f.bolt = 0; fx(st, 'kcop', f, f.slot);
        log(st, { k: 'stop', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
        for (const b of st.fighters) {   // 連鎖：哨音驚動附近山豬
          const V = Q.VEHICLES[b.car];
          if (b === f || !V || !V.bolt || b.gone || b.fin || b.bolt > 0 || Math.hypot(b.x - f.x, b.z - f.z) > Q.KDIR.whistle || !this.chainOK(st, e.dep + 1)) continue;
          b.bolt = V.bolt.t * (b.wild ? 1 : 0.5); b.boltDep = e.dep + 1;
          b.boltFrom = this.chain(st, 'bolt', e.id, b.boltDep, b.slot); fx(st, 'kbolt', b, b.slot);
        }
      }
    },
    // 噪音連鎖共用（宣傳車大聲公、鞭炮巨響 → 驚動 25 公尺內山豬暴衝）
    scareBoars(st, e) {
      for (const b of st.fighters) {
        const V = Q.VEHICLES[b.car];
        if (!V || !V.bolt || b.gone || b.fin || b.bolt > 0 || Math.hypot(b.x - e.x, b.z - e.z) > Q.KDIR.whistle || !this.chainOK(st, e.dep + 1)) continue;
        b.bolt = V.bolt.t * (b.wild ? 1 : 0.5); b.boltDep = e.dep + 1;
        b.boltFrom = this.chain(st, 'bolt', e.id, b.boltDep, b.slot); fx(st, 'kbolt', b, b.slot);
      }
    },
    campaign(st, e) {
      if (st.t < e.t0) return;
      const E = Q.KEVENTS.campaign;
      e.s += E.spd * DT;
      const p = Q.trackPt(e.s, e.lat); e.x = p.x; e.y = p.y; e.z = p.z; e.h = p.h;
      this.scareBoars(st, e);
      e.draft = e.draft || {};
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0) continue;
        const d = Math.hypot(f.x - e.x, f.z - e.z);
        if (d < 2.1 && Math.abs(f.y - e.y) < 1.8) { f.v *= 0.9; f.kx += (f.x - e.x) * 1.5; f.kz += (f.z - e.z) * 1.5; }
        if (d < 10 && f.prog <= e.s + 2 && f.prog >= e.s - 12 && !e.pass.includes(f.slot)) {
          e.draft[f.slot] = (e.draft[f.slot] || 0) + DT;
          if (e.draft[f.slot] >= 0.8) {
            e.pass.push(f.slot);
            f.boost = Math.max(f.boost, 1.4);
            fx(st, 'kvote', f, f.slot); log(st, { k: 'vote', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
          }
        }
      }
    },
    delivery(st, e) {
      if (st.t < e.t0) return;
      const W = HW() + 0.7;
      if (e.down) return this.pileup(st, e);
      e.lat -= e.side * (e.speed || 4.6) * DT;
      const p = Q.trackPt(e.s, e.lat); e.x = p.x; e.y = p.y; e.z = p.z;
      if (Math.abs(e.lat) > W && Math.sign(e.lat) === -e.side) { e.t1 = st.t; return; }
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0 || Math.abs(f.y - e.y) > 2) continue;
        const d = Math.hypot(f.x - e.x, f.z - e.z);
        const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart;
        if (V.sta && d < 4.5 && !e.pass.includes('bao' + f.slot)) {   // 步輪車經過：外送員遞肉圓回滿體力
          e.pass.push('bao' + f.slot); f.sta = V.sta.max; f.pant = 0; fx(st, 'kbao', f, f.slot);
          log(st, { k: 'bao', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
        }
        if (d < 1.65) {
          if (f.kinv > 0 || f.bolt > 0) {   // 無敵牛牛／暴衝山豬撞翻外送員：掉 2 份餐點引偏後方山豬
            Object.assign(e, { down: true, fellAt: st.t, hitBy: f.slot, hit: [f.slot], t1: st.t + 2.6 });
            if (this.chainOK(st, e.dep + 1)) {
              for (let i = 0; i < 2; i++) {
                const fp = Q.trackPt(e.s + (i ? 2.5 : -2.5), (i ? 1.5 : -1.5));
                cx(st).food.push({ x: fp.x, y: fp.y, z: fp.z, t1: st.t + Q.KDIR.foodTTL, src: -1, ev: e.id });
              }
              while (cx(st).food.length > Q.KDIR.foodMax) cx(st).food.shift();
              this.chain(st, 'drop', e.id, e.dep + 1, f.slot);
              fx(st, 'kmeat', e, f.slot);
            }
            return;
          }
          if (!e.pass.includes('hit' + f.slot)) {
            e.pass.push('hit' + f.slot); f.v *= 0.78; f.hold = Math.max(f.hold || 0, 0.5); fx(st, 'kbump', f, f.slot);
          }
        } else if (d < Q.KDIR.near[1] && d > Q.KDIR.near[0] && !e.pass.includes(f.slot)) {
          e.pass.push(f.slot);
          if (V.v === 'nitro') { f.n = (f.n || 0) + 0.5; if (f.n >= 1 && f.nb < Q.KART.nitro.max) { f.n -= 1; f.nb++; } f.n = Math.min(f.n, 0.99); }
          else f.boost = Math.max(f.boost, 0.6);
          fx(st, 'kclose', f, f.slot);
        }
      }
    },
    firecracker(st, e) {
      if (st.t < e.t0) return;
      const E = Q.KEVENTS.firecracker;
      if (!e.boom) { e.boom = true; this.scareBoars(st, e); }
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0 || e.pass.includes(f.slot)) continue;
        if (Math.hypot(f.x - e.x, f.z - e.z) > E.r || Math.abs(f.y - e.y) > 2) continue;
        e.pass.push(f.slot);
        if (f.car === 'jiao') {   // 神轎犁炮：無敵＋加速，可直接衝散 8+9 人牆
          f.kinv = Math.max(f.kinv || 0, 2.5); f.boost = Math.max(f.boost, 2.0);
          fx(st, 'kcrack', f, f.slot); log(st, { k: 'crack', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
        } else if (!(f.kinv > 0)) {
          f.v *= 0.72; f.hold = Math.max(f.hold || 0, 0.7); fx(st, 'kbump', f, f.slot);
        }
      }
    },
    garbage(st, e) {
      if (st.t < e.t0) return;
      const E = Q.KEVENTS.garbage;
      e.s += E.spd * DT;
      const p = Q.trackPt(e.s, e.lat); e.x = p.x; e.y = p.y; e.z = p.z; e.h = p.h;
      const qiNear = st.fighters.some((f) => !f.gone && !f.fin && Q.CHARS[f.c]?.id === 'qi' && f.ksa > 0 && Math.hypot(f.x - e.x, f.z - e.z) < 28);
      if (qiNear && !e.dropped && this.chainOK(st, e.dep + 1)) {
        e.dropped = true;
        const bp = Q.trackPt(e.s - 5, e.lat * 0.45);
        cx(st).bags.push({ x: bp.x, y: bp.y, z: bp.z, t1: st.t + Q.KDIR.bagTTL });
        while (cx(st).bags.length > Q.KDIR.bagMax) cx(st).bags.shift();
        this.chain(st, 'bag', e.id, e.dep + 1, -1); fx(st, 'ktrash', { x: bp.x, y: bp.y, z: bp.z }, -1);
      }
      for (const f of st.fighters) {
        if (f.gone || f.fin || f.fly || f.khov > 0) continue;
        const d = Math.hypot(f.x - e.x, f.z - e.z);
        if (d < 8 && Math.abs(f.prog - e.s) < 6 && !e.pass.includes(f.slot)) {
          e.pass.push(f.slot); f.boost = Math.max(f.boost, 0.8); fx(st, 'ktrash', f, f.slot);
        }
        if (d < 2.3 && !e.dropped && this.chainOK(st, e.dep + 1)) {
          e.dropped = true;
          const bp = Q.trackPt(e.s - 5, e.lat * 0.35);
          cx(st).bags.push({ x: bp.x, y: bp.y, z: bp.z, t1: st.t + Q.KDIR.bagTTL });
          while (cx(st).bags.length > Q.KDIR.bagMax) cx(st).bags.shift();
          this.chain(st, 'bag', e.id, e.dep + 1, f.slot); fx(st, 'ktrash', { x: bp.x, y: bp.y, z: bp.z }, f.slot);
        }
      }
    },
    wedding(st, e) {
      if (st.t < e.t0 || e.snapped) return;
      const E = Q.KEVENTS.wedding, fp = Q.trackPt(e.s, e.side * 1.5);
      for (const f of st.fighters) {
        if (f.gone || f.fin) continue;
        const d = Math.hypot(f.x - fp.x, f.z - fp.z);
        if (d > E.r) continue;
        if (Q.CHARS[f.c]?.id === 'kai' && f.ksa > 0) {   // 凱哥瞬移進鏡頭：嚇跌攝影師取消閃光
          e.snapped = true; e.t1 = st.t + 1.2; e.canceled = 1;
          fx(st, 'kphoto_cancel', f, f.slot); log(st, { k: 'photo_cancel', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
          return;
        }
        if (f.dr || f.fly || f.khov > 0) {   // 甩尾／騰空／飛天搶拍頭條！
          e.snapped = true; e.t1 = st.t + 1.5; e.star = f.slot;
          const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart;
          if (V.v === 'nitro') { f.n = (f.n || 0) + 0.7; if (f.n >= 1 && f.nb < Q.KART.nitro.max) { f.n -= 1; f.nb++; } f.n = Math.min(f.n, 0.99); }
          f.boost = Math.max(f.boost, 1.3);
          fx(st, 'kphoto', f, f.slot); log(st, { k: 'photo', id: ++cx(st).n, from: e.id, dep: e.dep, who: f.slot });
          return;
        }
        if (!e.pass.includes(f.slot)) {
          e.pass.push(f.slot);
          if (!(f.kinv > 0)) f.blind = Math.max(f.blind || 0, 0.6);
          fx(st, 'kflash', f, f.slot);
        }
      }
    },
    // 電腦用同一套看得到的資訊應對：減速過臨檢、閃三寶、步輪車省體力、山豬一直野性
    ai(st, f, m, bits) {
      const V = Q.VEHICLES[f.car] || Q.VEHICLES.kart, c = cx(st);
      for (const e of c.ev) {
        const ahead = e.s - f.prog;
        if (e.k === 'police' && ahead > -2 && ahead < 30 + f.v && st.t > e.t0 - 1.5 && !e.pass.includes(f.slot) && f.v > Q.KEVENTS.police.limit * Q.KART.vmax - 1.5) bits = (bits & ~(K.U | K.V)) | K.D;
        if (e.k === 'gang' && f.car === 'jiao' && ahead > -2 && ahead < 40) {   // 電腦神轎：往人牆最近的空隙鑽
          const me = Q.trackNear(f.x, f.z, f.ti).lat, row = e.men.filter((m) => m.r === (ahead > Q.KEVENTS.gang.gap / 2 ? 0 : 1)).map((m) => m.lat).sort((a, b) => a - b);
          const gaps = row.slice(1).map((v, j) => (v + row[j]) / 2).concat([row[0] - 2.4, row[row.length - 1] + 2.4]).filter((g) => Math.abs(g) < HW() - 0.6);
          const g = gaps.reduce((a, v) => (Math.abs(v - me) < Math.abs(a - me) ? v : a), gaps[0] ?? 0);
          if (Math.abs(g - me) > 0.4) bits = (bits & ~(K.L | K.R)) | (g > me ? K.L : K.R);   // K.R 往 lat 小的那邊（同三寶閃避）
        }
        if ((e.k === 'sanbao' || e.k === 'delivery') && ahead > 0 && ahead < 22 && st.t > e.t0 - 1) {
          const me = Q.trackNear(f.x, f.z, f.ti).lat, away = e.lat > me ? K.R : K.L;   // 往騎士的另一邊閃
          if (Math.abs(e.lat - me) < 4) bits = (bits & ~(K.L | K.R)) | away;
        }
        if (e.k === 'firecracker' && f.car !== 'jiao' && ahead > 0 && ahead < 20 && st.t > e.t0 - 1) {
          const me = Q.trackNear(f.x, f.z, f.ti).lat;
          if (Math.abs(e.lat - me) < Q.KEVENTS.firecracker.r) bits = (bits & ~(K.L | K.R)) | (e.lat > me ? K.R : K.L);
        }
      }
      for (const p of c.cross) {
        const d = p.s - (f.prog - (Q.trackLap(f.prog) - 1) * Q.trackPath.L);
        if (!p.speed || d < 1 || d > 16 || f.v < 3) continue;
        const lane = Q.trackNear(f.x, f.z, f.ti).lat, target = p.lat - p.side * p.speed * d / f.v;
        if (Math.abs(target - lane) < 2 && Math.abs(lane) < HW() - 2)
          bits = (bits & ~(K.L | K.R)) | (target > lane ? K.R : K.L);
      }
      if (V.sta) {
        if (f.sta < 12) m.rest = true; else if (f.sta > 45) m.rest = false;
        if (m.rest) bits &= ~K.U;
        if (f.sta > 80 && (bits & K.U) && f.v > 12) bits |= K.V;
      }
      if (V.v === 'tame') bits = (bits & ~K.V) | (f.wild ? 0 : K.V);   // 電腦山豬一直保持野性
      return bits;
    },
  };
})(window.Q);
