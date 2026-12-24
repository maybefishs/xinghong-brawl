const test=require('node:test'), assert=require('node:assert/strict');
global.window=global;
for(const f of ['data','richman/party-map','richman/party'])require('../js/'+f+'.js');
const X=window.Q.Party, M=window.Q.PartyMap, at=id=>M.tiles.findIndex(t=>t.id===id), ALL=[...X.COLLEAGUES,'kai'];

// 錢只會從銀行進出：檢查每一步現金都是非負整數、房子等級合法、每位同事全場只有一位。
function check(s){
  for(const p of s.players){
    assert(Number.isInteger(p.cash)&&p.cash>=0,'現金不合法 '+p.cash);
    assert(p.cards.length<=X.HAND&&p.rage>=0&&p.rage<=X.RAGE);
    assert(p.pos>=0&&p.pos<M.tiles.length);
  }
  assert.deepEqual(s.gifts.map(M.side),[0,1],'兩圈各要有一個紅包');
  const gods=[...s.gods.map(g=>g.k),...s.players.flatMap(p=>p.god?[p.god.k]:[])];
  assert.equal(new Set(gods).size,gods.length,'同一位神明出現兩次');assert(gods.every(k=>X.GODS[k]));
  for(const p of s.players){
    if(p.god)assert(p.god.left>=0&&p.god.left<=X.STAY,'神明待太久');
    assert(p.slow>=0&&p.slow<=2&&(p.bomb==null||p.bomb>0));
    if(p.stay){assert(p.stay.left>0&&M.tiles[p.pos].id===(p.stay.k==='jail'?'jail':p.pos===14?'hospital':'clinic'),'人不在醫院或看守所');assert(!p.ride&&!p.slow&&!p.seal&&p.bomb==null);}
    if(p.dress)assert(p.dress.k>=0&&p.dress.k<3&&p.dress.left>=0&&p.dress.left<=X.STAY);
  }
  assert.equal(new Set(s.folk.map(x=>x.k)).size,s.folk.length);assert(s.folk.length<=3);
  for(const [t,l] of s.lots.entries()){
    assert(l.owner==null||X.kind(t)==='lot','買到不能買的格子');
    assert.equal(l.owner==null,l.lv===0,'有主沒房或有房沒主');
    assert(l.lv>=0&&l.lv<=3);
  }
  const allies=[...s.players.flatMap(p=>p.allies),...s.roam.map(r=>r.c)];
  const rest=X.COLLEAGUES.filter(c=>!s.players.some(p=>p.c===c));
  assert.deepEqual(allies.sort(),rest.sort(),'夥伴多了或少了');
}
function game(seed,n,pick){
  const start=seed%ALL.length, chars=Array.from({length:n},(_,k)=>ALL[(start+k)%ALL.length]);
  let s=X.create(chars,seed*7919+1), steps=0;
  while(s.ask.k!=='over'){
    const list=X.options(s);
    assert(list.length,'沒有可做的事');
    s=X.act(s,pick?list[(seed*31+steps*17)%list.length]:X.cpu(s));
    check(s);
    assert(++steps<4000,'對局沒有結束');
  }
  return s;
}
const base=(chars=['jing','niu','qi','geng'])=>{
  const s=X.create(chars,5);
  s.roam=s.roam.map(r=>({...r,t:M.START}));s.gifts=[20,40];s.gods=[];s.folk=[];s.mounts=[];s.players.forEach(p=>{p.cards=[];p.pos=M.START;p.ride='scooter';});
  s.lots=s.lots.map(()=>({owner:null,lv:0,wrap:null}));
  return s;
};
// 用遙控骰子走固定步數，避開亂數。
const step=(s,t)=>{s.players[s.turn].cards=['dice'];s.played=false;return X.act(s,'card:dice:'+t);};

test('大富翁：二到八人的對局都會結束，每一步都合法',()=>{
  for(let seed=1;seed<=240;seed++)game(seed,2+seed%7,false);
});
test('大富翁：亂按也不會壞掉',()=>{
  for(let seed=1;seed<=160;seed++)game(seed,2+seed%7,true);
});
test('大富翁：不能做的動作會被拒絕',()=>{
  const s=base();
  for(const id of ['pay','rps:0','ult','card:wreck:1','card:nope'])assert.throws(()=>X.act(s,id));
});
test('大富翁：碰到別人，夥伴全部帶走、歪神丟給他',()=>{
  let s=base();
  s.players[1].pos=2;s.players[1].allies=['wen'];s.players[0].god={k:'jinx',left:2};s.roam=s.roam.filter(r=>r.c!=='wen');
  s=step(s,3);
  assert.deepEqual(s.players[0].allies,['wen']);
  assert.deepEqual(s.players[1].allies,[]);
  assert.equal(s.players[0].god,null);assert.equal(s.players[1].god.k,'jinx');
});
test('大富翁：拿到紅包，同一圈馬上再出現一個',()=>{
  let s=base();
  const t=at('huatan');
  s.gifts[0]=t;s.players[0].pos=5;
  const cash=s.players[0].cash;
  s=step(s,t);
  assert.equal(s.players[0].cash,cash+X.GIFT-X.cost(t,0));
  assert.equal(M.side(s.gifts[0]),0);assert.notEqual(s.gifts[0],t);assert.equal(s.gifts[1],40);
});
function landed(lv=2){
  let s=base();
  s.lots[3]={owner:1,lv,wrap:null};
  return step(s,3);
}
test('大富翁：猜拳贏兩次搶走房子，輸一次付雙倍',()=>{
  let s=landed();
  assert.equal(s.ask.k,'toll');
  const [a,b]=[s.players[0].cash,s.players[1].cash], fee=s.ask.fee;
  s=X.act(s,'duel');s=X.act(s,'bet:0');s=X.act(s,'bet:1');
  const tie=X.act(X.act(s,'rps:0'),'rps:0');
  assert.equal(tie.ask.k,'rps','平手要重來');
  const lose=X.act(X.act(s,'rps:0'),'rps:1');
  assert.equal(lose.players[0].cash,a-fee*2);
  assert.equal(lose.players[1].cash,b+fee*2);
  assert.equal(lose.players[3].cash,2000+X.BET,'押中的人領獎金');
  let win=X.act(X.act(s,'rps:1'),'rps:0');
  assert.equal(win.ask.k,'greed');
  assert.equal(win.players[0].cash,a);
  win=X.act(X.act(X.act(win,'more'),'rps:1'),'rps:0');
  assert.deepEqual(win.lots[3],{owner:0,lv:2,wrap:null});
  const greedy=X.act(X.act(X.act(X.act(X.act(s,'rps:1'),'rps:0'),'more'),'rps:0'),'rps:1');
  assert.equal(greedy.players[0].cash,a-fee*2);
  assert.equal(greedy.lots[3].owner,1);
});
test('大富翁：錢不夠就賣房，賣光也不出局',()=>{
  let s=landed(3);
  s.players[0].cash=100;s.lots[16]={owner:0,lv:1,wrap:null};
  s=X.act(s,'pay');
  assert.equal(s.players[0].cash,0);
  assert.equal(s.lots[16].owner,null);
  assert.equal(s.ask.k,'turn');
});
test('大富翁：想得美擋下整人卡，卡片用掉',()=>{
  let s=base();
  s.lots[16]={owner:1,lv:2,wrap:null};s.players[0].cards=['wreck'];s.players[1].cards=['nope'];
  s=X.act(s,'card:wreck:1');
  assert.deepEqual([s.ask.k,s.ask.i],['nope',1]);
  const hit=X.act(s,'take');s=X.act(s,'nope');
  assert.equal(s.lots[16].lv,2);assert.deepEqual(s.players[1].cards,[]);
  assert.equal(hit.lots[16].lv,1);assert.equal(hit.players[1].rage,1);
});
test('大富翁：包膜的租金改付給小昕，屋主自己踩到也要付',()=>{
  const s=base(['xin','niu','qi','geng']);
  s.lots[16]={owner:1,lv:2,wrap:null};s.players[0].rage=X.RAGE;
  const w=X.act(s,'ult');
  assert.equal(X.toll(w,w.players[1],16).to,0);
  assert.equal(X.toll(w,w.players[2],16).to,0);
  assert.equal(X.toll(w,w.players[0],16),null);
});
test('大富翁：補件章讓別人收不到租，輪回靖雯就解除',()=>{
  let s=base();
  s.lots[16]={owner:1,lv:2,wrap:null};s.players[0].rage=X.RAGE;
  s=X.act(s,'ult');
  assert.equal(X.toll(s,s.players[2],16),null);
  while(!(s.turn===0&&s.round===2))s=X.act(s,X.cpu(s));
  assert.equal(s.stamp,null);
});

// 畫面只靠 events 演出，照著 events 重播一次，現金、位置、房子、怒氣、夥伴、紅包都要跟真正的狀態一樣。
test('大富翁：畫面照著 events 演，結果跟真正的狀態一樣',()=>{
  for(let g=0;g<60;g++){
    const chars=Array.from({length:4},(_,k)=>ALL[(g+k)%ALL.length]);
    let s=X.create(chars,g*104729+7), steps=0;
    while(s.ask.k!=='over'&&steps++<4000){
      const v=structuredClone(s), list=X.options(s), id=g%2?list[(g*31+steps*17)%list.length]:X.cpu(s);
      s=X.act(s,id);
      for(const e of s.events)X.replay(v,e);
      const pic=z=>({p:z.players.map(q=>[JSON.stringify(z.mounts),q.cash,q.pos,q.rage,[...q.allies].sort(),q.god?.k??null,q.god?.big??null,q.slow,q.bomb,q.seal,q.stay,q.ride,q.dress?.k??null,q.omen,q.bloom,q.free,[...q.cards].sort()]),l:z.lots.map(l=>[l.owner,l.lv,l.wrap?.by??null]),gods:z.gods,folk:z.folk,roam:[...z.roam].sort((a,b)=>a.c<b.c?-1:1),drops:z.drops,gifts:z.gifts});
      assert.deepEqual(pic(v),pic(s),'第 '+steps+' 步「'+id+'」：'+s.events.map(e=>e.k).join(' '));
    }
  }
});

test('大富翁地圖：48 格、26 鄉鎮、13 地標，走法跟距離對得上',()=>{
  const count=k=>M.tiles.filter(t=>t.kind===k).length;
  assert.deepEqual([M.tiles.length,count('lot'),count('spot'),count('chance'),count('fate'),count('card'),count('start')],[48,26,13,3,3,2,1]);
  assert.equal(new Set(M.at.map(String)).size,48,'格位重疊');
  assert.equal(new Set(M.tiles.filter(t=>t.kind==='lot').map(t=>t.id)).size,26);
  assert.deepEqual(M.tiles.filter(t=>t.kind==='spot').map(t=>t.id).sort(),Object.keys(X.SPOTS).sort());
  for(const z of Object.keys(M.ZONES))assert(M.tiles.filter(t=>t.zone===z).length>=3,z);
  for(let a=0;a<48;a++){
    // 用廣度優先走一遍，對照 ahead 的算式
    const d=Array(48).fill(-1),q=[a];d[a]=0;
    while(q.length){const t=q.shift();for(const w of [0,1]){const n=M.next(t,w);if(d[n]<0){d[n]=d[t]+1;q.push(n);}}}
    for(let b=0;b<48;b++)assert.equal(M.ahead(a,b),d[b],a+'→'+b);
    for(const w of [0,1]){
      const [x,y]=M.at[a],[u,v]=M.at[M.next(a,w)];
      assert.equal(Math.abs(x-u)+Math.abs(y-v),1,'下一格不相鄰 '+a);
    }
    if(a!==M.START)assert([0,1].some(w=>M.next(M.prev(a),w)===a));
    if(M.side(a)!=null)assert.equal(M.twin(M.twin(a)),a);
  }
});
test('大富翁：走到路口要選邊，選了才繼續走',()=>{
  let s=base();s.players[0].pos=5;
  s=X.act(s,'roll');
  while(s.ask.k!=='way'){s=base();s.players[0].pos=5;s.rng+=99991*(1+Math.floor(Math.random()*9999));s=X.act(s,'roll');}
  assert.equal(s.players[0].pos,M.FORK);
  const {left,to}=s.ask;
  assert.equal(left,s.dice[0]+s.dice[1]-2);
  for(const w of [0,1]){
    assert.equal(M.side(to[w]),w);
    const n=X.act(s,'way:'+w),steps=n.events.filter(e=>e.k==='step');
    assert.equal(steps[left-1].t,to[w]);assert.equal(M.side(steps[0].t),w);
  }
});
test('大富翁：同商圈有兩棟，過路費雙倍，花季再雙倍',()=>{
  const s=base(),lots=M.tiles.flatMap((t,i)=>t.zone==='lukang'?[i]:[]),t=at('lukang');
  lots.forEach(i=>{s.lots[i]={owner:1,lv:1,wrap:null};});
  for(const i of lots)if(i!==t)s.lots[i].owner=2;
  const one=X.rent(s,t);
  s.lots[lots[1]].owner=1;assert.equal(X.rent(s,t),one*(lots[1]===t?1:2));s.lots.forEach((l,i)=>{if(lots.includes(i))l.owner=1;});assert.equal(X.rent(s,t),one*2);
  s.players[1].bloom=true;assert.equal(X.rent(s,t),one*4);
});
// 站到地標前一格，用遙控骰子踩上去。
const visit=(id,set)=>{const s=base();s.players[0].pos=M.prev(at(id));set?.(s);return step(s,at(id));};
test('大富翁：十三個地標各自的效果',()=>{
  const cash=s=>s.players.map(p=>p.cash);
  let s=visit('sugar',s=>s.players.forEach(p=>{p.rage=2;}));
  assert.deepEqual(s.players.map(p=>p.rage),[2,0,0,0]);
  s=visit('buddha',s=>{s.players[0].god={k:'poor',left:3};s.players[2].cash=9000;});assert.deepEqual([s.players[0].god,s.players[2].god.k],[null,'jinx']);
  s=visit('depot',s=>{s.players[1].pos=at('hemei');});assert.deepEqual([s.ask.k,s.ask.id],['who','depot']);
  s=X.act(s,'who:1');assert.equal(s.players[1].pos,M.twin(at('hemei')));assert.equal(s.turn,1);
  for(const id of ['hospital','clinic','jail']){
    s=visit(id);assert.equal(s.ask.k,'hire');assert.equal(X.act(s,'leave').turn,1);
    assert(!X.options(s).some(o=>o.startsWith('hire:thief')),'沒有卡片可以偷');
  }
  s=visit('hospital',s=>{s.lots[3]={owner:2,lv:2,wrap:null};});s=X.act(s,'hire:thug:2');
  assert.deepEqual([s.lots[3].lv,s.players[2].pos,s.players[2].stay,cash(s)[0]],[1,at('hospital'),{k:'hospital',left:1},2000-X.HIRES.thug.fee]);
  s=X.act(visit('jail'),'hire:robber:1');assert.deepEqual(cash(s),[2000-X.HIRES.robber.fee+400,1600,2000,2000]);
  s=X.act(visit('clinic'),'hire:spy:3');assert.equal(s.players[3].seal,'spy');
  assert.equal(visit('jail',s=>{s.players[0].cash=100;}).turn,1,'請不起就跳過');
  s=visit('market');{const b=s.events.find(e=>e.k==='balloon');assert(b.n>=1&&b.n<=6);assert.equal(cash(s)[0],2000+b.n*200);}
  s=visit('mazu',s=>{s.players[1].pos=at('fuxing');});
  assert.equal(s.players[0].pos,M.START);assert.equal(cash(s)[1],1800);assert.equal(cash(s)[0],2000+200*3+X.SALARY,'公司裡的兩位也要包紅包');
  s=visit('glass',s=>{s.players[3].pos=at('erlin');});s=X.act(s,'who:3');
  assert.deepEqual([s.players[0].pos,s.players[3].pos],[at('erlin'),at('glass')]);
  s=visit('hsr');assert.equal(X.options(s).length,48);
  assert.equal(X.act(s,'stay').players[0].cash,2000);
  s=X.act(s,'ride:'+at('hemei'));assert.equal(s.players[0].pos,at('hemei'));assert.equal(s.lots[at('hemei')].owner,0);assert.equal(cash(s)[0],2000-X.FARE-X.cost(at('hemei'),0));
  assert.equal(visit('hsr',s=>{s.players[0].cash=100;}).turn,1,'錢不夠就跳過');
  s=visit('canal',s=>{s.players[1].pos=at('yuanlin');s.players[2].pos=at('xizhou');s.players[3].pos=at('hemei');});
  assert.deepEqual(s.players.map(p=>p.pos),[at('canal'),5,at('hsr'),at('hemei')]);
  s=visit('lighthouse',s=>{s.gifts[1]=30;s.players[2].pos=44;});assert.equal(s.gifts[1],45,'有人站著就再往前');
  s=visit('flower');assert.equal(s.players[0].bloom,true);
  while(!(s.turn===0&&s.round===2))s=X.act(s,X.cpu(s));
  assert.equal(s.players[0].bloom,false);
});
test('大富翁：被送到別人的房子要付過路費，自己的不用',()=>{
  const t=M.twin(at('hemei')),run=owner=>X.act(visit('depot',s=>{s.players[1].pos=at('hemei');s.lots[t]={owner,lv:2,wrap:null};}),'who:1').players.map(p=>p.cash);
  const fee=X.rent({lots:Object.assign(base().lots,{[t]:{owner:2,lv:2,wrap:null}}),players:base().players},t);
  assert.deepEqual(run(2),[2000,2000-fee,2000+fee,2000]);
  assert.deepEqual(run(1),[2000,2000,2000,2000]);
});
test('大富翁：開局每人兩棟鄉下透天，一樣值錢',()=>{
  for(let n=2;n<=8;n++){
    const s=X.create(X.COLLEAGUES.slice(0,n),n*77),sum=s.players.map(p=>X.total(s,p.i)-p.cash);
    assert(s.players.every(p=>X.mine(s,p.i).length===X.HOMES));assert.equal(new Set(sum).size,1);
  }
});
test('大富翁地圖：每棟建築有自己的位置，不會蓋在路上，也不會互相疊住',()=>{
  const road=new Set(M.at.map(String)), spots=M.tiles.map((x,t)=>x.art?M.plot[t]:null).filter(Boolean);
  assert.equal(spots.length,40);
  spots.forEach((p,i)=>{
    assert.ok(!road.has(String(p)),'蓋在路上：'+p);
    spots.slice(i+1).forEach(q=>assert.ok(Math.max(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))>=1,'疊在一起：'+p+' '+q));
  });
  M.tiles.forEach((x,t)=>{if(x.art)assert.ok(Math.hypot(M.plot[t][0]-M.at[t][0],M.plot[t][1]-M.at[t][1])<1.6,x.name+'離自己的格子太遠');});
});
// 站到別人的房子上，看神明有沒有發威。
const with_=(k,big,set)=>{const s=base();s.lots[3]={owner:1,lv:2,wrap:null};s.players[0].god={k,big,left:3};set?.(s);return step(s,3);};
const land0=s=>{s.lots[3]={owner:null,lv:0,wrap:null};};
test('大富翁：好神明的效果，大神比小神強',()=>{
  const fee=X.rent(with_('tiger'),3);
  let s=with_('wealth',true);assert.deepEqual([s.turn,s.players[0].cash,s.lots[3].owner],[1,2000,1],'大財神免付');
  assert.equal(with_('wealth',false).ask.fee,fee/2,'小財神半價');
  s=with_('earth');assert.deepEqual([s.lots[3].owner,s.lots[3].lv,s.players[0].god.k],[0,2,'earth'],'土地公占下來，三回合內都有效');
  s=with_('tiger',false,s=>{s.lots[1]={owner:2,lv:1,wrap:null};s.lots[2].owner??=null;});assert.deepEqual([s.players[0].cash,s.players[1].cash,s.players[2].cash],[2300,1850,1850],'經過誰的房子就咬誰');
  s=with_('luck',true,land0);assert.deepEqual([s.players[0].cash,s.lots[3].lv],[2000-X.cost(3,0),2],'大福神多送一層');
  s=with_('angel',false,s=>{s.lots[1]={owner:2,lv:1,wrap:null};});assert.deepEqual([s.lots[1].lv,s.lots[3].lv],[2,3],'天使沿路加蓋，別人的也會');
  s=base();s.players[0].god={k:'prince',left:3};assert.equal(X.act(s,'roll').events.find(e=>e.k==='dice').d.length,3);
});
test('大富翁：歪神的效果，以及三回合後離開',()=>{
  const fee=with_('tiger').ask.fee;
  assert.equal(with_('poor',true).ask.fee,fee*2);assert.equal(with_('poor',false).ask.fee,fee*1.5);
  let s=with_('jinx',true,land0);assert.deepEqual([s.lots[3].owner,s.players[0].cash],[null,2000],'大衰神一定蓋不成');
  s=with_('devil',false,s=>{s.lots[1]={owner:0,lv:1,wrap:null};});assert.deepEqual([s.lots[1].owner,s.lots[3].lv],[null,1],'惡魔連自己的也拆');
  s=base();s.players[0].pos=20;s.gifts=[25,40];s.players[0].god={k:'imp',left:3};s=X.act(s,'roll');
  assert.equal(s.events.filter(e=>e.k==='step')[0].t,19,'魔神仔倒退走');
  s=base();s.players[0].pos=M.FORK+1;s.players[0].god={k:'imp',left:3};s=X.act(s,'roll');
  assert(s.ask.k!=='way'&&s.events.filter(e=>e.k==='step').length>=2,'倒退走過路口不用選邊');
  s=base();s.players[1].god={k:'aunt',left:3};s.players[1].allies=['wen'];s.roam=s.roam.filter(r=>r.c!=='wen');s.players[0].pos=10;
  s=step(s,12);assert.deepEqual(s.players[1].allies,[]);assert(s.roam.some(r=>r.c==='wen'),'被叼走的夥伴回到地圖上');
  s=base();s.players[1].god={k:'death',left:0};s.players[0].pos=10;s=step(s,12);
  assert.deepEqual([s.players[1].god,s.players[1].pos,s.turn],[null,at('hospital'),2],'死神時間到就住院');
  s=X.act(s,X.cpu(s));while(s.turn!==1||s.ask.k!=='turn'||s.ask.i!==1){s=X.act(s,X.cpu(s));assert(s.round<4);}
  assert.equal(s.players[1].stay,null,'住院停一回合就出來');
});
test('大富翁：附身當下的好處和壞處',()=>{
  const got=(k,big)=>{const s=base();s.players[0].pos=10;s.players[0].cards=['dice','pit','cone'];s.gods=[{k,big,t:12}];s.lots[12]={owner:0,lv:3,wrap:null};return step2(s,12);};
  const step2=(s,t)=>X.act(s,'card:dice:'+t);
  assert.equal(got('wealth',true).players[0].cash,3000);assert.equal(got('wealth',false).players[0].cash,2500);
  assert.equal(got('luck',false).players[0].cards.length,3);
  assert.deepEqual(got('poor',true).players.map(p=>p.cash),[1100,2300,2300,2300]);assert.equal(got('poor',false).players[0].cash,1700);
  assert.equal(got('jinx',true).players[0].cards.length,1);
});
test('大富翁：路人，野狗咬人、警察攔車、工程車擋路、乞丐、扒手、造型師',()=>{
  const met=(k,set)=>{const s=base();s.players[0].pos=10;s.folk=[{k,t:11}];set?.(s);return step(s,13);};
  let s=met('dog');assert.deepEqual([s.players[0].pos,s.players[0].stay?.k,s.turn],[at('hospital'),'hospital',1]);
  s=met('dog',s=>{s.players[0].ride='car';});assert.equal(s.players[0].pos,13);assert.equal(s.folk.length,0,'跑車撞飛野狗');
  s=met('cop',s=>{s.players[0].ride=null;});assert.equal(s.players[0].cash,2000,'走路沒事');
  s=met('cop',s=>{s.players[0].ride='scooter';});assert.deepEqual([s.players[0].cash,s.players[0].ride],[1500,null]);
  s=met('crew');assert.equal(s.players[0].pos,11,'被工程車擋住');
  assert.equal(met('beggar').players[0].cash,1800);assert.equal(met('thief').players[0].cash,1700);
  s=met('stylist');assert.deepEqual([s.ask.k,s.players[0].pos,X.options(s).length],['stylist',11,12],'停下來選人');
  s=X.act(s,'look:2:1');assert.deepEqual([s.players[2].dress.k,s.players[0].pos],[1,13],'選完把剩下的步數走完');
  s=base();s.lots[3]={owner:1,lv:2,wrap:null};assert(X.toll(s,s.players[0],3));s.folk=[{k:'crew',t:3}];assert.equal(X.toll(s,s.players[0],3),null,'施工中收不到過路費');
});
test('大富翁：算命師，擲骰或塞紅包，吉凶跟三回合',()=>{
  const meet=()=>{const s=base();s.players[0].pos=10;s.players[1].pos=40;s.folk=[{k:'seer',t:11}];s.lots[12]={owner:0,lv:3,wrap:null};return step(s,12);};
  let s=meet();assert.equal(s.ask.k,'seer');
  const dice=X.act(s,'cast:1').events.find(e=>e.k==='tell');assert(dice.die>=1&&dice.die<=6&&dice.i===1);
  s=X.act(s,'bribe:1:4');assert.deepEqual([s.players[0].cash,s.players[0].pos,s.turn],[2000-X.SEER,12,1]);
  assert.deepEqual([s.players[1].cash,s.players[1].omen],[1400,{k:4,left:2}],'輪到他就開始應驗');
  s=X.act(meet(),'bribe:0:0');assert.deepEqual(s.players[0].omen,{k:0,left:3});
  s=meet();s.players[0].cash=100;assert.equal(X.options(s).length,4,'塞不起紅包就只能擲骰');
  // 直接飛到算命師那格也要問
  s=base(['wen','niu','qi','geng']);s.players[0].rage=X.RAGE;s.folk=[{k:'seer',t:12}];s=X.act(s,'ult:12');assert.equal(s.ask.k,'seer');s=X.act(s,'cast:2');assert.deepEqual([s.turn,s.ask.k,s.lots[12].owner],[0,'turn',0]);
});
test('大富翁：打完十回合，冠軍幫最後一名挑造型才公布結果',()=>{
  let s=X.create(['jing','niu','qi','geng'],9);while(s.ask.k!=='crown')s=X.act(s,X.cpu(s));
  const r=X.rank(s);assert.deepEqual([s.ask.i,s.ask.to],[r[0].i,r.at(-1).i]);
  s=X.act(s,'crown:2');assert.equal(s.ask.k,'over');assert.equal(s.players[r.at(-1).i].dress.k,2);assert.deepEqual(X.rank(s),r);
});
test('大富翁：看守所，蹲兩回合或繳保釋金，關著收不到過路費',()=>{
  let s=hit('frame',s=>{s.lots[3]={owner:1,lv:2,wrap:null};});
  assert.deepEqual([s.players[1].pos,s.players[1].stay],[at('jail'),{k:'jail',left:X.JAIL}]);assert.equal(X.toll(s,s.players[0],3),null);
  s.players[0].pos=10;s=step(s,12);assert.deepEqual([s.ask.i,s.ask.k],[1,'jail']);
  const out=X.act(s,'bail');assert.deepEqual([out.players[1].cash,out.players[1].stay,out.ask.k],[1500,null,'turn']);
  const sit=X.act(s,'sit');assert.deepEqual([sit.players[1].stay.left,sit.turn],[1,2]);
});
test('大富翁：變裝，碰到人就要付封口費，三回合後換回來',()=>{
  let s=base();s.players[0].cards=['dress'];assert.equal(X.options(s).filter(o=>o.startsWith('card:dress')).length,9);
  s=X.act(s,'card:dress:1:2');assert.equal(s.players[1].dress.k,2);
  s.players[0].pos=10;s.players[1].pos=11;s.lots[12]={owner:0,lv:3,wrap:null};s=step(s,12);assert.deepEqual([s.players[0].cash,s.players[1].cash],[2000+X.PHOTO,2000-X.PHOTO]);
  assert(X.COLLEAGUES.concat('kai').every(c=>X.LOOKS[c].length===3));
  s.players[1].dress.left=0;while(s.turn!==0)s=X.act(s,X.cpu(s));while(s.turn!==1)s=X.act(s,X.cpu(s));assert.equal(s.players[1].dress,null);
});
const hit=(c,set)=>{const s=base();s.players[0].cards=[c];s.players[1].pos=20;set?.(s);return X.act(s,'card:'+c+':1');};
test('大富翁：新卡片各自的效果',()=>{
  let s=hit('turtle');assert.equal(s.players[1].slow,2);
  s=hit('tax');assert.equal(s.players[1].cash,1600);
  s=hit('seal');assert.equal(s.players[1].seal,'seal');s.players[0].pos=10;s=step(s,12);assert.equal(s.turn,2,'被定住的人跳過');assert.equal(s.players[1].seal,null);
  s=hit('thread',s=>{s.players[0].pos=10;s.players[1].allies=['wen'];s.roam=s.roam.filter(r=>r.c!=='wen');});assert.equal(s.players[1].pos,10);assert.deepEqual(s.players[0].allies,['wen']);
  s=hit('rocket');assert.equal(s.players[1].pos,14);
  s=hit('steal',s=>{s.players[1].cards=['pit'];});assert.deepEqual([s.players[0].cards,s.players[1].cards],[['pit'],[]]);
  s=hit('swap',s=>{s.lots[1]={owner:0,lv:1,wrap:null};s.lots[3]={owner:1,lv:3,wrap:null};});assert.deepEqual([s.lots[1].owner,s.lots[3].owner,s.lots[3].lv],[1,0,3]);
  s=base();s.players[0].cards=['god'];s=X.act(s,'card:god');assert(X.GOOD.includes(s.players[0].god.k));
  s=base();s.players[0].cards=['bwei'];s=X.act(s,'card:bwei');assert.equal(s.events.filter(e=>e.k==='bwei').length,1);
  s=base();s.players[0].cards=['cone'];s=X.act(s,'card:cone:4');s.players[0].pos=10;s=step(s,12);
  s=step(s,6);assert.equal(s.players[1].pos,4,'撞到三角錐就停');assert.equal(s.drops[4],null);
  s=hit('monster',s=>{s.lots[3]={owner:1,lv:3,wrap:null};});assert.deepEqual(s.lots[3],{owner:null,lv:0,wrap:null});
  s=hit('send',s=>{s.players[0].god={k:'poor',big:true,left:2};});assert.deepEqual([s.players[0].god,s.players[1].god],[null,{k:'poor',big:true,left:2}]);
  s=base();s.players[0].cards=['sleep'];s=X.act(s,'card:sleep');assert.deepEqual(s.players.map(p=>p.seal),[null,'sleep','sleep','sleep']);
  s=base();s.players[0].cards=['buyout'];s.players[0].pos=3;s.lots[3]={owner:1,lv:1,wrap:null};s=X.act(s,'card:buyout');assert.deepEqual([s.lots[3].owner,s.players[1].cash],[0,2000+X.worth(3,1)]);
  s=base();s.players[0].cards=['car'];s=X.act(X.act(s,'card:car'),'roll');assert.equal(s.events.find(e=>e.k==='dice').d.length,3);
  s=base();s.players[0].cards=['robot'];s.folk=[{k:'dog',t:5}];s.drops[4]={k:'pit',by:1};s=X.act(s,'card:robot');assert.deepEqual([s.folk,s.drops[4]],[[],null]);
  s=base();s.players[0].cards=['hike'];s.lots[3]={owner:0,lv:1,wrap:null};assert.equal(X.act(s,'card:hike').players[0].bloom,true);
});
test('大富翁：燙手山芋碰到人就換人拿，時間到會爆',()=>{
  let s=hit('potato');assert.equal(s.players[1].bomb,3);
  s.players[0].pos=10;s=step(s,12);assert.equal(s.players[1].bomb,2);
  s.players[1].pos=1;s.players[2].pos=2;s=step(s,3);assert.equal(s.players[1].bomb,null);assert.equal(s.players[2].bomb,1,'傳過去再過一回合');
  s=base();s.players[1].bomb=1;s.players[0].pos=10;s=step(s,12);assert.deepEqual([s.players[1].bomb,s.players[1].pos,s.turn],[null,at('hospital'),2],'爆炸送醫院');
});
test('大富翁：他請客，過路費換人付；被想得美擋掉就回到原本的選擇',()=>{
  const go=nope=>{const s=base();s.lots[3]={owner:1,lv:2,wrap:null};s.players[2].cards=nope?['nope']:[];const n=step(s,3);n.players[0].cards=['treat'];return X.act(n,'treat:2');};
  let s=go(false);const fee=X.rent({...s},3);
  assert.deepEqual(s.players.map(p=>p.cash),[2000,2000+fee,2000-fee,2000]);assert.equal(s.turn,1);
  s=go(true);assert.equal(s.ask.k,'nope');s=X.act(s,'nope');
  assert.deepEqual([s.ask.k,s.ask.i,s.ask.t],['toll',0,3]);assert.deepEqual(X.options(s),['pay','duel']);
});

test('大富翁：坐騎決定骰子數，也決定怕不怕野狗、警察、陷阱',()=>{
  const as=(ride,set)=>{const s=base();s.players[0].ride=ride;s.players[0].pos=10;set?.(s);return s;};
  for(const [ride,n] of [[null,1],['scooter',2],['boar',2],['ball',2],['car',3],['ufo',3]]) assert.equal(X.act(as(ride),'roll').events.find(e=>e.k==='dice').d.length,n,ride+' 骰子數');
  // 陷阱：貢丸彈過去、飛碟飛過去，坑還留在原地
  for(const [ride,fall] of [['boar',true],['ball',false],['ufo',false]]){const s=step(as(ride,s=>{s.drops[11]={k:'pit',by:1};}),13);assert.equal(s.players[0].pos,fall?11:13,ride);assert.equal(s.drops[11]===null,fall,ride+' 的坑');}
  // 野狗：機車和貢丸會被咬，其他撞飛；被咬就住院，坐騎也沒了
  for(const [ride,bite] of [[null,true],['scooter',true],['ball',true],['boar',false],['car',false],['ufo',false]]){const s=step(as(ride,s=>{s.folk=[{k:'dog',t:11}];}),13);assert.equal(!!s.players[0].stay,bite,ride+' 遇野狗');assert.equal(s.players[0].ride,bite?null:ride);}
  // 警察只攔有車牌的
  for(const [ride,tow] of [['scooter',true],['car',true],['boar',false],['ball',false],['ufo',false]]) assert.equal(step(as(ride,s=>{s.folk=[{k:'cop',t:11}];}),13).players[0].ride,tow?null:ride,ride+' 遇警察');
  // 路上的坐騎：比現在快才牽走
  for(const [ride,got] of [[null,'boar'],['scooter','scooter']]){const s=step(as(ride,s=>{s.mounts=[{k:'boar',t:11}];}),13);assert.equal(s.players[0].ride,got);assert.equal(s.mounts.length,got==='boar'?0:1);}
  // 開局每人一隻，走路經過公司補一隻，用不到的坐騎卡不會抽到
  assert(X.create(['jing','niu','qi','geng'],7).players.every(p=>X.RIDES[p.ride].dice===2));
  const home=as(null,s=>{s.players[0].pos=M.tiles.length-1;});assert.equal(X.RIDES[step(home,1).players[0].ride].dice,2);
  for(let seed=1;seed<200;seed++) for(const p of X.create(['jing','niu','qi','geng'],seed).players) assert(!p.cards.some(c=>X.RIDES[c]?.dice===2),'抽到用不到的坐騎卡');
});
test('大富翁：媽祖接住整人卡丟回去，歪神和山芋近不了身',()=>{
  const L=M.tiles.flatMap((x,t)=>x.kind==='lot'&&x.tier===0?[t]:[]),[A,B,C]=[L[2],L[3],L[4]];
  const at1=(card,set)=>{const s=base();s.players[0].cards=[card];s.players[1].god={k:'mazu',left:3};s.lots[A]={owner:1,lv:2,wrap:null};s.lots[B]={owner:0,lv:2,wrap:null};set?.(s);return s;};
  let s=X.act(at1('wreck'),'card:wreck:1');assert.deepEqual([s.lots[A].lv,s.lots[B].lv],[2,1],'拆到自己的房子');assert.equal(s.events.find(e=>e.k==='bounce').back,true);
  s=X.act(at1('frame'),'card:frame:1');assert.deepEqual([s.players[0].stay?.k,s.players[1].stay,s.turn],['jail',null,1],'自己被抓，這回合也沒了');
  s=X.act(at1('potato'),'card:potato:1');assert(s.players[0].bomb>0&&s.players[1].bomb==null);
  s=X.act(at1('jinx'),'card:jinx:1');assert.deepEqual([s.players[0].god?.k,s.players[1].god.k],['jinx','mazu']);
  s=X.act(at1('wreck',s=>{s.players[1].cards=['nope'];}),'card:wreck:1');assert.deepEqual(s.players[1].cards,['nope'],'媽祖擋了就不用出想得美');
  s=X.act(at1('swap',s=>{s.lots[C]={owner:0,lv:1,wrap:null};s.lots[A].lv=3;}),'card:swap:1');assert.equal(s.events.find(e=>e.k==='bounce').back,false);assert.deepEqual([s.lots[A].owner,s.lots[C].owner],[1,0],'丟回去沒意義就作廢');
  s=at1('dice',s=>{s.players[0].god={k:'poor',big:true,left:3};s.players[0].bomb=2;s.players[0].pos=10;s.players[1].pos=12;});s=X.act(s,'card:dice:12');
  assert.deepEqual([s.players[1].god.k,s.players[1].bomb],['mazu',null],'擦身而過也傳不過去');
  s=base();s.players[0].god={k:'mazu',left:3};s.players[0].pos=10;s.gods=[{k:'jinx',big:true,t:12}];s=step(s,12);assert.deepEqual([s.players[0].god.k,s.gods.some(g=>g.k==='jinx')],['mazu',false],'踩到歪神，歪神跑掉');
  s=base();s.players[0].bomb=2;s.players[0].pos=10;s.gods=[{k:'mazu',big:false,t:12}];s=step(s,12);assert.equal(s.players[0].bomb,null,'媽祖來了順手丟掉山芋');
});
test('大富翁：媽祖連陷阱也接，挖坑的人自己賠',()=>{
  for(const [k,amt] of [['pit',300],['bowl',200],['cone',0]]){const s0=base();s0.players[0].god={k:'mazu',left:3};s0.players[0].ride=null;s0.players[0].pos=10;s0.drops[11]={k,by:1};
    const s=step(s0,13);assert.deepEqual([s.players[0].pos,s.players[0].cash,s.players[1].cash,s.drops[11]],[13,2000+amt,2000-amt,null],k);}
});
test('大富翁：濟公劫富濟貧，三太子踢飛擋路的',()=>{
  let s=base();s.players[1].god={k:'monk',left:3};s.players[3].cash=5000;s.players[0].pos=10;s=step(s,12);assert.deepEqual([s.players[1].cash,s.players[3].cash],[2300,4700]);
  for(const k of ['dog','crew','beggar','thief','cop']){s=base();s.players[0].god={k:'prince',left:3};s.players[0].pos=10;s.folk=[{k,t:11}];s=step(s,13);assert.deepEqual([s.players[0].pos,s.players[0].cash,s.players[0].ride,s.folk],[13,2000,'scooter',[]],k);}
});

test('大富翁：規則會發出的每一種事件，畫面都有對應的演出',()=>{   // 少一種就會卡在那一步
  const ui=require('fs').readFileSync(require('path').join(__dirname,'../js/richman/party-ui.js'),'utf8').replace(/\r/g,''), i=ui.indexOf('const SHOW = {')+13;
  const shows=Object.keys(new Function('return '+ui.slice(i,ui.indexOf('\n  };',i)+4))()), seen=new Set();
  for(let g=0;g<60;g++){
    let s=X.create([0,1,2,3].map(i=>ALL[(g+i*2)%ALL.length]),g*7919+3);
    while(s.ask.k!=='over'){s=X.act(s,X.cpu(s));for(const e of s.events)seen.add(e.k);}
  }
  assert.deepEqual([...seen].filter(k=>!shows.includes(k)),[]);assert(seen.size>40,'事件種類太少，測試可能沒跑到');
});
test('大富翁：清單裡的每張圖都在，資料夾也沒有用不到的圖',()=>{
  const fs=require('fs'),path=require('path'),dir=path.join(__dirname,'../art/rich'),a=X.art(ALL),want=[...a.first,...a.rest];
  assert.deepEqual(want.filter(n=>!fs.existsSync(path.join(dir,n+'.webp'))),[]);
  assert.equal(new Set(want).size,want.length);
  assert.deepEqual(fs.readdirSync(dir).filter(f=>!want.includes(f.replace('.webp',''))&&!['cover.webp','cover-s.webp'].includes(f)),[]);
});
test('大富翁：連線只傳動作清單，照著重播一定得到同一局',()=>{
  const c=['geng','qi','xian','ami'], log=[]; let s=X.create(c,20261225);
  while(s.ask.k!=='over'){const id=X.cpu(s);log.push(id);s=X.act(s,id);}
  const again=JSON.parse(JSON.stringify(log)).reduce((v,id)=>X.act(v,id),X.create(c,20261225));
  assert.deepEqual(again,s);
});

// iPhone 的 LINE 內建瀏覽器跟著系統走，iOS 15 沒有這些寫法；抽到那張牌才會炸，平常測不出來。
test('大富翁：不用舊 iPhone 沒有的寫法',()=>{
  const fs=require('node:fs'), path=require('node:path');
  for(const f of ['party.js','party-map.js','party-ui.js'])assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../js/richman',f),'utf8'),/\.(toSorted|toReversed|toSpliced|findLast|findLastIndex|groupBy)\(/,f);
});
