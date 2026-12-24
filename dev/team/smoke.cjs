// Run from integration with all four labs started. Uses synthetic local profiles only.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const qa = execFileSync('git',['config','--local','brawl.testRoot'],{encoding:'utf8'}).trim();
const {chromium} = require(require.resolve('playwright',{paths:[qa,__dirname]}));
const configs = JSON.parse(execFileSync('python',['-X','utf8','-c',
  "import sys,json; sys.path.insert(0,'dev/team'); from layout import *; print(json.dumps([[s,*ports(s)] for s in SEATS]))"],{encoding:'utf8'}));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--host-resolver-rules=MAP localhost 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1']});
 const errors=[];
 try {
   const mobile=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,serviceWorkers:'block'});
   const desk=await browser.newContext({viewport:{width:1280,height:720},serviceWorkers:'block'});
   async function player([seat,port,api],ctx){
     const page=await ctx.newPage();
     page.setDefaultTimeout(60000);
     page.on('pageerror',e=>errors.push(seat+': '+e.message));
     const base='http://127.0.0.1:'+api;
     const site='http://localhost:'+port;
     await page.route('**/*',r=>{
       const url=new URL(r.request().url());
       if(![site,base].includes(url.origin)) { errors.push('outside '+url.origin); return r.abort(); }
       if(url.pathname==='/api/register')return r.continue({headers:{...r.request().headers(),'cf-connecting-ip':'10.38.'+Math.floor(Math.random()*200)+'.'+(ctx===mobile?1:2)}});
       return r.continue();
     });
     await page.addInitScript(n=>{for(const k of ['counted','kai','townIntro'])localStorage.setItem('qsj.'+k,'1');localStorage.setItem('qsj.nick',n)},seat);
     await page.goto(site+'/?relay=local',{waitUntil:'domcontentloaded'});
     await page.waitForFunction(()=>window.Q?.prof?.token());
     assert.equal(await page.evaluate(()=>Q.NET.relay),base.replace('http','ws'));
     await page.evaluate(()=>void Q.openTown());   // 物語先隱藏，沒有首頁按鈕
     await page.waitForFunction(()=>window.Q?.town?.world.online());
     return page;
   }
   const pages=await Promise.all(configs.map(c=>player(c,mobile)));
   const tokens=await Promise.all(pages.map(p=>p.evaluate(()=>Q.prof.token())));
   assert.equal(new Set(tokens).size,configs.length);
   for(const [i,[seat,port,api]] of configs.entries()){
     const p=pages[i];
     assert.equal(await p.evaluate(()=>Q.town._others.size),0);
     for(const [j,tok] of tokens.entries()){
       const r=await fetch('http://127.0.0.1:'+api+'/api/me',{headers:{Origin:'http://localhost:'+port,Authorization:'Bearer '+tok}});
       assert.equal(r.status,i===j?200:401,seat+' profile isolation '+j);
     }
     await p.screenshot({path:path.join(qa,'team',seat,'mobile.png')});
     console.log(seat,'isolated, 1 own profile, 3 foreign profiles rejected');
   }
   const viewer=await player(configs[1],desk), core=pages[1];
   await core.waitForFunction(id=>Q.town._others.has(id),await viewer.evaluate(()=>Q.prof.get().id));
   await core.locator('#townAct').tap();
   await core.locator('#townTalkChoices button').filter({hasText:'打招呼'}).first().tap();
   await viewer.waitForFunction(()=>[...Q.town._others.values()].some(o=>o.say?.includes('嗨')));
   await viewer.screenshot({path:path.join(qa,'team','core','desktop.png')});
   for(const i of [0,2,3])assert.equal(await pages[i].evaluate(()=>Q.town._others.size),0);
   await pages[2].goto('http://localhost:'+configs[2][1]+'/',{waitUntil:'domcontentloaded'});
   await pages[2].waitForFunction(()=>window.Q?.prof?.get()?.id);
   assert.ok(await pages[2].evaluate(tok=>Q.prof.token()===tok,tokens[2]));
   assert.equal(await pages[2].evaluate(()=>Q.NET.relay),'ws://127.0.0.1:'+configs[2][2]);
   assert.deepEqual(errors,[]);
   console.log('PASS mobile/desktop, live chat, isolated worlds, reload');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
