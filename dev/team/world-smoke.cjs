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
const supply = process.argv.includes('--supply');
const name = (supply ? '二水尋木' : '鹿港巡路') + Date.now().toString(36).slice(-5);
async function player(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? {width:844,height:390} : {width:1280,height:720},
    hasTouch: mobile, serviceWorkers:'block'
  });
  page.setDefaultTimeout(18000);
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
  await page.locator('#btnWorld').click();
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
    await a.locator('#townStudio select[name=intent]').selectOption(supply?'survey':'both');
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
      assert.equal(before.wood-mats.wood,5);
      await tab(a,'barter');
      await tab(b,'barter');
      assert.ok(await a.evaluate(()=>Q.research.sync()));
      for (const p of [a,b]) {
        await p.locator('#townStudio .rsNews').filter({hasText:'小米外出採集，帶回木材 × 2'}).waitFor();
      }
      await a.screenshot({path:output('supply-mobile')});
      await b.screenshot({path:output('supply-desktop')});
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
    await tab(a,'instances');
    await row(a).waitFor();
    assert.equal(await pixels(row(a)),preview);
    assert.deepEqual(await a.evaluate(()=>Q.prof.get().mats),mats);
    await row(a).locator('button').tap();
    await row(a).waitFor({state:'detached'});
    await button(a,'close').tap();
    const timing = await a.evaluate(async supply=>{
      const times = [];
      for(let i=0;i<3;i++){
        const t = performance.now();
        const msg = await Q.town.world.op({op:'research',request:{action:'sync'}});
        if((!supply && !msg.research.active.visit) || !msg.research.active.survey || msg.research.instances.length) throw Error('active');
        times.push(Math.round(performance.now()-t));
      }
      return times;
    },supply);
    await a.screenshot({path:output('research-field')});
    assert.deepEqual(failures,[]);
    console.log(JSON.stringify({name,before,mats,roundTripMs:timing,homeWorldRequests:0,pixelsEqual:true,simultaneous:2,reloaded:true}));
  } catch(e) {
    if(a) await a.screenshot({path:output('research-error')});
    throw e;
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
