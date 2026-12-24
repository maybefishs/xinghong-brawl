// 使用 dev/team/lab.py 的隔離環境。--restart 在成品建立後等待本機 Worker 重啟。
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const qa = execFileSync('git',['config','--local','brawl.testRoot'],{encoding:'utf8'}).trim();
const {chromium} = require(require.resolve('playwright',{paths:[qa,__dirname]}));
const site = 'http://localhost:8660', api = 'http://127.0.0.1:8860';
const url = site + '/?relay=local';
const output = name => path.join(qa,'team','integration',name+'.png');
const failures = [];
// --supply requires an isolated new town with no prior resident shifts.
const stone = process.argv.includes('--stone');
const supply = stone || process.argv.includes('--supply');
const material = stone ? '石材' : '木材';
const name = (stone ? '鹿港訪石' : supply ? '二水尋木' : '鹿港巡路') + Date.now().toString(36).slice(-5);
async function player(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? {width:844,height:390} : {width:1280,height:720},
    hasTouch: mobile, serviceWorkers:'block'
  });
  page.setDefaultTimeout(18000);
  if (supply) page.on('websocket', sock => {
    if(!sock.url().includes('/town')) return;
    sock.on('framereceived',({payload})=>{
      const m=JSON.parse(payload);
      if(m.t==='w' && m.walk) page.harvest=m;
    });
  });
  page.on('pageerror', err=>{failures.push(err.message); console.error(err.message);});
  await page.route('**/*', route=>{
    const req = route.request(), u = new URL(req.url());
    if (![site,api].includes(u.origin)) return route.abort();
    if (u.pathname === '/api/register') return route.continue({headers:{
      ...req.headers(),'cf-connecting-ip':'10.51.'+Math.floor(Math.random()*200)+'.'+(mobile?1:2)
    }});
    return route.continue();
  });
  await page.addInitScript(m=>{
    for (const k of ['counted','kai','townIntro']) localStorage.setItem('qsj.'+k,'1');
    localStorage.setItem('qsj.nick',m?'路測甲':'路測乙');
  },mobile);
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.Q?.prof?.token());
  assert.equal(await page.evaluate(()=>Q.NET.relay),api.replace('http','ws'));
  assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource')
    .filter(x=>x.name.includes('/js/world/')).map(x=>x.name)),[]);
  if (mobile) {
    const status = await page.evaluate(async base=>(await fetch(base+'/api/result',{
      method:'POST',headers:{Authorization:'Bearer '+Q.prof.token(),'Content-Type':'application/json'},
      body: JSON.stringify({mid:'qa'+Date.now(),mode:'brawl',kind:'cpu',win:true,place:1,n:2,c:0,kos:1,dur:60,
        achv:['story_ch1','story_kart','story_pop','story_clear','story_kai_unlock']})
    })).status,api);
    assert.equal(status,200);
  }
  await enter(page);
  return page;
}
async function enter(page) {
  await page.evaluate(()=>void Q.openTown());   // 物語先隱藏，沒有首頁按鈕
  await page.waitForFunction(()=>window.Q?.town?.world.online());
  await page.locator('.tbBag').click();
  await page.locator('#townBag [data-tab=research]').click();
  await page.locator('#townStudio input[name=name]').waitFor();
}
async function run() {
  const browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader',
    '--host-resolver-rules=MAP localhost 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1']});
  let a;
  try {
    a = await player(browser,true);
    const b = await player(browser,false);
    const button = (p,k)=>p.locator('#townStudio [data-action='+k+']');
    const tab = (p,k)=>p.locator('#townStudio [data-tab='+k+']').click();
    const row = p=>p.locator('#townStudio article').filter({hasText:name});
    const before = await a.evaluate(()=>Q.prof.get().mats);
    await tab(b,'catalog');
    await a.locator('#townStudio input').fill(name);
    await a.locator('#townStudio select[name=intent]').selectOption(stone?'visit':supply?'survey':'both');
    await a.locator('#townStudio select[name=budget]').selectOption(supply?'6':'3');
    await button(a,'design').tap();
    await button(a,'register').waitFor();
    const pixels = node => node.locator('canvas').first().evaluate(c => {
      const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      if (!rgba.some(n=>n)) throw Error('empty sprite');
      return c.toDataURL();
    });
    const preview=await pixels(row(a));
    await a.screenshot({path:output('research-mobile')});
    await button(a,'register').tap();
    await row(b).waitFor();
    assert.equal(await pixels(row(b)),preview);
    assert.ok(await row(b).locator('button').isDisabled());
    await b.screenshot({path:output('research-desktop')});
    await row(a).locator('[data-action=craft]').tap();
    await button(a,'use').waitFor();
    const mats = await a.evaluate(()=>Q.prof.get().mats);
    assert.equal(before.wood+before.stone-mats.wood-mats.stone,supply?6:3);
    await tab(b,'instances');
    assert.equal(await row(b).count(),0);
    if (supply) {
      assert.equal(before.wood-mats.wood,stone?1:5);
      assert.equal(before.stone-mats.stone,stone?5:1);
      await tab(a,'barter');
      await tab(b,'barter');
      assert.ok(await a.evaluate(()=>Q.research.sync()));
      for (const p of [a,b]) {
        await p.locator('#townStudio .rsNews').filter({hasText:'小米外出採集，帶回'+material+' × 2'}).waitFor();
      }
      assert.ok(a.harvest);
      assert.deepEqual(a.harvest,b.harvest);
      // Reframe only this test observer's camera and clock to inspect the real event
      // at its destination. Never move a character or submit a second operation.
      const replayShot=part=>output('forage-'+(stone?'stone-':'')+part);
      await b.evaluate(m=>{
        const trip=Q.FORAGE.decode(m), w=Q.town.world;
        const {x,y}=trip.path.at(-1);
        const shift=Q.build.shift;
        Q.build.shift=()=>{
          const cv=w.canvas(), k=w.cam().S*w.TS*cv.clientWidth/cv.width;
          return [(x-w.me.rx)*k,(y-w.me.ry)*k];
        };
        Q.townWeather='sunny'; Q.townHour=12;
        const realNow=Q.TRANSIT.now;
        Q.TRANSIT.now=()=>realNow()+300000;
        document.querySelector('#townStudio').style.visibility='hidden';
        window.qaText=[];
        const ctx=w.canvas().getContext('2d'),text=ctx.fillText.bind(ctx);
        window.restoreObserver=()=>{
          ctx.fillText=text;
          Q.build.shift=shift;
          Q.TRANSIT.now=realNow;
          document.querySelector('#townStudio').style.visibility='';
        };
        ctx.fillText=(str,...args)=>{
          if(str==='採集中' || str==='小米') window.qaText.push(str);
          text(str,...args);
        };
      },b.harvest);
      await b.waitForFunction(()=>window.qaText.includes('採集中'));
      await b.screenshot({path:replayShot('field')});
      await b.evaluate(()=>window.restoreObserver());
      await a.screenshot({path:output('supply-mobile')});
      await b.screenshot({path:output('supply-desktop')});
      if(stone) await a.setViewportSize({width:667,height:320});
      for (const p of [a,b]) {
        await button(p,'replay').click();
        const scene=p.locator('.rsReplay');
        await scene.locator('strong').filter({hasText:'採集'+material}).waitFor();
        const working=await pixels(scene);
        assert.ok(await scene.evaluate(async s=>{
          const c=s.querySelector('canvas');
          await Q.research.sync();
          return c.isConnected && c===s.querySelector('canvas');
        }));
        await p.screenshot({path:replayShot(p===a?'mobile':'desktop')});
        await scene.locator('strong').filter({hasText:'帶料回程'}).waitFor();
        assert.notEqual(await pixels(scene),working);
        assert.equal(await scene.evaluate(s=>s.scrollWidth>s.clientWidth),false);
        await button(p,'replay').click();
        assert.equal(await scene.count(),0);
      }
      console.log('PASS identical route, field rendering, replay work, return, stop on both clients');
      assert.deepEqual(await a.evaluate(()=>Q.prof.get().mats),mats);
      console.log('PASS shared resident harvest and unchanged player inventory');
    }
    if (process.argv.includes('--restart')) {
      console.log('RESTART_READY');
      await new Promise(resolve=>process.stdin.once('data',resolve));
      process.stdin.pause();
    }
    await a.goto(url,{waitUntil:'domcontentloaded'});
    await a.waitForFunction(()=>window.Q?.prof?.token());
    await enter(a);
    if(supply) {
      await tab(a,'barter');
      assert.ok(await button(a,'replay').isHidden());
    }
    await tab(a,'instances');
    await row(a).waitFor();
    assert.equal(await pixels(row(a)),preview);
    assert.deepEqual(await a.evaluate(()=>Q.prof.get().mats),mats);
    await row(a).locator('button').tap();
    await row(a).waitFor({state:'detached'});
    await button(a,'close').tap();
    const timing = await a.evaluate(async ({supply,stone})=>{
      const times = [];
      for(let i=0;i<3;i++){
        const t = performance.now();
        const msg = await Q.town.world.op({op:'research',request:{action:'sync'}});
        if(((!supply || stone) && !msg.research.active.visit) || (!stone && !msg.research.active.survey) || msg.research.instances.length) throw Error('active');
        times.push(Math.round(performance.now()-t));
      }
      return times;
    },{supply,stone});
    await a.screenshot({path:output('research-field')});
    assert.deepEqual(failures,[]);
    console.log(JSON.stringify({name,before,mats,roundTripMs:timing,homeWorldRequests:0,pixelsEqual:true,simultaneous:2,reloaded:true}));
  } catch(e) {
    if(a) await a.screenshot({path:output('research-error')});
    throw e;
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
