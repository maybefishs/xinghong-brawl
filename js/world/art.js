// Town-only pixel compositor. Art never sets an item's cost, effects or collision.
(function (Q) {
  'use strict';
  const V = Q.WORLD_V1;
  const SIZE = 32, VERSION = 1, CACHE_LIMIT = 256;
  const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const HEX = /^#[a-f0-9]{6}$/;
  const accents = [
    ['#144c60', '#168f97', '#39d6c4', '#a1ffe0'],
    ['#414073', '#5465b5', '#71aff2', '#c5efff'],
    ['#762e43', '#b74151', '#ff7958', '#ffdb83'],
    ['#523270', '#8956ba', '#d98ae1', '#ffe0e2'],
    ['#2c573d', '#569443', '#a4cf51', '#efff9b']
  ];
  // Each category's first base preserves v1 default plan(def, category) compatibility.
  const sockets = {
    tool:     { survey: [20, 11, 'glass'], visit: [15, 17, 'dial'], both: [21, 20, 'dial'], timber: [16, 13, 'foliage'] },
    weapon:   { wand: [20, 11, 'charm'], blade: [13, 18, 'hilt'] },
    building: { shop: [16, 11, 'roof'], temple: [16, 12, 'eave'], booth: [16, 11, 'canopy'] },
    furniture:{ chest: [16, 13, 'lid'], table: [16, 15, 'tabletop'], lantern_post: [16, 11, 'fixture'] },
    vehicle:  { tram: [16, 10, 'top'], bus: [16, 9, 'bus_top'], scooter: [19, 13, 'helm'] },
    person:   { hiker: [16, 9, 'hat'], vendor: [16, 9, 'headgear'], artisan: [16, 9, 'craft_hat'] },
    monster:  { jelly: [16, 10, 'crest'], crab: [16, 12, 'armor'] }
  };
  const fits = {
    glass: ['lens'], dial: ['rose'], foliage: ['leaf', 'sprout'],
    charm: ['star', 'moon'], hilt: ['guard', 'tassel'],
    roof: ['tile', 'gable'], eave: ['swallowtail', 'glazed'], canopy: ['awning', 'lanterns'],
    lid: ['oak', 'gilt'], tabletop: ['teapot', 'bowl'], fixture: ['red_lantern', 'sign'],
    top: ['rack', 'pantograph'], bus_top: ['route_box', 'ac_unit'], helm: ['windshield', 'cargo'],
    hat: ['cap', 'scarf'], headgear: ['chef_hat', 'headband'], craft_hat: ['straw_hat', 'goggles'],
    crest: ['buds', 'flower'], armor: ['claw', 'shell']
  };
  const categories = Object.freeze(Object.keys(sockets));

  // Hash only immutable, public design data. A draft has no server id or timestamps.
  function plan(d, category = 'tool', opts) {
    if (!categories.includes(category) || !d || typeof d.name !== 'string' ||
        !d.name || d.name.length > V.maxName * 2 || !V.intents.includes(d.intent) ||
        (d.version !== undefined && d.version !== V.version)) return null;
    const { wood, stone } = d.cost || {};
    if (!integer(wood, 1, V.maxBudget) || !integer(stone, 1, V.maxBudget) ||
        wood + stone > V.maxBudget || d.budget !== wood + stone) return null;
    const base = opts && opts.base !== undefined
      ? opts.base
      : (category === 'tool' ? d.intent : Object.keys(sockets[category])[0]);
    if (typeof base !== 'string' || !Object.hasOwn(sockets[category], base)) return null;
    if (category === 'tool' && base !== d.intent) return null;
    const [, , joint] = sockets[category][base];
    const choices = fits[joint];
    let seed = 2166136261;
    for (const ch of [category, base, d.name, wood, stone].join('/'))
      seed = Math.imul(seed ^ ch.codePointAt(0), 16777619) >>> 0;
    const part = opts && opts.part !== undefined ? opts.part : choices[seed % choices.length];
    if (typeof part !== 'string' || !choices.includes(part)) return null;
    const material = wood >= stone ? 'wood' : 'stone';
    return Object.freeze({ v: VERSION, category, base, part, material, seed });
  }
  function compatible(p) {
    if (!p || p.v !== VERSION || !categories.includes(p.category) ||
        !integer(p.seed, 0, 0xffffffff) || !V.materials.includes(p.material) ||
        typeof p.base !== 'string' || !Object.hasOwn(sockets[p.category], p.base)) return false;
    return fits[sockets[p.category][p.base][2]].includes(p.part);
  }
  function colors(p) {
    const [deep, mid, bright, shine] = accents[(p.seed >>> 5) % accents.length];
    const wood = p.material === 'wood';
    return {
      k: '#251e30', b: '#533344', r: '#914b32', o: '#c87438', g: '#f6b94c', y: '#ffe299', w: '#fff7dd',
      v: '#433754', s: '#57546b', z: '#9ea1b2', t: '#dae2db', f: '#f4b67d', n: '#87433f',
      D: deep, M: mid, H: bright, L: shine, a: wood ? '#653731' : '#424157',
      m: String(V.materialTraits[p.material].color).toLowerCase(), h: wood ? '#e5a258' : '#afbdc3', l: wood ? '#ffd989' : '#e4edf1',
      e: '#165650', i: '#268962', j: '#83c94c', u: '#d7ee78'
    };
  }

  // Bounded LRU cache storing deduplicated scanline spans and FNV-1a content hashes.
  const cache = new Map();
  let cacheHits = 0, cacheMisses = 0;
  const cacheKey = (p, frame) => [p.v, p.category, p.base, p.part, p.material, p.seed, frame].join('|');
  const cacheStats = () => Object.freeze({ size: cache.size, limit: CACHE_LIMIT, hits: cacheHits, misses: cacheMisses });
  function clearCache() { cache.clear(); cacheHits = 0; cacheMisses = 0; }

  // Rasterize a plan+frame into a 32x32 grid, compress to horizontal spans, and compute content hash.
  function compile(p, frame) {
    const grid = new Array(SIZE * SIZE).fill(null);
    const ink = colors(p);
    let outOfBounds = 0, paletteOk = true;
    const rect = (x, y, w, h, key) => {
      const hex = ink[key];
      if (!hex || !HEX.test(hex)) { paletteOk = false; return; }
      if (![x, y, w, h].every(Number.isSafeInteger) || w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > SIZE || y + h > SIZE) {
        outOfBounds++;
        return;
      }
      for (let row = y; row < y + h; row++) grid.fill(hex, row * SIZE + x, row * SIZE + x + w);
    };
    const dot = (x, y, key) => rect(x, y, 1, 1, key);
    function stamp(x, y, rows) {
      for (let j = 0; j < rows.length; j++) {
        const row = rows[j];
        for (let a = 0; a < row.length;) {
          const key = row[a];
          let end = a + 1;
          while (row[end] === key) end++;
          if (key !== '.') rect(x + a, y + j, end - a, 1, key);
          a = end;
        }
      }
    }
    function disc(x, y, radius, key) {
      for (let i = -radius; i <= radius; i++) {
        const half = Math.floor(Math.sqrt(radius * (radius + 1) - i * i));
        rect(x - half, y + i, 2 * half + 1, 1, key);
      }
    }
    const twinkle = (x, y) => {
      if (frame === 3) return;
      if (frame !== 1) {
        rect(x - 1, y, 3, 1, 'g');
        rect(x, y - 1, 1, 3, 'y');
      }
      dot(x, y, 'w');
    };
    const [x, y] = sockets[p.category][p.base];
    const bob = +(frame === 1 || frame === 2);
    const step = frame % 2;
    const band = p.seed >>> 9 & 3;
    const brass = (cx, cy, r) => {
      disc(cx, cy, r, 'k'); disc(cx, cy, r - 1, 'a');
      disc(cx, cy - 1, r - 2, 'h'); disc(cx, cy - 2, r - 3, 'l');
      disc(cx, cy, r - 3, 'r'); disc(cx, cy, r - 4, 'k');
    };
    const eyes = (x0, y0) => {
      for (const dx of [-4, 3]) {
        rect(x0 + dx, y0 + +(frame === 3), 2, frame === 3 ? 1 : 3, 'k');
        if (frame !== 3) dot(x0 + dx, y0, 'w');
      }
    };
    // Lower layers. All attachments are positioned from the selected socket.
    switch (p.base) {
      case 'wand':
      case 'survey':
        // Complete a whole diagonal layer before insetting. Otherwise every
        // subsequent outline paints over the preceding segment's highlight.
        for (const [offset, size, shade] of [[0,6,'k'], [1,4,'a'], [1,3,'m'], [1,1,'l']]) {
          for (let i = 0; i < 15; i++)
            rect(2 + i + offset, 24 - i + offset, size, size, shade);
        }
        for (const d of [0, 7 + band]) stamp(3 + d, 23 - d, ['.kk...', 'kygk..', '.kgok.', '..kokk', '...kk.']);
        twinkle(6, 11 - bob); twinkle(23, 24 - frame);
        break;
      case 'blade':
        // Diagonal forged blade with metallic sheen and wood/stone grip.
        for (const [offset, size, shade] of [[0,7,'k'], [1,5,'s'], [1,3,'z'], [1,2,'t']]) {
          for (let i = 0; i < 13; i++)
            rect(12 + i + offset, 15 - i + offset, size, size, shade);
        }
        for (const [offset, size, shade] of [[0,5,'k'], [1,3,'a'], [1,2,'m'], [1,1,'h']]) {
          for (let i = 0; i < 7; i++)
            rect(4 + i + offset, 23 - i + offset, size, size, shade);
        }
        rect(16 + frame * 2, 12 - frame * 2, 2, 2, 'w');
        twinkle(26, 5 + bob);
        break;
      case 'visit':
        brass(x, 6, 5); disc(x, 6, 2, 'k'); disc(x, 6, 1, 'g');
        brass(x, y, 12);
        twinkle(27, 6 + bob); twinkle(3, 23 - frame);
        break;
      case 'both':
        stamp(2, 3, [
          '........kkk........kkk...', '......kkwwkk.....kkyykk..', '....kkwwttyykk.kkwyyoak..',
          '..kkwwttyoyyykkwyyyooak..', 'kkwwtttyoyyyyykwyyoooak..', 'kwyyyyyoyyjjiykwooooohk..',
          'kwyjjiioyjeiiykyojioohk..', 'kwjjeiioyjiiyykyojjiohk..', 'kwiieyyooyyyyykyyyjiohk..',
          'kwyyyyyoyyyyyykyooyoohk..', 'kwyMMMyoynnnyykyyoyoohk..', 'kwyHMMMyyynyMMMyyyoohhk..',
          'kwyyHMMMyyyMMMyyyoyoohk..', 'kwyyyyyMMMMMyykyooyoohk..', 'kwyyyyyooMMMyykyyyyoohk..',
          'kwyjiiyoyyyMMMyyyyyyohk..', 'kwyijjyoyyyyMMMyyyyyohk..', 'kwyiyyyoyyyyyyMMyyyyohk..',
          'kwyyyyyoyyyyyykyooyoohk..', 'kwyyykkkoyyyyykyookkkk...', 'kyykk...kkyyyykykk.......',
          'kkk.......kkkykk.........', '.............kk..........'
        ]);
        twinkle(28, 5 + bob);
        break;
      case 'timber':
        brass(x, 20, 10);
        for (let r = 6; r > 0; r -= 2) { disc(x, 20, r, 'm'); disc(x, 20, r - 1, 'l'); }
        stamp(12, 17, ['..kkk...', '..kik.kk', '..kijjik', '..kiek..', '..kik...', '..kek...']);
        twinkle(4, 16 - frame); twinkle(26, 23 - bob);
        break;
      case 'shop':
        rect(4, 10, 24, 19, 'k'); rect(5, 11, 22, 16, 'm');
        rect(6, 14, 20, 12, 'y'); rect(6, 14, 20, 2, 'o');
        for (const dx of [7, 19]) {
          rect(dx, 17, 6, 8, 'a'); rect(dx + 1, 18, 4, 5, 'D');
          rect(dx + 1, 19, 4, 2, 'H'); rect(dx + 2, 18, 1, 5, 'M');
        }
        rect(13, 16, 6, 12, 'k'); rect(14, 17, 4, 10, 'a'); dot(17, 22, 'g');
        rect(12, 27, 8, 2, 'z'); rect(11, 29, 10, 1, 'k');
        for (const dx of [4, 24]) stamp(dx, 13 + bob, ['.kk.', 'knnk', 'kfgk', 'krnk', '.kk.', '.g..']);
        break;
      case 'temple':
        // Traditional Changhua red-brick temple hall with twin pillars and incense burner.
        rect(4, 12, 24, 17, 'k'); rect(5, 13, 22, 14, 'r');
        rect(6, 14, 20, 12, 'o'); rect(8, 15, 16, 11, 'a');
        for (const dx of [6, 23]) { rect(dx, 13, 3, 14, 'k'); rect(dx + 1, 13, 1, 14, 'r'); dot(dx + 1, 15, 'g'); }
        rect(12, 13, 8, 4, 'k'); rect(13, 14, 6, 2, 'g'); dot(15, 14, 'w');
        rect(12, 19, 8, 8, 'k'); rect(13, 20, 6, 7, 'b');
        rect(14, 22, 4, 3, 'g'); rect(15, 22, 2, 1, 'y');
        dot(15 + step, 20 - bob, 'w'); dot(16 - step, 19 - bob, 't');
        rect(3, 27, 26, 2, 'z'); rect(2, 29, 28, 1, 'k');
        break;
      case 'booth':
        // Taiwanese night-market stall cart with counter, steaming pot and wheels.
        rect(4, 12, 24, 15, 'k'); rect(5, 13, 22, 12, 'm');
        rect(5, 13, 22, 2, 'h'); rect(6, 18, 20, 7, 'a');
        rect(7, 19, 18, 5, 'M'); rect(8, 20, 16, 2, 'H');
        rect(8, 14, 6, 3, 'k'); rect(9, 15, 4, 2, 'z');
        rect(18, 14, 6, 3, 'k'); rect(19, 15, 4, 2, 'w');
        dot(10 + step, 12 - bob, 't'); dot(20 - step, 12 - bob, 'y');
        for (const dx of [9, 22]) { disc(dx, 27, 3, 'k'); disc(dx, 27, 2, 's'); dot(dx + step - 1, 27, 'l'); }
        break;
      case 'chest':
        rect(3, 12, 26, 15, 'k'); rect(4, 13, 24, 12, 'a');
        for (const dy of [15, 20]) {
          rect(4, dy, 24, 4, 'm'); rect(4, dy, 24, 1, 'h'); rect(5 + band, dy + 2, 5, 1, 'a');
        }
        for (const dx of [6, 23]) {
          rect(dx, 13, 3, 12, 'k'); rect(dx + 1, 13, 2, 12, 'M');
          dot(dx + 1, 23, 'y'); rect(dx - 1, 27, 4, 1, 'k');
        }
        break;
      case 'table':
        // Taiwanese wooden snack table with sturdy legs and apron.
        rect(4, 15, 24, 5, 'k'); rect(5, 16, 22, 3, 'm'); rect(5, 16, 22, 1, 'h');
        rect(6, 19, 20, 2, 'a');
        for (const dx of [6, 23]) { rect(dx, 20, 3, 9, 'k'); rect(dx + 1, 20, 1, 8, 'm'); }
        rect(9, 24, 14, 2, 'k'); rect(9, 24, 14, 1, 'a');
        break;
      case 'lantern_post':
        // Retro streetlamp / signboard post on stone base.
        rect(9, 25, 14, 5, 'k'); rect(10, 26, 12, 3, 'z'); rect(11, 26, 10, 1, 't');
        rect(14, 11, 4, 15, 'k'); rect(15, 11, 2, 15, 'a'); rect(15, 12, 1, 13, 'm');
        rect(12, 10, 8, 2, 'k'); rect(13, 10, 6, 1, 'h');
        break;
      case 'tram':
        rect(2, 9, 28, 16, 'k'); rect(3, 10, 26, 14, 'M');
        rect(3, 12, 26, 9, 'w'); rect(4, 13, 24, 6, 'D');
        for (const dx of [4, 10, 16, 22]) stamp(dx, 13, ['ztttz','tzzzH','zzHHM','zHHMM','HHMMM','MMMMD']);
        for (const dx of [8, 23]) {
          disc(dx, 25, 3, 'k'); disc(dx, 25, 2, 's'); disc(dx, 25, 1, 'l'); dot(dx + bob, 24, 'w');
        }
        rect(3, 21, 26, 1, 'H'); rect(26, 20, 3, 2, frame === 2 ? 'w' : 'g');
        break;
      case 'bus':
        // Changhua regional bus with cream roof, colored stripe, windows and wheels.
        rect(2, 10, 28, 15, 'k'); rect(3, 11, 26, 5, 'w'); rect(3, 16, 26, 8, 'M');
        rect(3, 18, 26, 2, 'H'); rect(3, 21, 26, 2, 'D');
        for (const dx of [4, 10, 16, 22]) { rect(dx, 12, 5, 5, 'k'); rect(dx + 1, 13, 3, 3, 'L'); dot(dx + 1, 13, 'w'); }
        rect(26, 19, 3, 3, frame === 2 ? 'w' : 'y'); rect(3, 19, 2, 3, 'r');
        for (const dx of [8, 23]) {
          disc(dx, 25, 3, 'k'); disc(dx, 25, 2, 's'); disc(dx, 25, 1, 'z'); dot(dx + bob, 24, 'w');
        }
        break;
      case 'scooter':
        // Classic Taiwanese scooter side profile with seat, footboard and headlight.
        for (const dx of [9, 23]) {
          disc(dx, 24, 4, 'k'); disc(dx, 24, 3, 's'); disc(dx, 24, 1, 'z'); dot(dx + step - 1, 23, 'w');
        }
        rect(6, 17, 18, 6, 'k'); rect(7, 18, 16, 4, 'M'); rect(7, 18, 16, 1, 'H');
        rect(8, 15, 9, 3, 'k'); rect(9, 16, 7, 2, 'a'); rect(9, 16, 6, 1, 'm');
        rect(19, 13, 5, 9, 'k'); rect(20, 14, 3, 7, 'M'); rect(21, 14, 2, 5, 'H');
        rect(23, 14, 3, 3, 'k'); rect(24, 15, 2, 2, frame === 2 ? 'w' : 'y');
        rect(13, 22, 7, 2, 't');
        break;
      case 'hiker':
        for (const dx of [10, 17]) stamp(dx, 24, ['kDDkk','kMMMk','kDDkk','kaaaak','kkkkkk']);
        rect(6, 17, 20, 8, 'k'); rect(7, 18, 18, 6, 'm');
        rect(9, 17, 14, 9, 'k'); rect(10, 18, 12, 7, 'M');
        rect(11, 19, 9, 4, 'H'); rect(15, 19, 1, 6, 'D');
        for (const dx of [7, 22]) rect(dx, 22, 3, 2, 'f');
        disc(x, 12, 8, 'k'); disc(x, 12, 7, 'a'); rect(9, 11, 14, 6, 'f'); rect(11, 17, 10, 2, 'f');
        rect(13, 19, 6, 1, 'y'); eyes(x, 13); rect(15, 17, 2, 1, 'n');
        break;
      case 'vendor':
        // Friendly night-market stall vendor with white apron and spatula.
        for (const dx of [10, 17]) rect(dx, 25, 5, 4, 'k');
        rect(8, 17, 16, 9, 'k'); rect(9, 18, 14, 7, 'M');
        rect(11, 19, 10, 6, 'w'); rect(12, 20, 8, 1, 'H');
        rect(6, 20, 3, 3, 'f'); rect(23, 19 - bob, 3, 3, 'f');
        rect(24, 14 - bob, 2, 6, 'z'); rect(23, 13 - bob, 4, 2, 't');
        disc(x, 12, 8, 'k'); disc(x, 12, 7, 'a'); rect(9, 11, 14, 6, 'f'); rect(11, 17, 10, 2, 'f');
        eyes(x, 13); rect(14, 17, 4, 1, 'n');
        break;
      case 'artisan':
        // Lukang traditional craftsman with work vest and wooden mallet.
        for (const dx of [10, 17]) rect(dx, 25, 5, 4, 'k');
        rect(8, 17, 16, 9, 'k'); rect(9, 18, 14, 7, 'a');
        rect(12, 18, 8, 7, 'm'); rect(14, 18, 4, 7, 'y');
        rect(6, 21, 3, 2, 'f'); rect(23, 20 - bob, 3, 2, 'f');
        rect(24, 15 - bob, 2, 6, 'm'); rect(22, 14 - bob, 6, 3, 'k'); rect(23, 15 - bob, 4, 1, 'h');
        disc(x, 12, 8, 'k'); disc(x, 12, 7, 'b'); rect(9, 11, 14, 6, 'f'); rect(11, 17, 10, 2, 'f');
        eyes(x, 13); rect(15, 17, 2, 1, 'n');
        break;
      case 'jelly':
        disc(x, 17 + bob, 11, 'k'); disc(x, 17 + bob, 10, 'D');
        disc(x - 1, 16 + bob, 9, 'M'); disc(x - 2, 15 + bob, 7, 'H');
        for (const dx of [8, 16, 24]) {
          disc(dx, 24, 4, 'k'); disc(dx, 23, 3, 'D'); disc(dx - 1, 22, 2, 'M');
        }
        rect(10, 12 + bob, 3, 2, 'L'); eyes(x, 16 + bob); rect(15, 20 + bob, 3, 1, 'k');
        break;
      case 'crab':
        // Shengang coastal fiddler crab with scuttling legs and stalk eyes.
        for (const dx of [5, 8, 22, 25]) {
          const lift = ((dx + step) % 2);
          rect(dx, 22 - lift, 2, 5, 'k'); rect(dx, 23 - lift, 1, 3, 'r');
        }
        disc(x, 19 + bob, 8, 'k'); disc(x, 19 + bob, 7, 'D');
        disc(x, 18 + bob, 6, 'M'); rect(11, 15 + bob, 10, 3, 'H');
        for (const dx of [12, 19]) {
          rect(dx, 10 + bob, 2, 4, 'k'); dot(dx, 10 + bob, 'w'); dot(dx + 1, 11 + bob, 'k');
        }
        rect(14, 21 + bob, 4, 1, 'k');
        break;
    }
    switch (p.part) {
      case 'lens':
        brass(x, y, 10); disc(x, y, 6, 'D'); disc(x - 1, y - 1, 5, 'M');
        stamp(x - 5, y - 5, [
          '...LLHH..', '..LwwwHH.', '.LwwHHHHH', 'LwwHHHMMM', 'LwHHHMMMM',
          'HHHHMMMMM', 'HHHMMMMMD', '.HMMMMDLL', '..MMMMLL.'
        ]);
        dot(x + 3 - frame, y + 2, 'w');
        break;
      case 'rose':
        if (p.base === 'both') brass(x, y, 9);
        disc(x, y, p.base === 'both' ? 5 : 8, 'D');
        if (p.base === 'visit') {
          disc(x, y, 7, 'M');
          for (const i of [-5, 5]) for (const j of [-5, 5]) dot(x + i, y + j, 'L');
          rect(x - 7, y, 15, 1, 'H'); rect(x, y - 7, 1, 15, 'H');
        }
        stamp(x - 4, y - 4, ['........w','......wyw','.....wyg.','...kwyg..','...kyk...','..Ltkk...','.Lzt.....','Lzt......','t........']);
        dot(x, y, 'w'); twinkle(x + 6, y - 6 - bob);
        break;
      case 'leaf':
      case 'sprout':
        stamp(x - 9, y - 11, [
          '.................kk','............kkkkkek','.........kkkjuuuiek',
          '.......kkjuuuujjiik','......kjuuuujjeiiek','.....kjjuujjjeiijek',
          '....kjjuujjjeiijiek','....kjuujjjeiijiiek','....kjujjjejjjjiek.',
          '....kjjjjeiijiiiek.','....kjjjeiijiiiek..','.....kieiiiiiiek...','......keeeeekk.....',
          '.......kekkk.......','.......kek.........'
        ]);
        if (p.part === 'sprout') stamp(x - 12, y - 7, ['kkk......','kukk.....','kjjukk...','.kjjikk..','..kjiikk.','...keeekk','.....kkkk']);
        dot(x + 3 - frame, y - 7, 'w');
        break;
      case 'star':
        stamp(x - 9, y - 10, [
          '........kkk........','........kwk........','.......kwygk.......','.......kwygk.......',
          '......kwyyggk......','.....kkwyyggkk.....','kkkkkwyyygggggkkkkk','kwyyyyyyLLHggggggok',
          '.kwyyggLHHHMggggok.','..kwyggHHHMMgggok..','...kyggHMMMDggok...','....kggMMDDggok....',
          '....kggggggggok....','....kyggggggook....','...kygggkkgggook...','...kygkk..kkgook...',
          '..kykk......kkook..','..kk..........kkk..'
        ]);
        break;
      case 'moon':
        stamp(x - 9, y - 9, [
          '......kkkkkk....','....kkwyygkk....','...kwyygkk......','..kwyygk........','.kwyygk.........',
          '.kwyygk.........','kwyyggk.........','kwyyggk.........','kwyygok.........','kwyggook........',
          '.kygggookk....kk','.kyyggggooooookk','..kygggggggggok.','...kyggggggook..','....kkgooookk...',
          '......kkkkk.....'
        ]); disc(x + 3, y - 3, 3, 'k'); disc(x + 3, y - 3, 2, 'H'); dot(x + 2, y - 4, 'w');
        break;
      case 'guard':
        // Ornate brass crossguard: draw full outline pass first, then gold highlight pass.
        for (let i = -4; i <= 4; i++) rect(x + i - 1, y + i - 1, 4, 4, 'k');
        for (let i = -4; i <= 4; i++) rect(x + i, y + i, 2, 2, 'g');
        for (let i = -3; i <= 3; i++) dot(x + i, y + i, 'y');
        dot(x, y, 'H'); dot(x - 1, y - 1, 'w');
        break;
      case 'tassel':
        // Compact brass collar + swaying red martial tassel hung from the pommel.
        for (let i = -2; i <= 2; i++) rect(x + i - 1, y + i - 1, 3, 3, 'k');
        for (let i = -2; i <= 2; i++) rect(x + i, y + i, 2, 2, 'g');
        rect(x - 8, y + 6, 5, 6, 'k'); rect(x - 7, y + 7, 3, 4, 'r');
        rect(x - 7 + step, y + 9, 3, 2, 'o'); dot(x - 6 + step, y + 10, 'y');
        break;
      case 'tile':
      case 'gable':
        for (let i = 0; i < 9; i++) {
          const width = p.part === 'tile' ? 6 + i : 1 + Math.floor(i * 1.6);
          rect(x - width, y - 8 + i, width * 2, 1, 'k');
          if (i) rect(x - width + 1, y - 8 + i, width * 2 - 2, 1, i % 3 ? 'M' : 'D');
          if (i > 1) rect(x - width + 1, y - 8 + i, width - 1, 1, i % 3 ? 'H' : 'M');
        }
        rect(2, y, 28, 2, 'k'); rect(3, y, 26, 1, 'h');
        for (let i = 4; i < 29; i += 4) dot(i, y, 'y');
        break;
      case 'swallowtail':
      case 'glazed': {
        const c1 = p.part === 'glazed' ? 'D' : 'r', c2 = p.part === 'glazed' ? 'H' : 'o', c3 = p.part === 'glazed' ? 'L' : 'g';
        for (let i = 0; i < 7; i++) {
          const w = 7 + i;
          rect(x - w, y - 6 + i, w * 2, 1, 'k');
          if (i) rect(x - w + 1, y - 6 + i, w * 2 - 2, 1, i % 2 ? c2 : c1);
        }
        // Curved upturned Minnan swallowtail ridge tips
        rect(2, y - 2, 4, 3, 'k'); rect(3, y - 1, 3, 1, c3);
        rect(26, y - 2, 4, 3, 'k'); rect(26, y - 1, 3, 1, c3);
        rect(x - 7, y - 7, 14, 2, 'k'); rect(x - 6, y - 7, 12, 1, c3);
        dot(x - 1, y - 8, 'g'); dot(x, y - 8, 'y');
        twinkle(x + 8, y - 5 - bob);
        break;
      }
      case 'awning':
      case 'lanterns':
        rect(2, y - 5, 28, 7, 'k');
        for (let sx = 3; sx < 29; sx += 4) {
          const stripe = ((sx - 3) / 4) % 2 === 0;
          rect(sx, y - 4, Math.min(4, 29 - sx), 5, stripe ? 'r' : 'w');
          if (stripe) rect(sx, y - 4, Math.min(4, 29 - sx), 2, 'o');
        }
        if (p.part === 'lanterns') {
          for (const lx of [6, 14, 22]) {
            rect(lx, y + 1, 4, 4, 'k'); rect(lx + 1, y + 2, 2, 2, frame % 2 ? 'y' : 'g');
            dot(lx + 1, y + 2, 'w');
          }
        }
        break;
      case 'oak':
      case 'gilt':
        rect(x - 13, y - 6, 26, 8, 'k'); rect(x - 12, y - 7, 24, 6, 'k');
        rect(x - 12, y - 5, 24, 5, 'm'); rect(x - 11, y - 6, 22, 2, 'h');
        for (const dx of [-10, 7]) {
          rect(x + dx, y - 6, 3, 6, p.part === 'gilt' ? 'g' : 'M');
          rect(x + dx, y - 6, 2, 2, p.part === 'gilt' ? 'y' : 'L');
        }
        stamp(x - 3, y - 1, ['.kkkkk.','kyyyggk','kykkkgk','kgkkkok','kgokook','.koook.','..kkk..']);
        twinkle(x + 8, y - 7 - bob);
        break;
      case 'teapot':
        // Clay oolong teapot + steaming teacup on wooden tabletop.
        disc(x - 3, y - 3, 4, 'k'); disc(x - 3, y - 3, 3, 'r'); rect(x - 5, y - 5, 3, 2, 'o');
        rect(x - 4, y - 8, 3, 2, 'k'); dot(x - 3, y - 8, 'g');
        rect(x + 1, y - 5, 2, 2, 'k'); rect(x + 4, y - 3, 4, 4, 'k'); rect(x + 5, y - 2, 2, 2, 'w');
        dot(x - 3 + step, y - 10 - bob, 't'); dot(x + 5, y - 5 - bob, 't');
        break;
      case 'bowl':
        // Steaming Changhua snack bowl + chopsticks.
        rect(x - 6, y - 4, 12, 5, 'k'); rect(x - 5, y - 3, 10, 3, 'M'); rect(x - 4, y - 2, 8, 1, 'H');
        rect(x - 5, y - 6, 10, 2, 'w'); rect(x - 3, y - 6, 6, 2, 'g');
        rect(x + 1, y - 8, 6, 1, 'a'); rect(x + 2, y - 7, 5, 1, 'h');
        dot(x - 2 + step, y - 8 - bob, 't'); dot(x + 1 - step, y - 9 - bob, 't');
        break;
      case 'red_lantern':
        // Glowing hanging festive red lantern.
        rect(x - 5, y - 8, 10, 9, 'k'); rect(x - 4, y - 7, 8, 7, 'r');
        rect(x - 3, y - 6, 6, 5, 'o'); rect(x - 2, y - 5, 4, 3, frame % 2 ? 'y' : 'g');
        rect(x - 3, y - 9, 6, 2, 'k'); rect(x - 2, y - 9, 4, 1, 'g');
        rect(x - 1 + step, y + 1, 2, 3, 'g');
        twinkle(x + 7, y - 6 - bob);
        break;
      case 'sign':
        // Traditional Changhua wooden directional signboard.
        rect(x - 10, y - 5, 20, 7, 'k'); rect(x - 9, y - 4, 18, 5, 'm');
        rect(x - 8, y - 3, 16, 1, 'h'); rect(x - 7, y - 1, 10, 1, 'a');
        dot(x + 6, y - 2, frame % 2 ? 'y' : 'g');
        break;
      case 'rack':
        rect(x - 10, y - 3, 20, 3, 'k');
        for (const dx of [-8, -2, 4]) {
          rect(x + dx, y - 5, 4, 4, 'a'); rect(x + dx, y - 5, 4, 2, 'h');
        }
        break;
      case 'pantograph':
        stamp(x - 6, y - 8, ['..kkkkkkkkk..','.....ksk.....','....ks.sk....','...ks...sk...','....ks.sk....','.....ksk.....','..kkkkkkkkk..','.kszzzzzzzsk.']);
        twinkle(x + 4, y - 7 + bob);
        break;
      case 'route_box':
        // Illuminated bus roof route sign box.
        rect(x - 7, y - 4, 14, 5, 'k'); rect(x - 6, y - 3, 12, 3, 'D');
        rect(x - 5, y - 2, 10, 1, frame % 2 ? 'y' : 'g');
        dot(x - 4, y - 2, 'w');
        break;
      case 'ac_unit':
        // Bus rooftop AC pod with twin vents.
        rect(x - 9, y - 3, 18, 4, 'k'); rect(x - 8, y - 2, 16, 2, 't');
        rect(x - 6, y - 2, 4, 1, 'z'); rect(x + 2, y - 2, 4, 1, 'z');
        dot(x - 5 + step, y - 1, 's');
        break;
      case 'windshield':
        // Clear scooter front windshield + gleaming chrome mirror.
        rect(x, y - 6, 5, 7, 'k'); rect(x + 1, y - 5, 3, 5, 'H'); rect(x + 1, y - 5, 2, 3, 'L');
        dot(x + 2, y - 4 + bob, 'w');
        break;
      case 'cargo':
        // Rear delivery box mounted behind scooter seat.
        rect(x - 15, y - 4, 10, 8, 'k'); rect(x - 14, y - 3, 8, 6, 'm');
        rect(x - 14, y - 3, 8, 2, 'h'); rect(x - 13, y, 6, 1, frame % 2 ? 'y' : 'g');
        break;
      case 'cap':
      case 'scarf':
        for (let row = 0; row <= 6; row++) {
          const span = Math.min(7, 2 + row);
          rect(x - span, y - 6 + row, span * 2, 1, 'k');
          if (row) rect(x - span + 1, y - 6 + row, span * 2 - 2, 1, 'M');
        }
        rect(x - 7, y, 14, 3, 'H'); rect(x - 7, y + 2, 14, 1, 'D');
        if (p.part === 'cap') {
          rect(x - 9, y + 1, 18, 2, 'k'); rect(x - 8, y + 1, 16, 1, 'm'); rect(x - 6, y + 1, 11, 1, 'l');
        } else stamp(x + 6, y - 3, ['..kkk.', '.kHLk.', 'kMHk..', 'kDMHkk', '.kkkkk']);
        rect(x - 4, y - 4 + bob, 3, 1, 'L');
        break;
      case 'chef_hat':
        rect(x - 6, y - 6, 12, 6, 'k'); rect(x - 5, y - 5, 10, 4, 'w');
        rect(x - 7, y - 4, 14, 3, 'w'); rect(x - 6, y - 1, 12, 2, 't');
        dot(x - 3, y - 4 + bob, 'L');
        break;
      case 'headband':
        rect(x - 8, y - 1, 16, 3, 'k'); rect(x - 7, y, 14, 1, 'w');
        rect(x - 2, y, 4, 1, 'r');
        rect(x + 7, y + bob, 3, 3, 'k'); rect(x + 8, y + 1 + bob, 2, 1, 'w');
        break;
      case 'straw_hat':
        // Conical Taiwanese woven bamboo hat (斗笠).
        for (let i = 0; i < 6; i++) {
          const w = 2 + i * 2;
          rect(x - w, y - 5 + i, w * 2, 1, 'k');
          if (i) rect(x - w + 1, y - 5 + i, w * 2 - 2, 1, i % 2 ? 'g' : 'h');
        }
        rect(x - 11, y, 22, 2, 'k'); rect(x - 10, y, 20, 1, 'y');
        break;
      case 'goggles':
        rect(x - 7, y - 1, 14, 4, 'k'); rect(x - 6, y, 5, 2, 'H'); rect(x + 1, y, 5, 2, 'H');
        dot(x - 5 + step, y, 'w'); dot(x + 2 + step, y, 'w');
        break;
      case 'buds':
      case 'flower':
        stamp(x - 6, y - 8 + bob, ['kk.........kk','kuk.......kuk','kjjkk...kkjjk','.kijjk.kjjik.','..keejkjeek..','....kkiikk...','.....kek.....','.....kek.....']);
        if (p.part === 'flower') {
          for (const [dx, dy] of [[-2, -4], [2, -4], [0, -6], [0, -2]]) disc(x + dx, y + dy + bob, 1, 'w');
          disc(x, y - 4 + bob, 1, 'g');
        }
        break;
      case 'claw':
        // Oversized waving fiddler crab claw.
        disc(x - 9, y - 1 - bob, 5, 'k'); disc(x - 9, y - 1 - bob, 4, 'o');
        disc(x - 10, y - 2 - bob, 3, 'g'); rect(x - 12, y - 4 - bob, 3, 2, 'y');
        rect(x - 6, y + 2 - bob, 4, 2, 'k'); rect(x - 5, y + 2 - bob, 2, 1, 'r');
        break;
      case 'shell':
        // Spiral coastal seashell crown on crab back.
        disc(x, y - 2 + bob, 5, 'k'); disc(x, y - 2 + bob, 4, 'w');
        disc(x, y - 3 + bob, 3, 'L'); disc(x + 1, y - 3 + bob, 1, 'M');
        twinkle(x - 5, y - 5 - bob);
        break;
    }

    // Compress 32x32 grid into deduplicated horizontal spans + FNV-1a content hash.
    const spans = [];
    const palette = new Set();
    let opaque = 0, hash = 2166136261;
    for (let row = 0; row < SIZE; row++) {
      const base = row * SIZE;
      for (let col = 0; col < SIZE;) {
        const hex = grid[base + col];
        let end = col + 1;
        while (end < SIZE && grid[base + end] === hex) end++;
        if (hex) {
          spans.push([col, row, end - col, hex]);
          palette.add(hex);
          opaque += end - col;
        }
        const tag = hex || '.';
        for (let k = 0; k < tag.length; k++) hash = Math.imul(hash ^ tag.charCodeAt(k), 16777619) >>> 0;
        hash = Math.imul(hash ^ ((row << 6) | (end - col)), 16777619) >>> 0;
        col = end;
      }
    }
    return Object.freeze({
      spans: Object.freeze(spans),
      hash: hash.toString(16).padStart(8, '0'),
      opaque,
      colors: palette.size,
      paletteOk,
      outOfBounds
    });
  }

  function compiled(p, frame) {
    const key = cacheKey(p, frame);
    if (cache.has(key)) {
      const entry = cache.get(key);
      cache.delete(key);
      cache.set(key, entry);
      cacheHits++;
      return entry;
    }
    cacheMisses++;
    const entry = compile(p, frame);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, entry);
    return entry;
  }

  // Character codes select a fixed palette. All offsets are texels, independent of UI scale.
  function draw(canvas, p, frame = 0) {
    const c = canvas?.getContext?.('2d');
    if (!c) return false;
    if (canvas.width !== SIZE) canvas.width = SIZE;
    if (canvas.height !== SIZE) canvas.height = SIZE;
    c.clearRect(0, 0, SIZE, SIZE);
    if (!compatible(p) || !integer(frame, 0, 3)) return false;
    const { spans } = compiled(p, frame);
    for (let i = 0; i < spans.length; i++) {
      const [sx, sy, sw, hex] = spans[i];
      c.fillStyle = hex;
      c.fillRect(sx, sy, sw, 1);
    }
    return true;
  }

  function fingerprint(p, frame = 0) {
    if (!compatible(p) || !integer(frame, 0, 3)) return null;
    return compiled(p, frame).hash;
  }

  // Automated pixel consistency check: bounds, binary-alpha hex palette, density & color budget.
  function validate(p, frame = 0) {
    const issues = [];
    if (!compatible(p)) return Object.freeze({ ok: false, hash: null, opaque: 0, colors: 0, issues: Object.freeze(['incompatible-plan']) });
    if (!integer(frame, 0, 3)) return Object.freeze({ ok: false, hash: null, opaque: 0, colors: 0, issues: Object.freeze(['invalid-frame']) });
    const entry = compiled(p, frame);
    if (entry.outOfBounds > 0) issues.push('out-of-bounds');
    if (!entry.paletteOk) issues.push('invalid-color');
    if (entry.opaque < 100) issues.push('too-sparse');
    if (entry.opaque > 960) issues.push('too-dense');
    if (entry.colors < 6) issues.push('low-contrast');
    if (entry.colors > 24) issues.push('too-many-colors');
    return Object.freeze({
      ok: issues.length === 0, hash: entry.hash, opaque: entry.opaque, colors: entry.colors, issues: Object.freeze(issues)
    });
  }

  function validateAll(p) {
    const issues = [];
    const hashes = new Set();
    let minOpaque = Infinity, maxOpaque = 0;
    for (let f = 0; f < 4; f++) {
      const r = validate(p, f);
      if (!r.ok) issues.push('f' + f + ':' + r.issues.join(','));
      if (r.hash) hashes.add(r.hash);
      if (r.opaque < minOpaque) minOpaque = r.opaque;
      if (r.opaque > maxOpaque) maxOpaque = r.opaque;
    }
    if (hashes.size < 2) issues.push('static-animation');
    if (maxOpaque - minOpaque > 160) issues.push('unstable-silhouette');
    return Object.freeze({ ok: issues.length === 0, uniqueFrames: hashes.size, minOpaque, maxOpaque, issues: Object.freeze(issues) });
  }

  const catalogData = Object.freeze(Object.fromEntries(categories.map(cat => {
    const bases = Object.keys(sockets[cat]);
    return [cat, Object.freeze(bases.map((base, idx) => {
      const [sx, sy, joint] = sockets[cat][base];
      return Object.freeze({
        base, joint, socket: Object.freeze([sx, sy]),
        parts: Object.freeze([...fits[joint]]),
        default: idx === 0
      });
    }))];
  })));
  const catalog = () => catalogData;

  // World event emblems (pure data, zero external requests, shares bounded span raster cache).
  const eventTypes = Object.freeze(['market', 'trail', 'harvest', 'festival']);
  const SAFE_ASSET = /^[a-z0-9][a-z0-9/_-]{0,63}\.png$/;
  const validEmblem = e => !!(e && e.source === 'emblem' && e.v === VERSION &&
    eventTypes.includes(e.eventType) && integer(e.seed, 0, 0xffffffff));

  function compileEmblem(e, frame) {
    const grid = new Array(SIZE * SIZE).fill(null);
    const ink = colors({ seed: e.seed, material: (e.seed & 1) ? 'wood' : 'stone' });
    let outOfBounds = 0, paletteOk = true;
    const rect = (x, y, w, h, key) => {
      const hex = ink[key];
      if (!hex || !HEX.test(hex)) { paletteOk = false; return; }
      if (![x, y, w, h].every(Number.isSafeInteger) || w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > SIZE || y + h > SIZE) {
        outOfBounds++;
        return;
      }
      for (let row = y; row < y + h; row++) grid.fill(hex, row * SIZE + x, row * SIZE + x + w);
    };
    const dot = (x, y, key) => rect(x, y, 1, 1, key);
    const disc = (cx, cy, r, key) => {
      for (let i = -r; i <= r; i++) {
        const half = Math.floor(Math.sqrt(r * (r + 1) - i * i));
        rect(cx - half, cy + i, 2 * half + 1, 1, key);
      }
    };
    const bob = +(frame === 1 || frame === 2);
    const step = frame % 2;
    // Medallion base
    disc(16, 16, 13, 'k'); disc(16, 16, 12, 'g'); disc(16, 16, 11, 'k');
    disc(16, 16, 10, 'D'); disc(16, 15, 9, 'M');
    switch (e.eventType) {
      case 'market':
        // Striped market canopy + gleaming coin emblem
        rect(7, 9, 18, 6, 'k');
        for (let sx = 8; sx < 24; sx += 4) {
          const red = ((sx - 8) / 4) % 2 === 0;
          rect(sx, 10, 4, 4, red ? 'r' : 'w');
          if (red) rect(sx, 10, 4, 2, 'o');
        }
        disc(16, 19, 4, 'k'); disc(16, 19, 3, 'g'); disc(16, 18, 2, 'y');
        dot(15 + step, 18, 'w');
        dot(24, 9 + bob, 'w');
        break;
      case 'trail':
        // Green Bagua hills + waving expedition flag
        for (let i = 0; i < 8; i++) {
          rect(16 - i, 13 + i, i * 2 + 1, 1, i < 2 ? 'j' : 'i');
          if (i > 1) rect(16, 13 + i, i + 1, 1, 'e');
        }
        rect(14, 19, 4, 3, 'y'); rect(15, 17, 2, 2, 'g');
        rect(15, 7, 2, 7, 'k'); rect(17, 7, 5 + step, 3, 'r'); rect(17, 8, 4 + step, 1, 'o');
        dot(11, 11 - bob, 'w');
        break;
      case 'harvest':
        // Woven basket + golden Changhua rice stalks
        rect(10, 17, 12, 6, 'k'); rect(11, 18, 10, 4, 'm'); rect(11, 18, 10, 1, 'h');
        for (const dx of [12, 15, 18]) {
          rect(dx, 9 + (dx === 15 ? 0 : 1), 2, 8, 'g');
          rect(dx, 9 + (dx === 15 ? 0 : 1), 1, 5, 'y');
          dot(dx, 8 + bob, 'w');
        }
        rect(10, 15, 12, 2, 'j');
        break;
      case 'festival':
        // Twin glowing red temple lanterns + animated firework sparkles
        for (const lx of [9, 17]) {
          rect(lx, 11 + bob, 6, 8, 'k'); rect(lx + 1, 12 + bob, 4, 6, 'r');
          rect(lx + 2, 13 + bob, 2, 4, frame % 2 ? 'y' : 'g');
          rect(lx + 1, 10 + bob, 4, 1, 'g'); rect(lx + 2, 19 + bob, 2, 2, 'g');
        }
        dot(16, 8 - step, 'w'); dot(14, 9 + step, 'y'); dot(18, 9 + step, 'y');
        break;
    }
    const spans = [];
    const palette = new Set();
    let opaque = 0, hash = 2166136261;
    for (let row = 0; row < SIZE; row++) {
      const base = row * SIZE;
      for (let col = 0; col < SIZE;) {
        const hex = grid[base + col];
        let end = col + 1;
        while (end < SIZE && grid[base + end] === hex) end++;
        if (hex) {
          spans.push([col, row, end - col, hex]);
          palette.add(hex);
          opaque += end - col;
        }
        const tag = hex || '.';
        for (let k = 0; k < tag.length; k++) hash = Math.imul(hash ^ tag.charCodeAt(k), 16777619) >>> 0;
        hash = Math.imul(hash ^ ((row << 6) | (end - col)), 16777619) >>> 0;
        col = end;
      }
    }
    return Object.freeze({
      spans: Object.freeze(spans),
      hash: hash.toString(16).padStart(8, '0'),
      opaque, colors: palette.size, paletteOk, outOfBounds
    });
  }

  function compiledEmblem(e, frame) {
    const key = ['emblem', e.v, e.eventType, e.seed, frame].join('|');
    if (cache.has(key)) {
      const entry = cache.get(key);
      cache.delete(key);
      cache.set(key, entry);
      cacheHits++;
      return entry;
    }
    cacheMisses++;
    const entry = compileEmblem(e, frame);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, entry);
    return entry;
  }

  // Unified runtime visual resolver: prefers existing static assets or modular composition, zero network calls.
  function resolveVisual(entity) {
    if (!entity || typeof entity !== 'object') return null;
    const kind = entity.kind || entity.category || 'tool';
    if (kind === 'static') {
      if (typeof entity.asset !== 'string' || !SAFE_ASSET.test(entity.asset) || entity.asset.includes('..')) return null;
      return Object.freeze({ source: 'static', asset: entity.asset });
    }
    if (kind === 'event') {
      const eventType = entity.eventType;
      if (!eventTypes.includes(eventType) || typeof entity.name !== 'string' || !entity.name || entity.name.length > V.maxName * 2) return null;
      let seed = 2166136261;
      for (const ch of ['event', eventType, entity.name].join('/'))
        seed = Math.imul(seed ^ ch.codePointAt(0), 16777619) >>> 0;
      const spec = { source: 'emblem', v: VERSION, eventType, seed };
      const hash = compiledEmblem(spec, 0).hash;
      return Object.freeze({ ...spec, hash });
    }
    if (!categories.includes(kind)) return null;
    const def = kind === 'tool'
      ? entity
      : {
          name: entity.name,
          intent: V.intents.includes(entity.intent) ? entity.intent : 'survey',
          budget: integer(entity.budget, 2, V.maxBudget) ? entity.budget : 4,
          cost: entity.cost || { wood: 2, stone: 2 },
          version: entity.version
        };
    const opts = (entity.base !== undefined || entity.part !== undefined) ? { base: entity.base, part: entity.part } : undefined;
    const p = plan(def, kind, opts);
    if (!p) return null;
    return Object.freeze({ source: 'modular', plan: p, hash: fingerprint(p, 0) });
  }

  function drawVisual(canvas, visual, frame = 0) {
    if (!visual || typeof visual !== 'object') return false;
    if (visual.source === 'modular') return draw(canvas, visual.plan, frame);
    if (visual.source === 'emblem') {
      const c = canvas?.getContext?.('2d');
      if (!c) return false;
      if (canvas.width !== SIZE) canvas.width = SIZE;
      if (canvas.height !== SIZE) canvas.height = SIZE;
      c.clearRect(0, 0, SIZE, SIZE);
      if (!validEmblem(visual) || !integer(frame, 0, 3)) return false;
      const { spans } = compiledEmblem(visual, frame);
      for (let i = 0; i < spans.length; i++) {
        const [sx, sy, sw, hex] = spans[i];
        c.fillStyle = hex;
        c.fillRect(sx, sy, sw, 1);
      }
      return true;
    }
    return false;
  }

  // Runtime bounded sprite atlas cache with content-hash deduplication and LRU slot eviction.
  function createAtlas(opts = {}) {
    const cols = integer(opts.cols, 1, 32) ? opts.cols : 8;
    const rows = integer(opts.rows, 1, 32) ? opts.rows : 8;
    const capacity = cols * rows;
    const width = cols * SIZE, height = rows * SIZE;
    const canvas = opts.canvas || (typeof document !== 'undefined' && document.createElement ? document.createElement('canvas') : null);
    if (canvas) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
    const ctx = canvas?.getContext?.('2d') || null;
    const byHash = new Map(); // contentHash -> { slot, x, y, hash, reqKey }
    const freeSlots = [];
    for (let i = capacity - 1; i >= 0; i--) freeSlots.push(i);
    let hits = 0, misses = 0, evictions = 0, dedupHits = 0;

    function resolveCompiled(target, frame) {
      if (!integer(frame, 0, 3) || !target || typeof target !== 'object') return null;
      if (target.source === 'modular') return compatible(target.plan) ? { entry: compiled(target.plan, frame), reqKey: cacheKey(target.plan, frame) } : null;
      if (target.source === 'emblem') return validEmblem(target) ? { entry: compiledEmblem(target, frame), reqKey: ['emblem', target.eventType, target.seed, frame].join('|') } : null;
      if (compatible(target)) return { entry: compiled(target, frame), reqKey: cacheKey(target, frame) };
      return null;
    }

    function acquire(target, frame = 0) {
      const resolved = resolveCompiled(target, frame);
      if (!resolved) return null;
      const { entry, reqKey } = resolved;
      if (byHash.has(entry.hash)) {
        const rec = byHash.get(entry.hash);
        byHash.delete(entry.hash);
        byHash.set(entry.hash, rec);
        hits++;
        if (rec.reqKey !== reqKey) dedupHits++;
        return Object.freeze({ slot: rec.slot, x: rec.x, y: rec.y, w: SIZE, h: SIZE, hash: rec.hash, reused: true });
      }
      misses++;
      let slot;
      if (freeSlots.length > 0) {
        slot = freeSlots.pop();
      } else {
        const oldestKey = byHash.keys().next().value;
        const oldest = byHash.get(oldestKey);
        byHash.delete(oldestKey);
        slot = oldest.slot;
        evictions++;
      }
      const x = (slot % cols) * SIZE, y = Math.floor(slot / cols) * SIZE;
      if (ctx) {
        ctx.clearRect(x, y, SIZE, SIZE);
        for (let i = 0; i < entry.spans.length; i++) {
          const [sx, sy, sw, hex] = entry.spans[i];
          ctx.fillStyle = hex;
          ctx.fillRect(x + sx, y + sy, sw, 1);
        }
      }
      const rec = { slot, x, y, hash: entry.hash, reqKey };
      byHash.set(entry.hash, rec);
      return Object.freeze({ slot, x, y, w: SIZE, h: SIZE, hash: entry.hash, reused: false });
    }

    function clear() {
      byHash.clear();
      freeSlots.length = 0;
      for (let i = capacity - 1; i >= 0; i--) freeSlots.push(i);
      hits = misses = evictions = dedupHits = 0;
      if (ctx) ctx.clearRect(0, 0, width, height);
    }

    return Object.freeze({
      canvas, tileSize: SIZE, cols, rows, capacity,
      acquire, clear,
      entries: () => [...byHash.values()].map(r => Object.freeze({ slot: r.slot, x: r.x, y: r.y, hash: r.hash })),
      stats: () => Object.freeze({ capacity, used: byHash.size, hits, misses, evictions, dedupHits })
    });
  }

  // Developer export queue, opt-in and local. No raw names, text, credentials or images.
  function createQueue(storage) {
    const key = 'world.art.review.v1', limit = 64;
    let jobs = [];
    const canonical = p => {
      if (!compatible(p)) return null;
      const { v, category, base, part, material, seed } = p;
      return { v, category, base, part, material, seed };
    };
    const add = p => {
      const spec = canonical(p);
      if (!spec || jobs.length >= limit || jobs.some(job => job.key === JSON.stringify(spec))) return false;
      jobs.push({ key: JSON.stringify(spec), spec });
      return true;
    };
    try {
      const raw = storage?.getItem(key);
      if (raw && raw.length <= 16384) JSON.parse(raw).slice(0, limit).forEach(add);
    } catch { /* unavailable or corrupt local storage degrades to memory */ }
    const list = () => jobs.map(({ spec }) => ({ ...spec }));
    function save() {
      try { storage?.setItem(key, JSON.stringify(list())); } catch { /* session-only review */ }
      return true;
    }
    return Object.freeze({
      list,
      request: p => add(p) && save(),
      resolve(p) {
        const target = JSON.stringify(canonical(p));
        const kept = jobs.filter(job => job.key !== target);
        if (kept.length === jobs.length) return false;
        jobs = kept;
        return save();
      }
    });
  }
  Q.WorldArt = Object.freeze({
    categories, eventTypes, catalog, plan, draw, resolveVisual, drawVisual,
    fingerprint, validate, validateAll, createAtlas,
    cacheStats, clearCache, createQueue,
    render: (canvas, definition, frame) => draw(canvas, plan(definition), frame)
  });
})(globalThis.Q);
