// Town-only pixel compositor. Art never sets an item's cost, effects or collision.
(function (Q) {
  'use strict';
  const V = Q.WORLD_V1;
  const SIZE = 32, VERSION = 1;
  const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const accents = [
    ['#144c60', '#168f97', '#39d6c4', '#a1ffe0'],
    ['#414073', '#5465b5', '#71aff2', '#c5efff'],
    ['#762e43', '#b74151', '#ff7958', '#ffdb83'],
    ['#523270', '#8956ba', '#d98ae1', '#ffe0e2'],
    ['#2c573d', '#569443', '#a4cf51', '#efff9b']
  ];
  const sockets = {
    tool:     { survey: [20, 11, 'glass'], visit: [15, 17, 'dial'], both: [21, 20, 'dial'], timber: [16, 13, 'foliage'] },
    weapon:   { wand: [20, 11, 'charm'] },
    building: { shop: [16, 11, 'roof'] },
    furniture:{ chest: [16, 13, 'lid'] },
    vehicle:  { tram: [16, 10, 'top'] },
    person:   { hiker: [16, 9, 'hat'] },
    monster:  { jelly: [16, 10, 'crest'] }
  };
  const fits = {
    glass: ['lens'], dial: ['rose'], foliage: ['leaf', 'sprout'], charm: ['star', 'moon'],
    roof: ['tile', 'gable'], lid: ['oak', 'gilt'], top: ['rack', 'pantograph'],
    hat: ['cap', 'scarf'], crest: ['buds', 'flower']
  };
  const categories = Object.freeze(Object.keys(sockets));

  // Hash only immutable, public design data. A draft has no server id or timestamps.
  function plan(d, category = 'tool') {
    if (!categories.includes(category) || !d || typeof d.name !== 'string' ||
        !d.name || d.name.length > V.maxName * 2 || !V.intents.includes(d.intent) ||
        (d.version !== undefined && d.version !== V.version)) return null;
    const { wood, stone } = d.cost || {};
    if (!integer(wood, 1, V.maxBudget) || !integer(stone, 1, V.maxBudget) ||
        wood + stone > V.maxBudget || d.budget !== wood + stone) return null;
    const base = category === 'tool' ? d.intent : Object.keys(sockets[category])[0];
    if (!Object.hasOwn(sockets[category], base)) return null;
    const [, , joint] = sockets[category][base];
    const choices = fits[joint];
    let seed = 2166136261;
    for (const ch of [category, base, d.name, wood, stone].join('/'))
      seed = Math.imul(seed ^ ch.codePointAt(0), 16777619) >>> 0;
    const material = wood >= stone ? 'wood' : 'stone';
    return Object.freeze({ v: VERSION, category, base, part: choices[seed % choices.length], material, seed });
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
      m: V.materialTraits[p.material].color, h: wood ? '#e5a258' : '#afbdc3', l: wood ? '#ffd989' : '#e4edf1',
      e: '#165650', i: '#268962', j: '#83c94c', u: '#d7ee78'
    };
  }

  // Character codes select a fixed palette. All offsets are texels, independent of UI scale.
  function draw(canvas, p, frame = 0) {
    const c = canvas?.getContext?.('2d');
    if (!c) return false;
    if (canvas.width !== SIZE) canvas.width = SIZE;
    if (canvas.height !== SIZE) canvas.height = SIZE;
    c.clearRect(0, 0, SIZE, SIZE);
    if (!compatible(p) || !integer(frame, 0, 3)) return false;
    const ink = colors(p);
    const rect = (x, y, w, h, key) => {
      c.fillStyle = ink[key];
      c.fillRect(x, y, w, h);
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
      case 'tram':
        rect(2, 9, 28, 16, 'k'); rect(3, 10, 26, 14, 'M');
        rect(3, 12, 26, 9, 'w'); rect(4, 13, 24, 6, 'D');
        for (const dx of [4, 10, 16, 22]) stamp(dx, 13, ['ztttz','tzzzH','zzHHM','zHHMM','HHMMM','MMMMD']);
        for (const dx of [8, 23]) {
          disc(dx, 25, 3, 'k'); disc(dx, 25, 2, 's'); disc(dx, 25, 1, 'l'); dot(dx + bob, 24, 'w');
        }
        rect(3, 21, 26, 1, 'H'); rect(26, 20, 3, 2, frame === 2 ? 'w' : 'g');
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
      case 'jelly':
        disc(x, 17 + bob, 11, 'k'); disc(x, 17 + bob, 10, 'D');
        disc(x - 1, 16 + bob, 9, 'M'); disc(x - 2, 15 + bob, 7, 'H');
        for (const dx of [8, 16, 24]) {
          disc(dx, 24, 4, 'k'); disc(dx, 23, 3, 'D'); disc(dx - 1, 22, 2, 'M');
        }
        rect(10, 12 + bob, 3, 2, 'L'); eyes(x, 16 + bob); rect(15, 20 + bob, 3, 1, 'k');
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
      case 'buds':
      case 'flower':
        stamp(x - 6, y - 8 + bob, ['kk.........kk','kuk.......kuk','kjjkk...kkjjk','.kijjk.kjjik.','..keejkjeek..','....kkiikk...','.....kek.....','.....kek.....']);
        if (p.part === 'flower') {
          for (const [dx, dy] of [[-2, -4], [2, -4], [0, -6], [0, -2]]) disc(x + dx, y + dy + bob, 1, 'w');
          disc(x, y - 4 + bob, 1, 'g');
        }
        break;
    }
    return true;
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
    categories, plan, draw, createQueue,
    render: (canvas, definition, frame) => draw(canvas, plan(definition), frame)
  });
})(globalThis.Q);
