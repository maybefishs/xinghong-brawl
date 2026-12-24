// Run on the isolated integration lab. Inventory and visits use client fixtures, never production data.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const qa = execFileSync('git',['config','--local','brawl.testRoot'],{encoding:'utf8'}).trim();
const {chromium} = require(require.resolve('playwright',{paths:[qa,__dirname]}));
const [front,back]=JSON.parse(execFileSync('python',['-X','utf8','-c',
  "import sys,json;sys.path.insert(0,'dev/team');from layout import ports;print(json.dumps(ports('integration')[:2]))"],{encoding:'utf8'}));
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--host-resolver-rules=MAP localhost 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1']});
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  const snap=name=>p.screenshot({path:path.join(qa,'team','journal-'+name+'.png')});
  try {
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
    p.on('requestfailed',r=>errors.push(r.url()));
    const site='http://localhost:'+front, api='http://127.0.0.1:'+back;
    await p.route('**/*',r=>{
      const u=new URL(r.request().url());
      if (![site,api].includes(u.origin)) return r.abort();
      if(u.pathname==='/api/register')return r.continue({headers:{...r.request().headers(),'cf-connecting-ip':'10.64.'+Math.floor(Math.random()*200)+'.61'}});
      return r.continue();
    });
    await p.addInitScript(()=>{
      for(const k of ['counted','kai','townIntro'])localStorage.setItem('qsj.'+k,'1');
      localStorage.setItem('qsj.nick','小旅行家');
    });
    const tap=s=>p.locator(s).tap({timeout:5000});
    async function enter(restoredBag) {
      await p.goto(site+'/?relay=local',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>window.Q?.prof?.token());
      // This test character owns the same test items at reconnect, before renderBar validates equipment.
      if (restoredBag) await p.evaluate(bag=>{
        const wallet=Q.prof.wallet;
        Q.prof.wallet=w=>{Q.prof.wallet=wallet;wallet({...w,bag});};
      },restoredBag);
      await p.evaluate(()=>void Q.openTown());
      await p.waitForFunction(()=>window.Q?.town?.world.online());
      await tap('#townAvatar');
      await p.locator('.tjSheet').waitFor({timeout:4000});
    }
    const inventory=bag=>p.evaluate(bag=>{Q.prof.wallet({bag,coins:0});Q.play.changed()},bag);
    const selected=k=>p.locator('[data-equip="'+k+'"]').getAttribute('aria-pressed');
    const bag={wsword:1,isword:1,axe:1,sickle:1,pick:1,bike:1,scooter:1,car:1};
    await enter();
    await p.waitForTimeout(500);
    await snap('empty');
    await p.keyboard.press('p');
    await p.keyboard.press('p');
    await tap('[data-make=pick]');
    assert.ok(await p.locator('.tjTarget [data-r=pick]').isVisible());
    await tap('#townBag [data-tab=gear]');
    await inventory(bag);
    assert.equal(await selected('auto'),'true');
    await tap('[data-equip=wsword]');
    assert.equal(await selected('wsword'),'true');
    for(const [width,height] of [[844,390],[568,320],[1280,720]]) {
      await p.setViewportSize({width,height});
      await p.waitForTimeout(250);
      await snap('gear'+width);
      assert.ok(await p.locator('#townBag [data-close]').evaluate(b=>{
        const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }));
      assert.ok(await p.locator('#townBag > div').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await tap('#townBag [data-tab=trips]');
      await p.waitForTimeout(250);
      await snap('trips'+width);
      assert.equal(await p.locator('[data-guide]').count(),4);
      await tap('#townBag [data-tab=gear]');
    }
    await tap('#townBag [data-close]');
    // Single local dummy target for the actual attack handler. No kills or rewards.
    const hit=()=>p.evaluate(()=>{
      const m=Q.town._me;
      const target={x:m.x+0.6,y:m.y,hp:10,st:'idle',dead:false};
      Q.play.mobs.set('dummy',target);
      try {Q.play.step(0,0,true);Q.play.use();return 10-target.hp;}
      finally {Q.play.mobs.delete('dummy');Q.play.step(0,0,true);}
    });
    assert.equal(await hit(),2);
    await p.keyboard.press('Digit5');
    await p.keyboard.press('p');
    assert.equal(await selected('isword'),'true');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(1000);
    assert.equal(await hit(),4);
    await tap('#townAvatar'); await tap('[data-equip=hand]');
    await p.keyboard.press('Escape'); await p.waitForTimeout(1000);
    assert.equal(await hit(),1);
    await tap('#townAvatar'); await tap('[data-equip=wsword]');
    await tap('#townBag [data-tab=trips]');
    await tap('[data-guide=lukang-street]');
    assert.match(await p.locator('#townMini small').innerText(),/鹿港老街/);
    await p.evaluate(()=>{
      const q=Q.town._me, {x,y}=q;
      try {
        for(const h of Q.map.journal()){
          q.x=h.place.x+.5;q.y=h.place.y+.5;
          Q.map.step(.25); Q.map.step(.25);
        }
      }finally{q.x=x;q.y=y;}
    });
    assert.equal(await p.evaluate(()=>Q.map.journal().filter(i=>i.visited).length),4);
    await enter(bag);
    assert.equal(await p.evaluate(()=>Q.map.journal().filter(i=>i.visited).length),4);
    assert.equal(await selected('wsword'),'true');
    await inventory({isword:1});
    assert.equal(await selected('auto'),'true');
    assert.deepEqual(errors,[]);
    console.log('PASS 3 viewports, craft target, 2/4/1 damage, gear, waypoint, four visits, refresh, removal');
  } catch(e) {
    await snap('error');
    console.error(errors.slice(0,5)); throw e;
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
