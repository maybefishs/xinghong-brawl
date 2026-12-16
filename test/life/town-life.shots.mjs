// 用無頭 Edge 透過 DevTools 協定在 Life 實驗室實機操作並存截圖（不上線）。先開 Life 實驗室（python -X utf8 dev/team/lab.py），再執行：
//   node test/life/town-life.shots.mjs . docs/life/screens
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [repo, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const port = 9333, prof = join(process.env.TEMP, 'life-shots-profile');
(await import('node:fs')).rmSync(prof, { recursive: true, force: true });   // 每次乾淨的瀏覽器資料，委託從頭開始
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--window-size=800,600', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets; for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => ws.onopen = r);
let id = 0; const wait = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { console.log('ev', expr.slice(0, 60).replace(/\s+/g, ' ')); const r = await Promise.race([send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }), sleep(20000).then(() => { throw new Error('timeout ' + expr.slice(0, 80)); })]); if (r.result.exceptionDetails) throw new Error(expr.slice(0, 80) + ' → ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text)); return r.result.result.value; };
const shot = async (name) => { await sleep(400); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); writeFileSync(join(out, name + '.jpg'), Buffer.from(r.result.data, 'base64')); console.log('shot', name); };
const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
await send('Page.enable'); await send('Runtime.enable'); await size(800, 600);
await send('Page.navigate', { url: 'http://localhost:8662/?relay=local' }); await sleep(5000);
await ev(`Q.store.set('qsj.kai','1'); Q.store.set('qsj.townIntro','1'); document.querySelector('#btnWorld').click(); new Promise(r=>{const f=()=>Q.town&&Q.town.world&&Q.play?r(1):setTimeout(f,100);f();})`);
await sleep(2500);
await ev(readFileSync(join(repo, 'test/life/town-life.harness.js'), 'utf8'));
const H = `const Wd=Q.town.world; const closeTalk=()=>{ for(let i=0;i<20&&!document.querySelector('#townTalk').hidden;i++){ const c=[...document.querySelectorAll('#townTalkChoices button')]; const x=c.find(b=>/再見|關閉|^好$|謝/.test(b.textContent)); if(x) x.click(); else if(c.length) c[c.length-1].click(); else document.querySelector('#townTalkMore').click(); } }; const toChoices=()=>{ for(let i=0;i<8&&!document.querySelector('#townTalkChoices button');i++) document.querySelector('#townTalkMore').click(); }; const pick=(re)=>[...document.querySelectorAll('#townTalkChoices button')].find(b=>re.test(b.textContent)).click();`;
const scene = (js) => ev(`(async()=>{ ${H} ${js} })()`);
// 1 中午廣場：居民到點心攤吃飯
await scene(`__life.closePanel(); closeTalk(); Q.townHour=12.6; Wd.me.x=22.5; Wd.me.y=25.5;`); await sleep(1500); await shot('01-plaza-noon');
// 2 跟阿林說話：好感、委託選項
await scene(`Wd.me.x=20.5; Wd.me.y=25; await new Promise(r=>setTimeout(r,300)); __life.talk('lin'); toChoices();`); await shot('02-talk-request');
// 3 接委託→走到長椅→回報
const r3 = await scene(`const q=__life.life.requests().find(x=>x.key==='lin'); if(!q) return 'no-lin-request'; pick(/^委託/); toChoices(); pick(/交給我/); closeTalk();
  const pl=Q.LIFE.PLACES[q.q.place]||{}; if(q.q.kind==='visit'){ Wd.me.x=pl.x+1; Wd.me.y=pl.y+0.9; await new Promise(r=>setTimeout(r,1500)); }
  else if(q.q.kind==='relay'){ /* 傳話：去找對象 */ const s=__life.life.stateOf(q.q.to); Wd.me.x=s.x+0.8; Wd.me.y=s.y+0.8; await new Promise(r=>setTimeout(r,300)); __life.talk(q.q.to); closeTalk(); }
  const s=__life.life.stateOf('lin'); Wd.me.x=s.x+0.6; Wd.me.y=s.y+1; await new Promise(r=>setTimeout(r,500)); __life.talk('lin'); toChoices(); return q.q.kind+':'+__life.life.requests().find(x=>x.key==='lin').status;`);
console.log('request', r3); await shot('03-request-done');
// 4 人物誌（榮譽殿堂）
await scene(`closeTalk(); __life.venue('hall');`); await shot('04-book');
// 5 土地公廟：籤詩＋阿福伯講古
await scene(`__life.closePanel(); Q.townHour=9.5; Wd.me.x=29.5; Wd.me.y=11.6; await new Promise(r=>setTimeout(r,800)); __life.venue('temple'); toChoices(); pick(/講古/); `); await shot('05-temple-story');
// 6 電玩遊樂場：小葵的反應力挑戰（等綠燈立刻按）
await scene(`closeTalk(); Q.townHour=17; Wd.me.x=30.5; Wd.me.y=17.5; __life.venue('arcade'); const l=document.querySelector('.lifeLamp'); l.click(); await new Promise(r=>{const f=()=>l.className.includes('go')?setTimeout(r,180):setTimeout(f,5);f();}); l.click();`); await shot('06-arcade');
// 7 傍晚：下班的人走去散步、回家
await scene(`__life.closePanel(); Q.townHour=18.05; Wd.me.x=21.5; Wd.me.y=24.5;`); await sleep(1500); await shot('07-dusk-walk');
// 8 手機橫向：人物誌
await size(812, 375); await sleep(500); await scene(`window.dispatchEvent(new Event('resize')); __life.venue('hall');`); await shot('08-mobile-book');
await size(812, 375); await scene(`__life.closePanel(); Q.townHour=12.6; Wd.me.x=21.5; Wd.me.y=24.5;`); await sleep(1200); await shot('09-mobile-plaza');
const err = await ev(`JSON.stringify(window.__errs||[])`); console.log('errs', err);
ws.close(); edge.kill(); process.exit(0);
