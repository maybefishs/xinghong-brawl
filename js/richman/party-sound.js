// 星鴻大富翁的音效和語音：bgm/rich/ 的 mp3，走主程式已經解鎖的音效線（音量跟設定頁同一個）。還沒載到就安靜，不會晚好幾拍才響
(function (Q) {
  'use strict';
  const line = () => { const o = window.parent.Q?._audioBus?.(); return o && o.vol.sfx && !document.hidden ? o : null; };
  // 大富翁要邊玩邊聊天：音效、旁白都比主程式小一半
  let half = null;
  const soft = o => { if (!half) { half = o.ac.createGain(); half.gain.value = .5; half.connect(o.sfxBus); } return half; };
  const raw = {}, ready = new Map();   // raw 是抓回來的檔案，ready 是解開的聲音（只留最近用的，舊手機記憶體不夠）
  const load = n => raw[n] ||= fetch('bgm/rich/' + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : null, () => null).then(b => { if (!b) delete raw[n]; return b; });
  async function open(n) {
    const old = ready.get(n), b = old ? null : await load(n), o = line();
    if (old || !b || !o) return old;
    const a = await new Promise(done => o.ac.decodeAudioData(b.slice(0), done, () => done(null)));
    if (a) ready.set(n, a);
    if (ready.size > 32) ready.delete(ready.keys().next().value);
    return a;
  }
  async function play(n, rate = 1) {
    const at = Date.now(), a = line() && await open(n), o = line();
    if (!a || !o || Date.now() - at > 500) return null;
    const src = o.ac.createBufferSource(); src.buffer = a; src.playbackRate.value = rate; src.connect(soft(o)); src.start();
    return src;
  }
  // 語音一次只講一句，新的一句會打斷上一句
  let turn = 0, talking = null, until = 0;
  const hush = () => { turn++; until = 0; try { talking?.stop(); } catch { /* 已經講完 */ } talking = null; };
  async function voice(n) {
    hush(); const mine = turn, src = await play(n);
    if (src && mine !== turn) return src.stop();
    if (src) { talking = src; until = Date.now() + src.buffer.duration * 1000; }
  }
  // 先把檔案抓好，一次兩個
  const preload = names => { const list = names.values(), lane = async () => { for (const n of list) await load(n); }; return Promise.all([lane(), lane()]); };
  Q.RichSound = { play, voice, hush, preload, left: () => Math.max(0, until - Date.now()) };   // left：這一句還要講多久
})(window.Q);
