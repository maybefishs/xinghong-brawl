// 把 style.css 裡只給星鴻物語用的規則搬到 css/town.css（進星鴻物語才載入），首頁少下載這一段。
// 用法：node tools/split-town-css.js        （可以重跑：style.css 裡沒有小鎮規則就什麼都不做）
// 判斷：選擇器「每一個」都跟小鎮有關（#town、.town…、.tb…、.tm…、.tIc、body.townOn…）才搬；混用的留在 style.css。
// @media／@supports 裡的也照樣拆，搬過去的包在同一個 @media 裡。順序維持原樣（town.css 在 style.css 之後載入，優先順序不變）。
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), src = path.join(root, 'style.css'), out = path.join(root, 'css/town.css');
const TOWN = /(#town|\.town|\.tb[A-Z]|\.tm[A-Z]|\.tIc\b|townOn|townBuilding|\.bd[A-Z])/;

function parse(css) {   // → [{ pre: 前面的註解空白, sel, body }｜{ pre, at, kids }]
  const items = []; let i = 0;
  while (i < css.length) {
    let j = css.indexOf('{', i); if (j < 0) { items.push({ tail: css.slice(i) }); break; }
    let head = css.slice(i, j);
    const lastEnd = Math.max(head.lastIndexOf('*/'), -1), pre = lastEnd >= 0 ? head.slice(0, lastEnd + 2) : '';
    head = head.slice(pre.length);
    const ws = /^\s*/.exec(head)[0], sel = head.slice(ws.length);
    if (sel.trim().startsWith('@')) {
      let d = 1, k = j + 1; while (d) { if (css[k] === '{') d++; else if (css[k] === '}') d--; k++; }
      items.push({ pre: pre + ws, at: sel, kids: parse(css.slice(j + 1, k - 1)) }); i = k;
    } else { const k = css.indexOf('}', j); items.push({ pre: pre + ws, sel, body: css.slice(j, k + 1) }); i = k + 1; }
  }
  return items;
}
const isTown = (sel) => sel.split(',').every((s) => TOWN.test(s));
const emit = (items) => items.map((x) => x.tail != null ? x.tail : x.at ? x.pre + x.at + '{' + emit(x.kids) + '}' : x.pre + x.sel + x.body).join('');
function split(items) {   // → [留下, 搬走]
  const keep = [], move = [];
  for (const x of items) {
    if (x.tail != null) { keep.push(x); continue; }
    if (x.at) { if (/^@(keyframes|font-face)/.test(x.at.trim())) { (/town/i.test(x.at) ? move : keep).push(x); continue; }
      const [k, m] = split(x.kids); if (k.some((y) => y.sel || y.at)) keep.push({ ...x, kids: k }); if (m.length) move.push({ pre: '\n', at: x.at, kids: m }); continue; }
    if (isTown(x.sel)) move.push({ ...x, pre: x.pre.replace(/^\s*\n/, '\n'), body: x.body.replace(/url\((?!['"]?(data:|https?:|\/))(['"]?)/g, 'url($2../') }); else keep.push(x);   // town.css 在 css/ 底下：相對網址要多一層 ../
  }
  return [keep, move];
}
const css = fs.readFileSync(src, 'utf8'), [keep, move] = split(parse(css));
if (!move.length) { console.log('style.css 裡已經沒有小鎮規則'); process.exit(0); }
fs.mkdirSync(path.dirname(out), { recursive: true });
const old = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '/* 星鴻物語（小鎮、建造、道具列、地圖）的樣式：進星鴻物語才由 js/meta.js 載入。由 tools/split-town-css.js 從 style.css 拆出，之後直接改這裡 */\n';
fs.writeFileSync(out, old + emit(move).trim() + '\n');
fs.writeFileSync(src, emit(keep));
console.log('搬走', css.length - emit(keep).length, 'bytes →', path.relative(root, out));
