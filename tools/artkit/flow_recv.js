// Flow 收圖：node tools/artkit/flow_recv.js <收件夾>（例：Colab美術\artkit\inbox\furn2）
// Flow 頁面的 CSP 擋 fetch 到本機、內建瀏覽器擋彈窗和剪貼簿；整頁表單 POST 不受限 → 在 Flow 頁面執行下面這段，
// 會把原圖（=s0，2048² PNG）以 base64 送來這裡存檔，存完自動導回 Flow。不下載、不開檔案對話框。用法見 docs/art-pipeline.md。
//   const send = async (pairs) => {   // pairs: [[縮圖網址裡 /asb/ 後面的開頭, 'sofa_flow1.png'], …]，每批 3 張左右
//     const f = Object.assign(document.createElement('form'), { method: 'POST', action: 'http://127.0.0.1:8778/form' });
//     const add = (k, v) => f.append(Object.assign(document.createElement('input'), { type: 'hidden', name: k, value: v }));
//     for (const [id, name] of pairs) {
//       const i = [...document.querySelectorAll('img')].find((i) => i.src.includes('/asb/' + id));
//       const u8 = new Uint8Array(await (await fetch(i.src.replace(/=s\d+-rw/, '=s0'))).arrayBuffer());
//       let s = ''; for (let k = 0; k < u8.length; k += 32768) s += String.fromCharCode.apply(null, u8.subarray(k, k + 32768));
//       add('n:' + name, btoa(s));
//     }
//     add('back', location.href); document.body.append(f); f.submit();
//   };
const http = require('http'), fs = require('fs'), path = require('path');
const DIR = process.argv[2]; if (!DIR) { console.error('用法：node flow_recv.js <收件夾>'); process.exit(1); }
fs.mkdirSync(DIR, { recursive: true });
http.createServer((q, r) => {
  if (q.method !== 'POST' || q.url !== '/form') { r.statusCode = 404; return r.end(); }
  const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => {
    const f = new URLSearchParams(Buffer.concat(b).toString()), saved = [];
    for (const [k, v] of f) {
      const n = k.startsWith('n:') ? path.basename(k.slice(2)) : '';
      if (!/^[a-z0-9_]+\.(png|webp|jpg)$/.test(n)) continue;   // 檔名只收 <id>_<來源>.png 這種，擋路徑穿越
      const buf = Buffer.from(v, 'base64'); fs.writeFileSync(path.join(DIR, n), buf); saved.push(n + ' ' + buf.length); console.log(n, buf.length);
    }
    const back = f.get('back') || ''; r.setHeader('Content-Type', 'text/html; charset=utf-8');
    r.end(`<title>artkit 收到 ${saved.length} 張</title><pre>${saved.join('\n')}</pre>` +
      (back.startsWith('https://flow.google.com/') ? `<script>setTimeout(()=>location.replace(${JSON.stringify(back)}),800)</script>` : ''));
  });
}).listen(8778, '127.0.0.1', () => console.log('flow_recv ready', DIR));
