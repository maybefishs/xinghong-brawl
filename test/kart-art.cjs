// 與 kart-sync 相同：先啟動本席 lab，node test/kart-art.cjs。只讀實際載入與渲染結果，不替換貼圖。
const { execFileSync } = require('node:child_process');
const { strict: assert } = require('node:assert');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const qa = execFileSync('git', ['config','--local','brawl.testRoot'], { cwd: root, encoding:'utf8' }).trim();
const { chromium } = require(require.resolve('playwright', { paths:[qa] }));
const [,url,,,dir] = execFileSync('python',['-X','utf8','dev/team/lab.py','info'], { cwd:root, encoding:'utf8' }).trim().split(/\s+/);
(async () => {
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--host-resolver-rules=MAP localhost 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1'] });
  try {
    for (const car of ['kart','walker','boar']) {
      const p = await browser.newPage({ viewport:{width:844,height:390}, hasTouch:true, isMobile:true, serviceWorkers:'block' });
      p.setDefaultTimeout(60000);
      const errors = [], loads = new Set();
      p.on('pageerror', e => errors.push(e.message));
      p.on('response', r => {
        const file = new URL(r.url()).pathname;
        if (/\/art\/(kart\/chaos\/|pop\/walk-|ui\/i_meat)/.test(file)) {
          loads.add(file);
          if (!r.ok()) errors.push(file + ' ' + r.status());
        }
      });
      await p.addInitScript(() => {
        for (const key of ['kai','counted','townIntro']) localStorage.setItem('qsj.' + key,'1');
        localStorage.setItem('qsj.nick','kart-art');
      });
      await p.goto(url + (car === 'kart' ? '' : '&chaos=1&car=' + car + '&seed=123'));
      await p.waitForFunction(() => window.Q && Q._debug && document.querySelector('#title [data-mode=kart]'));
      assert.equal(loads.size,0,'首頁不該下載混亂版素材');
      await p.evaluate(() => {
        for (const selector of ['#title [data-mode=kart]','#modeSolo','#btnFight']) document.querySelector(selector).click();
      });
      await p.waitForFunction(() => Q._debug().st?.kart && Q._kart()?.cars.get(0)?.spr.material.map?.image?.width);
      if (car !== 'kart') {
        await p.waitForFunction(() => {
          const st = Q._debug().st, k = Q._kart();
          return st.cx && st.fighters.every(f => {
            const tex = k.cars.get(f.slot)?.spr.material.map;
            return f.car === 'kart' ? !!tex?.image?.width && !tex.name :
              tex?.name.startsWith(Q.CHARS[f.c].id + '/' + f.car + '-');
          }) && k.cxPool.some(s => s.visible && s.material.map.name.startsWith('badge-'));
        });
        assert.equal(await p.evaluate(() => Q._debug().st.fighters.find(f => f.slot === 0).car),car);
        await p.evaluate(() => {
          const m = Q.aiNew('art-test');
          Q.inputAny = () => { const s = Q._debug().st; return s?.kart && !s.over ? Q.ai(s,0,m) | 0 : 0; };
        });
      }
      await p.waitForFunction(() => Q._debug().st.t > 2);
      await p.screenshot({path:path.join(dir,'kart-' + car + '.png')});
      if (car === 'kart') assert.equal(loads.size,0,'經典賽不載入混亂版');
      else {
        const result = await p.evaluate(async () => {
          const frames = [], seen = new Set(), start = performance.now();
          let last = start;
          while (performance.now() - start < 4000) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            const now = performance.now();
            frames.push(now-last); last=now;
            seen.add(Q._kart().cars.get(0).spr.material.map.name);
          }
          frames.sort((a,b)=>a-b);
          return { seen:[...seen], n:frames.length, median:frames[Math.floor(frames.length/2)], p95:frames[Math.floor(frames.length*.95)] };
        });
        console.log(car, result);
        assert.ok(result.seen.every(n => n.includes('/' + car + '-')));
        if (car === 'walker') {
          assert.ok(result.seen.some(n => n.endsWith('-2')));
          assert.ok(result.seen.some(n => !n.endsWith('-2')));
        }
        assert.equal([...loads].filter(n => n.includes('/kart/chaos/')).length,28);
      }
      assert.deepEqual(errors,[]);
      console.log('PASS',car,loads.size);
      await p.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
