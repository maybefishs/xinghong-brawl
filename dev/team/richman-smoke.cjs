// Run against dev/team/lab.py only. Each player lives in a separate browser context.
const assert=require('node:assert/strict');
const path=require('node:path');
const qa=require('node:child_process').execFileSync('git',['config','--local','brawl.testRoot'],{encoding:'utf8'}).trim();
const {chromium}=require(require.resolve('playwright',{paths:[qa]}));
const origin='http://localhost:8660';
const url=origin+'/js/richman/index.html?relay=local';
const shot=(p,name)=>p.screenshot({path:path.join(qa,'richman-'+name+'.png'),fullPage:true,animations:"disabled"});
const key=k=>'[data-key="'+k+'"]';
const errors=[];
async function open(browser,mobile=false){
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},serviceWorkers:'block'});
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  p.on('response',r=>{if(r.status()>=400) errors.push(r.url());});
  p.setDefaultTimeout(12000);
  await p.goto(url);
  await p.waitForSelector(key('solo'));
  return p;
}
async function play(p,selector){
  await p.waitForSelector(selector);
  await p.locator(selector).first().evaluate(b=>b.click());
  await p.locator(key('lock')).evaluate(b=>b.click());
}
async function loop(players,n){
  for(let k=0;k<n;k++){
    if(errors.length)throw new Error(errors[0]);
    await Promise.all(players.map(p=>play(p,key('route:go'))));
    await Promise.all(players.map(p=>play(p,key('action:cash'))));
    if(k<n-1) await Promise.all(players.map(async p=>{
      await p.waitForSelector('.summary');
      await p.locator(key('lock')).evaluate(b=>b.click());
    }));
  }
  await Promise.all(players.map(p=>p.waitForSelector('.finish')));
  const scores=await Promise.all(players.map(p=>p.locator('.ranks').textContent()));
  assert.equal(new Set(scores).size,1);
}
async function classic(b){
  const h=await open(b,true),g=await open(b);
  await shot(h,'basic-menu');
  await h.click(key('solo'));await h.waitForSelector(key('classic:roll'));
  await shot(h,'basic-map');
  await h.click(key('town:1'));await h.click(key('close'));
  await h.click(key('help'));await h.click(key('close'));
  await h.click(key('rank'));await h.click(key('close'));
  const seen=new Set();
  const step=async(p,phase)=>{
    const btn=p.locator('#decision button').first();
    await btn.waitFor();
    const action=await btn.getAttribute('data-key');
    if(phase==='act'){
      const type=await p.locator('.fee').count()?((await p.locator('.fee').innerText()).includes('−')?'fee':'waived'):action.slice(8);
      if(!seen.has(type)){seen.add(type);await shot(p,'classic-'+type);}
      assert(['classic:buy','classic:upgrade','classic:flip','classic:pass'].includes(action));
    }else assert.equal(action,'classic:'+phase);
    await btn.evaluate(b=>b.click());
  };
  for(let i=0;i<8;i++){
    if(i===0)await step(h,'roll');
    await step(h,'act');
    if(i<7)await step(h,'next');
  }
  await h.waitForSelector('.finish');await h.click(key('exit'));
  await h.click('summary');await h.click(key('count:2'));await h.click(key('rounds:16'));await h.click(key('host'));
  const code=await h.locator('#code').innerText();
  await g.goto(url+'&room='+code);await g.waitForSelector('#code');
  await h.click(key('start'));await g.waitForSelector(key('classic:roll'));
  const both=[h,g];
  for(let i=0;i<16;i++){
    await Promise.all(both.map(p=>step(p,'roll')));
    await Promise.all(both.map(p=>p.waitForSelector('#decision button:not([data-key="classic:roll"])')));
    if(i===2){
      const before=await g.locator('.hud').innerText();
      await g.reload();await g.waitForSelector('#decision');assert.equal(await g.locator('.hud').innerText(),before);
    }
    await Promise.all(both.map(p=>step(p,'act')));
    if(i<15){
      await Promise.all(both.map(p=>p.waitForSelector(key('classic:next'))));
      for(const p of both)if(await p.locator('.flip').count()&&!seen.has('revealed')){
        seen.add('revealed');await shot(p,'classic-card');
      }
      await Promise.all(both.map(p=>step(p,'next')));
      await Promise.all(both.map(p=>p.waitForSelector(key('classic:roll'))));
    }
  }
  const scores=await Promise.all(both.map(p=>p.locator('.finish .ranks').innerText()));
  assert.equal(scores[0],scores[1]);
  await h.click(key('again'));await g.waitForSelector(key('classic:roll'));
  await Promise.all(both.map(p=>p.close()));
  console.log('classic solo and multiplayer passed',Array.from(seen));
}
async function solo(b){
  const p=await open(b,true);
  await p.setViewportSize({width:844,height:390});
  const lazy=[];
  p.on('request',r=>{if(r.url().includes('richman')) lazy.push(r.url());});
  await p.goto(origin+'/?relay=local');
  await p.waitForSelector('#btnRichman');
  assert.equal(lazy.length,0);
  await shot(p,'hub');
  assert(await p.locator('#btnWorld').isVisible());
  await p.click('#btnRichman');
  await p.waitForSelector(key('solo'));
  await p.setViewportSize({width:390,height:844});
  await shot(p,'menu');
  await p.click(key('mode:pro'));await p.click(key('rounds:8'));await p.click(key('solo'));
  assert.equal(await p.locator('.tile').count(),26);
  await shot(p,'map');
  await p.click(key('town:3'));await p.click(key('close'));
  await p.click(key('route:go'));await p.click(key('lock'));
  await p.waitForSelector(key('action:cash'));await shot(p,'act');
  await p.click(key('action:cash'));await p.click(key('lock'));
  await p.waitForSelector('.summary');await p.reload();
  await p.waitForSelector('.summary');
  await p.click(key('lock'));
  await p.setViewportSize({width:1280,height:800});await shot(p,'desktop');
  await loop([p],7);await p.click(key('swap'));await p.click(key('quit'));await p.click(key('exit'));
  await p.waitForSelector(key('solo'));
  await shot(p,'home');
  await p.close();
  console.log('solo passed');
}
async function conflict(b){
  const players=await Promise.all([open(b),open(b,true),open(b)]);
  const [host,guest,rival]=players;
  await host.click(key('mode:pro'));await host.click(key('count:3'));await host.click(key('rounds:8'));await host.click(key('host'));
  const code=await host.locator('#code').innerText();
  for(const p of [guest,rival]){
    await p.goto(url+'&room='+code);await p.waitForSelector('#code');
  }
  await host.click(key('start'));
  const t=(await host.locator('.tile.here').getAttribute('data-key')).split(':')[1];
  async function direct(p){
    await p.click(key('town:'+t));await p.click(key('route:to'+t));await p.click(key('lock'));
  }
  const done=async()=>Promise.all(players.map(async p=>{
    await p.waitForSelector('.summary');await p.click(key('lock'));
  }));
  await Promise.all([play(host,key('route:go')),direct(guest),direct(rival)]);
  await host.click(key('action:cash'));await host.click(key('guard'));await host.click(key('def:'+t));
  await host.click(key('lock'));await host.waitForSelector('.wait');
  await guest.reload();await guest.waitForSelector(key('action:raid0'));
  assert(!(await guest.locator('body').innerText()).includes('抵銷強攻'));
  await rival.click(key('action:raid0'));await rival.click(key('boost'));await rival.click(key('lock'));
  await play(guest,key('action:raid0'));
  await host.waitForSelector('.summary');
  assert.match(await host.locator('.summary').innerText(),/抵銷強攻/);
  await done();
  await Promise.all([play(host,key('route:go')),direct(guest),play(rival,key('route:go'))]);
  await Promise.all([play(host,key('action:cash')),play(guest,key('action:help0')),play(rival,key('action:cash'))]);
  await done();
  await Promise.all([play(host,key('route:pair0')),play(guest,key('route:pair0')),play(rival,key('route:go'))]);
  await Promise.all([play(host,key('action:share')),play(guest,key('action:take')),play(rival,key('action:cash'))]);
  await host.waitForSelector('.summary');await guest.waitForSelector('.summary');
  assert.match(await host.locator('.summary').innerText(),/分案 \+\$500/);
  assert.match(await guest.locator('.summary').innerText(),/獨拿 \+\$2500/);
  await rival.click(key('quit'));await rival.click(key('exit'));await rival.waitForSelector(key('solo'));
  await Promise.all([host,guest].map(p=>p.click(key('lock'))));
  await host.waitForSelector(key('route:go'));
  await loop([host,guest],5);
  await Promise.all(players.map(p=>p.close()));
  console.log('guard, contested raid, reload, private chain, exit and bot substitution passed');
}
async function multi(b,times){
  const players=await Promise.all(Array.from({length:8},(_,i)=>open(b,!!(i%2))));
  const host=players[0];
  await host.click(key('mode:pro'));await host.click(key('count:8'));await host.click(key('rounds:8'));await host.click(key('host'));
  const code=await host.locator('#code').innerText();
  console.log('room',code);
  await Promise.all(players.slice(1).map(async p=>{
    await p.click(key('join'));await p.fill('#roomCode',code);await p.click(key('enter'));await p.waitForSelector('#code');
  }));
  await host.waitForFunction(()=>!document.querySelector('.seats').textContent.includes('候補'));
  const late=await open(b);
  await late.goto(url+'&room='+code);await late.waitForFunction(()=>document.querySelector('#error')?.textContent.includes('滿'));
  await late.close();
  await host.click(key('start'));
  await Promise.all(players.map(p=>p.waitForSelector('.board')));
  await players[5].reload();await players[5].waitForSelector('.board');
  await host.reload();await host.waitForSelector('.board');
  await host.waitForFunction(()=>!document.body.innerText.includes('重連中') && document.querySelector('#time')?.textContent.includes('/8'));
  await Promise.all(players.map(p=>p.waitForSelector(key('route:go'))));
  for(let i=0;i<times;i++){
    if(i){await host.click(key(i%2?'again':'swap'));await Promise.all(players.map(p=>p.waitForSelector('.board')));}
    await Promise.all(players.map(p=>p.evaluate(()=>new Promise((ok,no)=>{
      const fail=setTimeout(()=>{observer.disconnect();no(Error('stalled '+document.body.innerText.slice(-100)));},60000);
      let steps=0;
      function tick(){
        const el=k=>document.querySelector('[data-key="'+k+'"]');
        if(document.querySelector('.finish')){
          observer.disconnect();clearTimeout(fail);
          if(steps!==23) no(Error('missing inputs '+steps));else ok();return;
        }
        if(!el('lock')||el('lock').dataset.sent) return;
        if(el('route:go'))el('route:go').click();
        else if(el('action:cash'))el('action:cash').click();
        else if(!document.querySelector('.summary')) return;
        el('lock').dataset.sent='1';steps++;el('lock').click();
      }
      const observer=new MutationObserver(()=>{if(!elSent())tick();});
      function elSent(){return document.querySelector('[data-key="lock"]')?.dataset.sent;}
      observer.observe(document.querySelector('main'),{childList:true,subtree:true});
      tick();
    }))));
    const scores=await Promise.all(players.map(p=>p.locator('.ranks').textContent()));
    assert.equal(new Set(scores).size,1);
    console.log('8 seats finished',i+1);
  }
  await shot(players[1],'winner');
}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--host-resolver-rules=MAP localhost 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  try{
    if(!process.argv[3]||process.argv[3]==='classic')await classic(b);
    if(!process.argv[3])await solo(b);
    if(!process.argv[3] || process.argv[3]==='conflict')await conflict(b);
    if(+process.argv[2])await multi(b,+process.argv[2]);
    assert.deepEqual(errors,[]);
  }catch(err){
    console.error(err);
    for(const c of b.contexts())for(const p of c.pages())console.error((await p.locator('body').innerText()).slice(-200));
    process.exitCode=1;
  }finally{await b.close();}
})();
