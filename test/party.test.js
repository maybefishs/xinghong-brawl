const test=require('node:test'), assert=require('node:assert/strict');
global.window=global;
for(const f of ['data','richman/party-map','richman/party'])require('../js/'+f+'.js');
const X=window.Q.Party, M=window.Q.PartyMap, at=id=>M.tiles.findIndex(t=>t.id===id), ALL=X.COLLEAGUES;

// 錢只會從銀行進出：檢查每一步現金都是非負整數、房子等級合法、九位搭檔各只有一位、一格只放一樣東西。
function check(s){
  for(const p of s.players){
    assert(Number.isInteger(p.cash)&&p.cash>=0,'現金不合法 '+p.cash);
    assert(p.cards.length<=X.HAND&&p.rage>=0&&p.rage<=X.RAGE);
    assert(p.pos>=0&&p.pos<M.tiles.length);
  }
  assert.deepEqual(s.gifts.map(M.side),[0,1],'兩圈各要有一個紅包');
  const gods=[...s.gods.map(g=>g.k),...s.players.flatMap(p=>p.god?[p.god.k]:[])];
  assert(!s.gods.some(g=>g.k==='poor'),'窮神不在路邊等');if(s.hunt){const h=s.hunt;assert(!gods.includes('poor'),'窮神在路上又在人身上');assert(M.tiles[h.t]&&h.n>0&&h.left>0&&h.left<=X.WOES&&(h.f===null||X.POOR[h.f])&&(h.to===null)===(h.why===null)&&(h.to===null||s.players[h.to]&&h.to!==h.no),'路上的窮神狀態不對');}const odd=s.players.flatMap(p=>p.alias??[]);assert.equal(new Set(odd).size,odd.length,'兩個人同一個怪名字');
  assert.equal(new Set(gods).size,gods.length,'同一位神明出現兩次');assert(gods.every(k=>X.GODS[k]));
  for(const p of s.players){
    if(p.god)assert(p.god.left>=0&&p.god.left<=(p.god.k==='poor'?X.WOES:X.STAY),'神明待太久');
    assert(p.slow>=0&&p.slow<=2&&(p.bomb==null||p.bomb>0));
    if(p.god?.k==='poor')assert((p.god.f===null||X.POOR[p.god.f])&&p.god.n>0&&!p.god.big&&p.god.left>0&&p.god.left<=X.WOES,'窮神狀態不對');
    if(p.hair)assert(p.hair.k<X.HAIRS.length&&p.hair.left>=0&&p.hair.left<=X.HAIR);
    assert(p.alias===null||X.NAMES.includes(p.alias));
    if(p.stay){assert(p.stay.left>0&&M.tiles[p.pos].id===(p.stay.k==='jail'?'jail':M.side(p.pos)===1?'clinic':'hospital'),'人不在醫院或二林監獄');assert(!p.ride&&!p.slow&&!p.seal&&p.bomb==null);}
    if(p.lame)assert(['scooter','car','pink'].includes(p.ride)&&!p.stay,'沒有車卻在漏氣');
    if(p.dress)assert(p.dress.k>=0&&p.dress.k<X.LOOKS[p.c].length&&p.dress.left>=0&&p.dress.left<=X.STAY);
  }
  assert.equal(new Set(s.folk.map(x=>x.k)).size,s.folk.length);assert(s.folk.length<=6);
  for(const [t,l] of s.lots.entries()){
    assert(l.owner==null||X.kind(t)==='lot','買到不能買的格子');
    assert.equal(l.owner==null,l.lv===0,'有主沒房或有房沒主');
    assert(l.lv>=0&&l.lv<=3);
  }
  assert.deepEqual([...s.players.flatMap(p=>p.allies),...s.roam.map(r=>r.c),...s.bag].sort(),[...ALL].sort(),'搭檔多了或少了');assert(s.players.every(p=>p.allies.length<=1),'一個人只能帶一位搭檔');
  const put=[...s.gods.map(x=>x.t),...s.folk.map(x=>x.t),...s.roam.map(x=>x.t),...s.gifts,...s.drops.flatMap((d,t)=>d?[t]:[])];
  assert.equal(new Set(put).size,put.length,'一格放了兩樣東西');assert(!put.includes(M.START),'公司門口不放東西');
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
  s.roam=s.roam.map(r=>({...r,t:M.START}));s.gifts=[22,44];s.gods=[];s.folk=[];s.players.forEach(p=>{p.cards=[];p.pos=M.START;p.ride='scooter';});
  s.lots=s.lots.map(()=>({owner:null,lv:0,wrap:null}));
  return s;
};
// 用遙控骰子走固定步數，避開亂數。
// 停在空地就買；要測「先問」的那幾題用 ask。
const ask=(s,t)=>{s.players[s.turn].cards=['dice'];s.played=false;return X.act(s,'card:dice:'+t);};
const step=(s,t)=>{s=ask(s,t);return s.ask.k==='lot'?X.act(s,'build'):s;};

test('大富翁：二到八人的對局都會結束，每一步都合法',()=>{
  for(let seed=1;seed<=160;seed++)game(seed,2+seed%7,false);
});
test('大富翁：亂按也不會壞掉',()=>{
  for(let seed=1;seed<=108;seed++)game(seed,2+seed%7,true);
});
test('大富翁：不能做的動作會被拒絕',()=>{
  const s=base();
  for(const id of ['pay','rps:0','ult','card:wreck:1','card:nope'])assert.throws(()=>X.act(s,id));
});
const god=(k,left=2,big=false)=>({k,big,left}), poor=(f=null,n=1)=>({k:'poor',f,n,big:false,left:3}), hunt=(t,o)=>({t,to:null,why:null,no:null,bait:null,f:null,n:1,left:3,...o});
test('大富翁：停在同一格才搶得到搭檔和好神明，經過不算',()=>{
  // 0 號帶著 mine 走到第 3 格，1 號帶著 his 站在 at
  const meet=(at,mine,his)=>{const s=base();s.players[0].god=mine;s.players[1].god=his;s.players[1].pos=at;s.players[1].allies=['wen'];s.lots[3]={owner:0,lv:3,wrap:null};return step(s,3);};
  const gods=s=>s.players.slice(0,2).map(p=>p.god&&[p.god.k,p.god.big,p.god.left]);
  let s=meet(2,god('jinx'),god('tiger'));assert.deepEqual([s.players[0].allies,s.players[1].allies.length],[[],1],'經過不搶');assert.equal(s.players[0].god.k,'jinx');
  s=meet(3,null,null);assert.deepEqual([s.players[0].allies,s.players[1].allies],[['wen'],[]]);
  // 1 號緊接著開始他的回合，跟著他的神明少一回合
  assert.deepEqual(gods(meet(3,null,god('wealth',2,true))),[['wealth',true,2],null],'大小和剩幾回合都照舊');
  assert.deepEqual(gods(meet(3,god('jinx'),null)),[null,['jinx',false,1]],'歪神丟給他');
  assert.deepEqual(gods(meet(3,god('jinx',2,true),god('tiger'))),[['tiger',false,2],['jinx',true,1]],'好壞對調');
  assert.deepEqual(gods(meet(3,god('jinx'),god('devil'))),[null,['jinx',false,1]],'新的歪神蓋掉舊的');
  assert.deepEqual(gods(meet(3,god('tiger'),god('angel'))),[['tiger',false,2],['angel',false,1]],'自己已經有好神明就不搶');
  assert.deepEqual(gods(meet(3,null,god('jinx'))),[null,['jinx',false,1]],'歪神不用搶');
  for(const mine of [null,god('jinx')]){s=meet(3,mine,god('mazu'));assert.deepEqual([s.players[0].god?.k??null,s.players[1].god.k],[mine?.k??null,'mazu'],'媽祖搶不走，歪神也丟不過去');assert(s.events.some(e=>e.k==='perk'&&e.g==='mazu'));}
  // 先搶再付過路費：搶到大財神這棟就免單
  s=base();s.lots[3]={owner:1,lv:3,wrap:null};s.players[2].pos=3;s.players[2].god=god('wealth',2,true);s=step(s,3);assert.equal(s.turn,1);assert(!s.events.some(e=>e.k==='pay'));
  // 住院坐牢的人在屋子裡，搶不到也整不到
  s=base();const h=at('hospital');s.players[1].pos=h;s.players[1].stay={k:'hospital',left:1};s.players[1].ride=null;s.players[1].allies=['wen'];s.players[0].pos=M.prev(h);s.players[0].bomb=2;s=ask(s,h);assert.deepEqual([s.players[1].allies,s.players[0].bomb],[['wen'],2]);
  // 不是自己的回合：被人搬到別人那格，只有現在輪到的人能搶
  s=base();s.players[1].pos=20;s.players[1].allies=['wen'];s.players[2].pos=10;s.players[0].cards=['warp'];s=X.act(s,'card:warp:1:10');assert.deepEqual([s.players[1].allies,s.players[2].allies],[['wen'],[]]);
});
test('大富翁：一格只放一樣東西，陷阱只能放在沒人又沒東西的格子',()=>{
  const tiles=set=>{const s=base();s.players[0].pos=9;s.players[0].cards=['cone'];s.roam=[];set?.(s);return X.options(s).filter(o=>o.startsWith('card:cone')).map(o=>+o.split(':')[2]);};
  assert(tiles().includes(11));
  for(const [what,set] of [['人',s=>{s.players[1].pos=11;}],['神明',s=>{s.gods=[{k:'mazu',big:false,t:11}];}],['路人',s=>{s.folk=[{k:'dog',t:11}];}],['球',s=>{s.roam=[{c:'wen',t:11}];}],['紅包',s=>{s.gifts[0]=11;}],['陷阱',s=>{s.drops[11]={k:'pit',by:1};}]])assert(!tiles(set).includes(11),what);
  const pit=set=>{const s=base();s.players[0].pos=9;s.players[0].cards=['pit'];set?.(s);return X.options(s).includes('card:pit');};
  assert(pit());assert(!pit(s=>{s.players[1].pos=9;}),'腳下還有別人');assert(!pit(s=>{s.drops[9]={k:'bowl',by:1};}));
});
test('大富翁：被搬到陷阱上一樣中招；地雷連同一格的人一起炸',()=>{
  let s=base();s.players[1].pos=20;s.drops[10]={k:'pit',by:0};s.players[0].cards=['warp'];s=X.act(s,'card:warp:1:10');assert.deepEqual([s.players[1].cash,s.players[0].cash,s.drops[10]],[1700,2300,null]);
  s=base();s.players[0].pos=9;s.players[0].ride=null;s.players[1].pos=10;s.players[2].pos=10;s.players[2].god=god('mazu');s.drops[10]={k:'mine',by:1};s=step(s,12);
  assert.deepEqual(s.events.filter(e=>e.k==='detain').map(e=>e.i),[0,1],'埋的人自己也炸，媽祖擋得住');
});
test('大富翁：九位搭檔都抽得到，跟角色重複也行；路上最多六顆，被抽走下一輪就補',()=>{
  const seen=new Set();
  for(let seed=1;seed<=40;seed++){let s=X.create(['wen','kai','niu','xin'],seed*7919);assert.equal(s.roam.length,4);while(s.ask.k!=='over'){s=X.act(s,X.cpu(s));s.events.forEach(e=>{if(e.k==='ally')seen.add(e.c);});assert(s.now.roam.length>=4||!s.now.bag.length,'每輪開始該補沒補');}}
  assert.deepEqual([...seen].sort(),[...ALL].sort());
  // 凱哥搭檔：大紅包多拿半包
  let s=base();s.players[0].allies=['kai'];s.gifts[0]=3;s.lots[3]={owner:0,lv:3,wrap:null};s=step(s,3);assert.equal(s.players[0].cash,2000+X.GIFT*1.5);assert(s.events.some(e=>e.k==='perk'&&e.c==='kai'));
});
test('大富翁：搭檔一次只能帶一位，新的換掉舊的，舊的回到球裡再抽得到',()=>{
  const take=(s,...cs)=>{s.roam=s.roam.filter(r=>!cs.includes(r.c));s.bag=s.bag.filter(c=>!cs.includes(c));},old=(s,k)=>s.events.find(e=>e.k===k)?.old;
  // 抽到球
  let s=base();take(s,'kai','wen');s.players[0].allies=['kai'];s.roam.push({c:'wen',t:3});s.pod.wen=0;s=ask(s,3);
  assert.deepEqual([s.players[0].allies,old(s,'ally'),[...s.bag,...s.roam.map(r=>r.c)].includes('kai')],[['wen'],'kai',true]);
  // 停在同一格、挖角、間諜
  const two=s=>{take(s,'kai','wen');s.players[0].allies=['kai'];s.players[1].allies=['wen'];};
  s=base();two(s);s.players[1].pos=3;s=ask(s,3);assert.deepEqual([s.players[0].allies,s.players[1].allies,old(s,'steal')],[['wen'],[],'kai']);
  s=base();two(s);s.players[0].cards=['poach'];s=X.act(s,'card:poach:1');assert.deepEqual([s.players[0].allies,s.players[1].allies,s.bag.includes('kai')],[['wen'],[],true]);
  s=X.act(visit('jail',two),'buy:spy:1');assert.deepEqual([s.players[0].allies,s.players[1].allies],[['wen'],[]]);
  s=X.act(visit('lighthouse',two),'buy:find');assert.equal(s.players[0].allies.length,1);assert.notEqual(s.players[0].allies[0],'kai');
});
test('快打首三輪：走過空地先結算落點，再補買一次，不能買已經有主人的地',()=>{
  assert.deepEqual([X.kind(6),X.kind(19)],['chance','card']);
  let s=base();s.players[0].ride=null;
  for(let r=1;r<=200;r++){
    s.rng=r*7919;
    const n=X.act(s,'roll');
    if(n.ask.k==='spot'&&n.players[0].pos===4){s=n;break;}
  }
  assert.equal(s.ask.k,'spot');
  const offer=X.act(s,'leave');assert.equal(offer.ask.passed,true);assert.equal(offer.ask.t,3);
  assert.equal(X.act(offer,'skip').turn,1);
  const bought=X.act(offer,'build');assert.equal(bought.players[0].pos,4);assert.equal(bought.lots[3].owner,0);
  assert.equal(bought.players[0].cash,offer.players[0].cash-X.cost(3,0));
  for(const change of [v=>v.offered.push(0),v=>v.lots[3].owner=1,v=>v.players[0].cash=0]){
    const v=structuredClone(s);change(v);assert.equal(X.act(v,'leave').turn,1);
  }
  // 路過大村停在雙心池塘：綁完就換人，不跳出大村要不要買，補買機會留著
  let hit=0;for(let r=1;r<=60;r++){const v=base();v.rng=r*7919;Object.assign(v.players[0],{ride:null,pos:at('court')});let n=X.act(v,'roll');if(n.ask.k!=='pond')continue;hit++;assert.equal(n.firstPlot,at('dacun'));n=X.act(n,'bind:1');assert.deepEqual([n.turn,n.ask.k,n.offered],[1,'turn',[]]);}assert(hit,'要真的停在池塘');
});
test('賣屋試算不改狀態，斷線、實付金額和破產與付款一致',()=>{
  for(const mode of ['quick','bust']){
    let s=base();s.mode=mode;s.players[0].cash=80;
    s.lots[3]={owner:1,lv:3};s.lots[9]={owner:0,lv:2};s.lots[11]={owner:0,lv:1};
    s=ask(s,3);const old=structuredClone(s),q=X.quote(s,0,s.ask.fee);assert.deepEqual(s,old);
    assert.deepEqual(q.sales.map(x=>x.t),[11,9]);assert.deepEqual(q.sales[0].links,[9]);
    const n=X.act(s,'pay');assert.deepEqual(n.events.filter(e=>e.k==='sell').map(e=>e.t),[11,9]);
    assert.equal(n.players[0].cash,q.left);assert.equal(n.players[1].cash-s.players[1].cash,q.paid);
    assert.equal(q.bust,mode==='bust');assert.equal(n.bust===0,q.bust);
  }
});
test('猜拳代打不讀對手拳，雙方同一種子三種出法下的代打相同，重播局面一致',()=>{
  for(let i=0;i<48;i++){
    let st=base();st.rng=i*7919;st.lots[3]={owner:1,lv:1,wrap:null};st=X.act(step(st,3),'duel');
    while(st.ask.k==='bet')st=X.act(st,X.cpu(st));
    const answers=X.options(st).map(id=>{
      const n=X.act(st,id),cpu=X.cpu(n);
      assert.deepEqual(X.act(n,cpu),[id,cpu].reduce(X.act,st));
      return cpu;
    });
    assert.equal(new Set(answers).size,1);
  }
});
test('大富翁：八個人猜拳，所有旁觀者都能押注也可不押注',()=>{
  let s=base(ALL.slice(0,8));s.lots[3]={owner:1,lv:1,wrap:null};s=X.act(step(s,3),'duel');
  const who=[];while(s.ask.k==='bet'){who.push(s.ask.i);const opts=X.options(s);assert(opts.includes('bet:pass'),'可選不押注');s=X.act(s,s.ask.i===3?'bet:pass':s.ask.i===2?'bet:0':'bet:1');}
  assert.deepEqual(who,[2,3,4,5,6,7]);assert.equal(s.ask.k,'rps');
  const before=s.players.map(p=>p.cash);
  s=X.act(X.act(s,'rps:1'),'rps:0'); // 0 贏 1
  assert.equal(s.players[2].cash,before[2]+X.BET,'押中者領獎金');
  assert.equal(s.players[3].cash,before[3],'不押注者現金不變');
  assert.equal(s.players[4].cash,before[4],'押錯者現金不變');
});
test('大富翁：拿到紅包，同一圈馬上再出現一個',()=>{
  let s=base();
  const t=at('huatan');
  s.gifts[0]=t;s.players[0].pos=5;
  const cash=s.players[0].cash;
  s=step(s,t);
  assert.equal(s.players[0].cash,cash+X.GIFT-X.cost(t,0));
  assert.equal(M.side(s.gifts[0]),0);assert.notEqual(s.gifts[0],t);assert.equal(s.gifts[1],44);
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
  s.players[0].cash=100;s.lots[21]={owner:0,lv:1,wrap:null};
  s=X.act(s,'pay');
  assert.equal(s.players[0].cash,0);
  assert.equal(s.lots[21].owner,null);
  assert.equal(s.ask.k,'turn');
});
test('大富翁：想得美擋下整人卡，卡片用掉',()=>{
  let s=base();
  s.lots[19]={owner:1,lv:2,wrap:null};s.players[0].cards=['wreck'];s.players[1].cards=['nope'];
  s=X.act(s,'card:wreck:1');
  assert.deepEqual([s.ask.k,s.ask.i],['nope',1]);
  const hit=X.act(s,'take');s=X.act(s,'nope');
  assert.equal(s.lots[19].lv,2);assert.deepEqual(s.players[1].cards,[]);
  assert.equal(hit.lots[19].lv,1);assert.equal(hit.players[1].rage,1);
});
test('小昕代收租金不先收費，窮屋主不會因此賣房，演出與實際結算一致',()=>{
  for(const mode of ['quick','bust'])for(const duo of [false,true]){
    const s=X.create(['xin','niu','qi','geng'],5,mode);
    Object.assign(s.players[0],{rage:X.RAGE,allies:duo?['xin']:[]});
    s.players[1].cash=1;s.lots[21]={owner:1,lv:2,wrap:null};
    const n=X.act(s,'ult:21'), v=structuredClone(s);
    for(const e of n.events)X.replay(v,e);
    assert.deepEqual(n.players.map(p=>p.cash),s.players.map(p=>p.cash));
    assert(!n.events.some(e=>e.k==='pay'||e.k==='gain'||e.k==='sell'));
    assert.equal(n.bust,s.bust);assert.equal(n.players[0].free,s.players[0].free);
    assert.deepEqual(n.lots[21],{owner:1,lv:2,wrap:{by:0,left:duo?4:3}});
    assert.deepEqual(v.lots[21],n.lots[21]);assert.equal(v.players[1].film,3);
    assert.equal(X.toll(n,n.players[1],21).to,0);
    assert.equal(X.toll(n,n.players[2],21).to,0);
    assert.equal(X.toll(n,n.players[0],21),null);
  }
});
test('小昕包自家，快打直接升豪宅，其他模式加一級，原本滿級才送免付券',()=>{
  for(const mode of Object.keys(X.MODES))for(const duo of [false,true])for(const lv of [1,2,3])for(const free of [0,1]){
    const s=base(['xin','niu','qi','geng']);s.mode=mode;Object.assign(s.players[0],{rage:X.RAGE,free,allies:duo?['xin']:[]});
    s.lots[21]={owner:0,lv,wrap:null};
    const n=X.act(s,'ult:21'),v=structuredClone(s);
    for(const e of n.events)X.replay(v,e);
    assert.equal(n.players[0].cash,s.players[0].cash);
    assert.equal(n.lots[21].lv,mode==='quick'?3:Math.min(lv+1,3));
    assert.deepEqual(v.lots[21].wrap,n.lots[21].wrap);
    assert.equal(v.players[0].film,3);assert.equal(n.players[0].film,3);
    assert.equal(n.players[0].free,lv===3?free+1:free);
    assert.equal(v.players[0].free,n.players[0].free);assert.equal(v.lots[21].lv,n.lots[21].lv);
  }
});
test('大富翁：補件章讓別人收不到租，輪回靖雯就解除',()=>{
  let s=base();
  s.lots[21]={owner:1,lv:2,wrap:null};s.players[0].rage=X.RAGE;
  s=X.act(s,'ult');
  assert.equal(X.toll(s,s.players[2],19),null);
  while(!(s.turn===0&&s.round===2))s=X.act(s,X.cpu(s));
  assert.equal(s.stamp,null);
});

// 畫面只靠 events 演出，照著 events 重播一次，現金、位置、房子、怒氣、搭檔、紅包都要跟真正的狀態一樣。
test('大富翁：畫面照著 events 演，結果跟真正的狀態一樣',()=>{
  for(let g=0;g<60;g++){
    const chars=Array.from({length:4},(_,k)=>ALL[(g+k)%ALL.length]);
    let s=X.create(chars,g*104729+7), steps=0;
    while(s.ask.k!=='over'&&steps++<4000){
      const v=structuredClone(s), list=X.options(s), id=g%2?list[(g*31+steps*17)%list.length]:X.cpu(s);
      s=X.act(s,id);
      for(const e of s.events)X.replay(v,e);
      const pic=z=>({pot:z.pot,alms:z.alms,p:z.players.map(q=>[q.c,q.merit,q.heart,q.cash,q.pos,q.rage,[...q.allies].sort(),q.god?.k??null,q.god?.big??null,q.slow,q.bomb,q.seal,q.stay,q.ride,q.boost,q.flip,q.film,q.dream,q.pal,q.dress?.k??null,q.god?.f??null,q.god?.n??null,q.god?.k==='poor'?q.god.left:null,q.alias,q.hair?.k??null,q.poop,q.ink,q.bloom,q.free,q.medals,q.lame,q.gave,[...q.cards].sort()]),l:z.lots.map(l=>[l.owner,l.lv,l.wrap?.by??null,l.wrap?.left??null,l.mart??null,l.shut??null,l.wet??null]),gods:z.gods,folk:z.folk,roam:[...z.roam].sort((a,b)=>a.c<b.c?-1:1),drops:z.drops,gifts:z.gifts,hot:z.hot,hunt:z.hunt});
      assert.deepEqual(pic(v),pic(s),'第 '+steps+' 步「'+id+'」：'+s.events.map(e=>e.k).join(' '));
    }
  }
});

test('大富翁地圖：60 格、26 鄉鎮、19 棟店家、4 個景點各佔一格，走法跟距離對得上',()=>{
  const count=k=>M.tiles.filter(t=>t.kind===k).length, N=M.tiles.length;
  assert.deepEqual([N,count('lot'),count('spot'),count('chance'),count('fate'),count('card'),count('start')],[60,26,19,4,2,4,1]);
  assert.deepEqual(M.tiles.filter(t=>t.kind==='sight').map(t=>t.id),['pond','wheel','spring','merit']);
  assert.equal(M.at.length,N);assert.equal(new Set(M.at.map(String)).size,N,'格位重疊');
  assert.deepEqual(M.tiles.filter(t=>t.kind==='spot').map(t=>t.id).concat('shop').sort(),Object.keys(X.SPOTS).sort(),'黑市沒有店面，是在路上走的商人');
  assert.deepEqual([M.side(at('cards')),M.side(at('tools'))],[0,1],'卡片店在北圈、道具店在南圈');assert.equal(M.side(at('garage')),null,'載具店在中央大街，每圈都會經過');
  const sights=w=>M.tiles.filter((x,t)=>M.side(t)===w&&['spot','sight'].includes(x.kind)).length;assert.deepEqual([sights(0),sights(1)],[10,10],'南北圈的特殊建築一樣多');
  assert.deepEqual([M.side(at('hospital')),M.side(at('clinic'))],[0,1],'兩圈各有一間醫院');
  for(const z of Object.keys(M.ZONES)){const ts=M.tiles.flatMap((t,i)=>t.zone===z?[i]:[]);assert(ts.length>=3,z);assert(ts.slice(1).every((t,k)=>M.beside(ts[k]).includes(t)),z+' 要沿路挨在一起');}
  for(let a=0;a<N;a++){
    // 用廣度優先走一遍，對照 ahead 的算式
    const d=Array(N).fill(-1),q=[a];d[a]=0;
    while(q.length){const t=q.shift();for(const w of [0,1]){const n=M.next(t,w);if(d[n]<0){d[n]=d[t]+1;q.push(n);}}}
    for(let b=0;b<N;b++)assert.equal(M.ahead(a,b),d[b],a+'→'+b);
    const near=(i,j)=>Math.abs(M.at[i][0]-M.at[j][0])+Math.abs(M.at[i][1]-M.at[j][1])===1, linked=(i,j)=>[0,1].some(w=>M.next(i,w)===j||M.next(j,w)===i);
    for(let b=0;b<N;b++)if(a!==b)assert.equal(near(a,b),linked(a,b),'相鄰的格子才走得過去，走得過去的一定相鄰：'+a+' '+b);
    if(a!==M.START)assert([0,1].some(w=>M.next(M.prev(a),w)===a));
    if(M.side(a)!=null)assert.equal(M.twin(M.twin(a)),a);
  }
});
// 真實經緯度 [東經, 北緯]：兩個鄉鎮差兩格（五公里多）以上，地圖上的東西南北就不能顛倒。
const REAL={shengang:[120.484,24.146],xianxi:[120.466,24.129],hemei:[120.5,24.11],lukang:[120.435,24.057],changhua:[120.538,24.081],xiushui:[120.502,24.035],huatan:[120.538,24.029],fenyuan:[120.629,24.014],fuxing:[120.443,24.047],puyan:[120.464,24],dacun:[120.541,23.994],xihu:[120.479,23.962],puxin:[120.543,23.953],yuanlin:[120.574,23.959],yongjing:[120.548,23.925],shetou:[120.583,23.897],tianwei:[120.525,23.891],beidou:[120.52,23.871],tianzhong:[120.581,23.862],ershui:[120.619,23.807],pitou:[120.462,23.891],erlin:[120.374,23.9],fangyuan:[120.32,23.924],dacheng:[120.321,23.853],zhutang:[120.427,23.86],xizhou:[120.499,23.852]};
test('大富翁地圖：彰化 26 鄉鎮市一個不少，方位跟真的地圖一樣',()=>{
  const lots=M.tiles.flatMap((x,t)=>x.kind==='lot'?[t]:[]);
  assert.deepEqual(lots.map(t=>M.tiles[t].id).sort(),Object.keys(REAL).sort());
  const km=id=>[REAL[id][0]*101.6/2.7,-REAL[id][1]*110.9/2.7];
  for(const a of lots)for(const b of lots)for(const k of [0,1]){
    const real=km(M.tiles[a].id)[k]-km(M.tiles[b].id)[k], here=M.plot[a][k]-M.plot[b][k];
    if(real>=2)assert(here>=0,M.tiles[a].name+'和'+M.tiles[b].name+['東西','南北'][k]+'顛倒了');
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
test('大富翁：隔壁也是自己的就連線，過路費雙倍，花季再加一份基本租金；隔一塊、隔著公司、別人的都不算',()=>{
  const s=base(),t=at('lukang'),put=(id,owner)=>{s.lots[at(id)]={owner,lv:1,wrap:null};},near=id=>M.beside(at(id)).map(x=>M.tiles[x].id).sort();
  assert.deepEqual([near('yuanlin'),near('lukang'),near('puyan'),near('fangyuan'),near('xihu')],[['dacun','puxin','yongjing'],['fuxing','xianxi'],['xiushui'],['dacheng'],['puxin']],'員林在路口有三個隔壁，過公司就斷開');
  assert(M.links.every(l=>l.slice(1,-1).every(x=>M.tiles[x].kind!=='lot')&&l.every((x,k)=>!k||M.far(l[k-1],x)===1)),'中間只能是店，格子一格接一格');
  put('lukang',1);const one=X.rent(s,t);
  put('xiushui',1);assert.equal(X.rent(s,t),one,'同一個商圈但隔了一塊，不算');put('fuxing',2);assert.equal(X.rent(s,t),one,'隔壁是別人的');
  s.lots[at('fuxing')].owner=1;assert.equal(X.rent(s,t),one*2);assert.deepEqual(X.linked(s,at('fuxing')).map(x=>M.tiles[x].id).sort(),['lukang','xiushui']);
  s.players[1].bloom=true;assert.equal(X.rent(s,t),one*3);
  let n=base();n.lots[at('dacun')]={owner:0,lv:1,wrap:null};n.players[0].pos=at('dacun');n=step(n,at('huatan'));assert.deepEqual(n.events.filter(e=>e.k==='link'),[{k:'link',i:0,t:at('huatan'),to:[at('dacun')]}],'買到隔壁當場宣布');
});
test('大富翁：窮神五種樣子都變過才會重複，換下一輪也不會連兩次一樣；沒錢的人優先碰上大窮神',()=>{
  const all=Object.keys(X.POOR),turn=(forms,rng)=>{const s=base();Object.assign(s,{forms,rng});Object.assign(s.players[0],{pos:9,ride:null,god:poor()});return X.act(ask(s,11),'skip').forms;};
  for(let g=1;g<=30;g++){let f=[];for(let k=0;k<11;k++)f=turn(f,g*7919+k*104729);assert(f.length>=10,'變身次數 '+f.length);for(let k=0;k+5<=f.length;k+=5)assert.deepEqual([...f.slice(k,k+5)].sort(),[...all].sort(),'一輪五種各一次');assert(f.every((x,k)=>!k||x!==f[k-1]),'連兩次一樣');}
  const s=base();s.forms=['loan'];s.players[0].cash=0;Object.assign(s.players[0],{pos:9,ride:null,god:poor()});let n=ask(s,11);if(n.ask.k==='lot')n=X.act(n,'skip');assert.notEqual(n.forms.at(-1),'loan','出過了就先換別種');
});
test('大富翁：精誠夜市，套圈圈丟到哪裡就拿什麼，撈金魚破了全部放生',()=>{
  const shop=k=>X.act(visit('market',s=>{s.players[2].cash=5000;s.players[0].allies=[];}),'buy:'+k);
  let s=shop('ring');assert.equal(s.ask.k,'ring');assert.deepEqual([...s.ask.row].sort(),Object.keys(X.RING).sort());assert.equal(s.players[0].cash,1800);assert.equal(X.options(s).length,9);assert.throws(()=>X.act(s,'ring:9'));
  const row=s.ask.row,to=w=>X.act(s,'ring:'+(row.indexOf(w)*2+1));
  let n=X.act(s,'ring:4');assert.deepEqual([n.players[0].cash,n.turn],[1800,1],'丟在中間什麼都沒有');
  n=to('gold');assert.equal(n.players[0].cash,1800+X.RING.gold);n=to('cash');assert.equal(n.players[0].cash,1800+X.RING.cash);n=to('cards');assert.equal(n.players[0].cards.length,X.RING.cards);n=to('purse');assert.deepEqual([n.players[0].cash,n.players[2].cash],[1800+X.RING.purse,5000-X.RING.purse],'掏最有錢的對手');
  s=shop('fish');assert.deepEqual(X.options(s),['scoop'],'至少撈一次');let win=0,lost=0;
  for(let g=1;g<=120;g++){let m=structuredClone(s),pot=0;m.rng=g*104729;for(let k=0;m.ask.k==='fish';k++){m=X.act(m,k>=(g%5)+1?'net':'scoop');const e=m.events.find(e=>e.k==='fish');if(e&&!e.torn){pot+=X.FISH[k][0];assert.equal(e.pot,pot);}else if(e)pot=0;}
    assert.equal(m.players[0].cash,2000+pot);pot?win++:lost++;}
  assert(win>30&&lost>30,'有賺有賠 '+win+'/'+lost);
});
// 站到地標前一格，用遙控骰子踩上去。
const rides=s=>X.options(s).filter(o=>o==='leave'||X.RIDES[o.slice(4)]);
const visit=(id,set)=>{const s=base();s.players[0].pos=M.prev(at(id));set?.(s);return step(s,at(id));};
test('大富翁：特殊建築有老闆接待，每個選項各自的效果',()=>{
  const cash=s=>s.players.map(p=>p.cash), can=s=>X.options(s);
  for(const [id,x] of Object.entries(X.SPOTS)){assert(x.host&&x.q&&x.d,id);if(!X.stock.length||!['cards','tools','court'].includes(id))assert(x.picks.length>0,id);}
  let s=visit('sugar',s=>s.players.forEach(p=>{p.rage=2;}));assert.deepEqual([s.ask.k,s.ask.id,can(s)],['spot','sugar',['leave','buy:ice','buy:chili']]);
  assert.deepEqual(X.act(s,'buy:ice').players.map(p=>p.rage),[2,0,0,0]);
  assert.deepEqual(X.act(s,'buy:chili').players.map(p=>[p.rage,p.cash]),[[3,1700],[2,2000],[2,2000],[2,2000]]);
  assert.deepEqual([X.act(s,'leave').turn,cash(X.act(s,'leave'))],[1,[2000,2000,2000,2000]],'可以什麼都不要');
  s=X.act(visit('buddha',s=>{s.players[0].god={k:'devil',left:3};s.players[2].cash=9000;}),'buy:pray');assert.deepEqual([s.players[0].god,s.players[2].god.k],[null,'jinx']);
  s=X.act(visit('buddha'),'buy:lamp');assert(X.GOOD.includes(s.players[0].god.k));assert(cash(s)[0]>=1600);
  s=X.act(X.act(visit('depot',s=>{s.players[1].pos=at('hemei');}),'buy:turn:1'),'leave');assert.equal(s.players[1].pos,M.twin(at('hemei')));assert.equal(s.turn,1);
  // 醫院、診所、二林監獄各做各的事
  s=visit('hospital');assert.deepEqual(can(s),['leave','buy:nurse:1','buy:nurse:2','buy:nurse:3'],'沒病就沒有檢查可以做');
  s=X.act(s,'buy:nurse:2');assert.deepEqual([s.players[2].pos,s.players[2].stay,cash(s)[0]],[at('hospital'),{k:'hospital',left:1},2000-X.HIRES.nurse.fee]);
  s=X.act(visit('hospital',s=>{Object.assign(s.players[0],{god:{k:'jinx',big:false,left:3},bomb:3,slow:2});}),'buy:check');
  assert.deepEqual([s.players[0].god,s.players[0].bomb,s.players[0].slow],[null,null,0]);
  s=X.act(visit('clinic'),'buy:doctor:3');assert.equal(s.players[3].seal,'sleep');
  s=X.act(visit('clinic'),'buy:shot');assert.equal(s.players[0].boost,X.SHOT);
  // 其他人直接離開擂臺，避免隨機事件把打完針的人送進醫院或跳過下一回合。
  for(let i=1;i<4;i++)s=X.act(ask(s,at('arena')),'leave');
  assert.deepEqual([s.turn,s.ask.k,s.round],[0,'turn',2]);
  assert.deepEqual([s.players[0].boost,X.throws({...s,ram:false},{...s.players[0],god:null,slow:0,ride:null})],[0,1+X.SHOT],'下回合多兩顆');
  s=visit('jail');assert(can(s).every(o=>o==='leave'||/^buy:(robber|thug):/.test(o)),'沒有卡片就沒得偷，沒有搭檔就沒得策反');
  assert.deepEqual(cash(X.act(s,'buy:robber:1')),[2000-X.HIRES.robber.fee+400,1600,2000,2000]);
  s=X.act(visit('jail',s=>{s.players[3].allies=[s.roam.shift().c];}),'buy:spy:3');assert.deepEqual([s.players[0].allies.length,s.players[3].allies.length,s.players[3].seal],[1,0,null],'間諜策反一位搭檔，不會讓人停一回合');
  assert.deepEqual([null,'car'].map(r=>can(visit('clinic',s=>{s.players[0].ride=r;s.players[0].god=r&&{k:'prince',left:3};})).includes('buy:shot')),[true,false],'已經能擲最多顆就不賣元氣針');
  s=X.act(visit('jail',s=>{s.lots[3]={owner:2,lv:2,wrap:null};}),'buy:thug:2');assert.deepEqual([s.lots[3].lv,s.players[2].stay.k],[1,'hospital']);
  s=X.act(visit('jail',s=>{s.lots[3]={owner:2,lv:2,wrap:null};s.players[2].allies=['xin'];s.roam=s.roam.filter(r=>r.c!=='xin');}),'buy:thug:2');assert.deepEqual([s.lots[3].lv,s.players[2].stay.k,s.events.some(e=>e.k==='perk'&&e.c==='xin')],[2,'hospital',true],'小昕擋住流氓');
  assert.equal(visit('jail',s=>{s.players[0].cash=100;}).turn,1,'請不起就直接走');
  s=visit('hospital',s=>{s.players[1].cards=['nope'];});s=X.act(s,'buy:nurse:1');assert.deepEqual([s.ask.k,s.ask.i],['nope',1]);assert.equal(X.act(s,'nope').players[1].stay,null,'想得美擋得掉強制送醫');
  s=X.act(visit('clinic',s=>{s.players[1].god={k:'mazu',left:3};}),'buy:doctor:1');assert.equal(s.players[1].seal,null);assert.equal(s.players[0].seal,'sleep','媽祖把針丟回去');
  s=X.act(visit('market'),'buy:dart');{const b=s.events.find(e=>e.k==='balloon');assert(b.n>=1&&b.n<=6);assert.equal(cash(s)[0],2000+b.n*200);}
  s=X.act(visit('market'),'buy:claw');assert.deepEqual([s.players[0].cards.length,cash(s)[0]],[1,1800]);
  s=X.act(visit('mazu',s=>{s.players[1].pos=at('fuxing');s.players[2].pos=at('puyan');}),'buy:parade');
  assert.deepEqual([s.players[0].pos,cash(s)],[M.START,[2600+X.SALARY,1800,1800,1800]],'神轎往前走，路上的人都要包紅包，經過公司照領薪水');
  s=X.act(visit('mazu'),'buy:beg');assert.deepEqual([s.players[0].god.k,cash(s)[0]],['mazu',1400]);
  s=X.act(visit('glass',s=>{s.players[3].pos=at('erlin');}),'buy:mirror:3');assert.deepEqual([s.players[0].pos,s.players[3].pos],[at('erlin'),at('glass')]);
  s=X.act(visit('glass'),'buy:magic:2');assert(s.players[2].dress);assert.equal(cash(s)[0],1700);
  s=visit('hsr');assert.equal(can(s).length,60);assert.equal(X.act(s,'leave').players[0].cash,2000);
  s=X.act(X.act(s,'buy:ticket:'+at('hemei')),'build');assert.equal(s.players[0].pos,at('hemei'));assert.equal(s.lots[at('hemei')].owner,0);assert.equal(cash(s)[0],2000-X.FARE-X.cost(at('hemei'),0));
  assert.equal(visit('hsr',s=>{s.players[0].cash=100;}).turn,1,'錢不夠就跳過');
  s=X.act(visit('canal',s=>{s.players[1].pos=at('clinic');s.players[2].pos=at('xizhou');s.players[3].pos=at('hemei');}),'buy:flood');
  assert.deepEqual(s.players.map(p=>p.pos),[at('canal'),5,at('ershui')+1,at('hemei')]);
  s=X.act(visit('canal',s=>{s.lots[at('beidou')]={owner:1,lv:1,wrap:null};s.lots[at('tianwei')]={owner:1,lv:3,wrap:null};s.lots[at('hemei')]={owner:2,lv:1,wrap:null};}),'buy:bill');assert.deepEqual(cash(s),[2200,1800,2000,2000]);
  s=X.act(visit('lighthouse',s=>{s.gifts[1]=45;s.players[2].pos=59;}),'buy:beam');assert.equal(s.gifts[1],58,'有人站著就往回一格，不會跑出南圈');
  s=X.act(visit('lighthouse'),'buy:find');assert.equal(s.players[0].allies.length,1);
  s=X.act(visit('flower'),'buy:bouquet');assert.deepEqual([s.players[0].free,cash(s)[0]],[1,1800]);
  s=X.act(visit('flower'),'buy:bloom');assert.equal(s.players[0].bloom,true);
  while(!(s.turn===0&&s.round===2))s=X.act(s,X.cpu(s));
  assert.equal(s.players[0].bloom,false);
  for(const id of ['cards','tools']){s=visit(id);assert.equal(new Set(s.ask.goods).size,3);assert(s.ask.goods.every(c=>X.stock(id).includes(c)));const c=s.ask.goods[1];s=X.act(s,'buy:'+c);assert.deepEqual([s.players[0].cards,cash(s)[0]],[[c],2000-X.price(c)]);}
});
test('大富翁：店家要停在那格才進得去，路過不攔人也不會多一台車',()=>{
  for(const id of Object.keys(X.SPOTS).filter(k=>M.tiles.some(x=>x.id===k))){
    const t=at(id), s=base();Object.assign(s.players[0],{pos:M.prev(t),ride:null,cash:9000,merit:X.MERITS});
    const way=M.side(t), past=M.next(M.next(t,way),way), n=ask(s,past);
    assert(!n.events.some(e=>e.k==='spot'&&e.id===id||e.k==='ride'),id+' 路過就進去了');assert.equal(n.players[0].ride,null);assert.equal(n.events.filter(e=>e.k==='step').pop().t,past);
  }
  let s=visit('garage',s=>{s.players[0].ride=null;});assert.equal(s.ask.id,'garage');assert.deepEqual(X.options(s),['leave','buy:scooter','buy:car','buy:pink','buy:flat:1','buy:flat:2','buy:flat:3']);
  let n=X.act(s,'buy:car');assert.deepEqual([n.players[0].ride,n.players[0].cash,n.turn],['car',2000-X.RIDES.car.fee,0]);assert.deepEqual(X.options(n),['leave','buy:flat:1','buy:flat:2','buy:flat:3'],'買了車，還能再買一件整人的');
  n=X.act(n,'buy:flat:1');assert.deepEqual([n.players[1].lame,n.turn],[true,1],'兩樣都買了就換人');
  n=X.act(s,'buy:flat:1');assert.deepEqual([n.turn,X.options(n)],[0,['leave','buy:scooter','buy:car']],'先整人也能回頭買車，買不起的不列');assert.equal(X.act(n,'buy:scooter').turn,1);
  assert.deepEqual([X.act(s,'leave').players[0].ride,X.act(s,'leave').turn],[null,1]);
  assert.deepEqual(rides(visit('garage',s=>{s.players[0].ride='boar';})),['leave','buy:car','buy:pink'],'只賣比現在好的');
  assert.deepEqual(['car','ufo'].map(r=>rides(visit('garage',s=>{s.players[0].ride=r;}))),[['leave','buy:pink'],['leave','buy:pink']]);
  s=visit('garage',s=>{s.players.forEach(p=>{p.ride=null;});s.players[0].ride='pink';});assert.deepEqual([s.ask.id,s.turn,s.players[0].ride],[undefined,1,'pink'],'粉紅超跑最好了，沒得換、也沒車可以整就不進店');
  assert.deepEqual(X.options(visit('garage',s=>{s.players[0].ride=s.players[2].ride='pink';s.players[3].ride='boar';})),['leave','buy:flat:1','buy:spike:2'],'已經開最好的車，踩到也有事做');
  assert.deepEqual(rides(visit('stable',s=>{s.players[0].ride=null;})),['leave','buy:boar','buy:ball','buy:ufo']);
});
test('大富翁：被送到別人的房子要付過路費，自己的不用',()=>{
  const t=M.twin(at('hemei')),run=owner=>X.act(visit('depot',s=>{s.players[1].pos=at('hemei');s.lots[t]={owner,lv:2,wrap:null};}),'buy:turn:1').players.map(p=>p.cash);
  const fee=X.rent({...base(),lots:Object.assign(base().lots,{[t]:{owner:2,lv:2,wrap:null}})},t);
  assert.deepEqual(run(2),[2000,2000-fee,2000+fee,2000]);
  assert.deepEqual(run(1),[2000,2000,2000,2000]);
});
test('大富翁：開局大家一樣，走路、沒有房子',()=>{
  for(let n=2;n<=8;n++){
    const s=X.create(X.COLLEAGUES.slice(0,n),n*77);
    assert(s.lots.every(l=>l.owner==null));assert(s.players.every(p=>p.cash===2000&&p.ride==null&&p.cards.length===2));
  }
});
test('大富翁：買地、加蓋都先問，可以不要',()=>{
  let s=ask(base(),3);assert.deepEqual([s.ask.k,s.ask.fee,s.lots[3].owner,s.players[0].cash,X.options(s)],['lot',X.cost(3,0),null,2000,['skip','build']]);
  const no=X.act(s,'skip');assert.deepEqual([no.turn,no.lots[3].owner,no.players[0].cash],[1,null,2000]);
  const yes=X.act(s,'build');assert.deepEqual([yes.turn,yes.lots[3],yes.players[0].cash],[1,{owner:0,lv:1,wrap:null},2000-X.cost(3,0)]);
  s=base();s.lots[3]={owner:0,lv:1,wrap:null};s=ask(s,3);assert.deepEqual([s.ask.k,s.ask.lv,s.ask.fee],['lot',1,X.cost(3,1)]);assert.equal(X.act(s,'build').lots[3].lv,2);
  s=base();s.players[0].cash=100;s=ask(s,3);assert.equal(s.turn,1,'買不起就不問');
});
test('大富翁：走的步數跟骰子點數一樣；搭檔雯雯擲完才問要不要多走 1 步',()=>{   // 沒被東西擋下、沒中途停下來問的那幾次才比
  let seen=0;
  for(let seed=1;seed<400;seed++){
    const s=base(),wen=seed%2;s.rng=seed*7919;s.players[0].pos=8;s.players[0].ride=[null,'scooter','ufo'][seed%3];if(wen){s.players[0].allies=['wen'];s.roam=s.roam.filter(r=>r.c!=='wen');}
    let n=X.act(s,'roll');const sum=n.events.find(e=>e.k==='dice').d.reduce((a,b)=>a+b,0),plus=wen&&seed%4>1?1:0;
    if(wen){
      assert.deepEqual([n.ask.k,n.ask.i,n.ask.n,X.options(n)],['step',0,sum,['step:0','step:1']]);assert.equal(n.events.filter(e=>e.k==='step').length,0,'還沒選就先走了');assert.equal(X.can(n,'step:2'),false);assert(X.options(n).includes(X.cpu(n)),'電腦也要會選');
      n=X.act(n,'step:'+plus);assert.equal(n.events.some(e=>e.k==='perk'&&e.c==='wen'),!!plus,'多走才算幫上忙');
    }
    if(!n.ask.left&&!n.events.some(e=>e.k==='detain')){seen++;assert.equal(n.events.filter(e=>e.k==='step').length,sum+plus);}
  }
  assert(seen>100);
  let s=base();s.players[0].pos=8;s.players[0].slow=2;s.players[0].allies=['wen'];s=X.act(s,'roll');assert.deepEqual([s.ask.k==='step',s.events.filter(e=>e.k==='step').length],[false,1],'被打成烏龜就只能走 1 步，不問');
});
test('大富翁地圖：每棟建築有自己的位置，不會蓋在路上，也不會互相疊住',()=>{
  const road=new Set(M.at.map(String)), spots=M.tiles.map((x,t)=>x.art?M.plot[t]:null).filter(Boolean);
  spots.push(...M.tiles.flatMap((x,t)=>x.bank?[M.bank[t]]:[]));
  assert.equal(spots.length,50);
  spots.forEach((p,i)=>{
    assert.ok(!road.has(String(p)),'蓋在路上：'+p);
    spots.slice(i+1).forEach(q=>assert.ok(Math.max(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))>=.7,'疊在一起：'+p+' '+q));
  });
  M.tiles.forEach((x,t)=>{if(x.art)assert.ok(Math.hypot(M.plot[t][0]-M.at[t][0],M.plot[t][1]-M.at[t][1])<1.2,x.name+'離自己的格子太遠');});
  // 斜著看：房子寬一格、高一格多，後面的格子中心不可以被它蓋住
  const see=([c,r])=>[c-r,(c+r)*.625];
  M.tiles.forEach((x,t)=>{if(!x.art)return;const [a,b]=see(M.plot[t]),foot=b+.375;M.at.forEach((q,u)=>{const [x1,y1]=see(q);assert.ok(!(y1<b&&y1>foot-1.1&&Math.abs(x1-a)<.5),x.name+'擋到後面的'+M.tiles[u].name);});});
});
// 站到別人的房子上，看神明有沒有發威。
const with_=(k,big,set)=>{const s=base();s.players[0].pos=8;s.lots[11]={owner:1,lv:2,wrap:null};s.players[0].god={k,big,left:3};set?.(s);return step(s,11);};
const land0=s=>{s.lots[11]={owner:null,lv:0,wrap:null};};
test('大富翁：好神明的效果，大神比小神強',()=>{
  const fee=X.rent(with_('tiger'),11);
  let s=with_('wealth',true);assert.deepEqual([s.turn,s.players[0].cash,s.lots[11].owner],[1,2000,1],'大財神免付');
  assert.equal(with_('wealth',false).ask.fee,fee/2,'小財神半價');
  s=with_('earth');assert.deepEqual([s.lots[11].owner,s.lots[11].lv,s.players[0].god.k],[0,2,'earth'],'土地公占下來，三回合內都有效');
  s=with_('tiger',false,s=>{s.lots[9]={owner:2,lv:1,wrap:null};s.lots[10].owner??=null;});assert.deepEqual([s.players[0].cash,s.players[1].cash,s.players[2].cash],[2300,1850,1850],'經過誰的房子就咬誰');
  s=with_('luck',true,land0);assert.deepEqual([s.players[0].cash,s.lots[11].lv],[2000-X.cost(11,0),2],'大福神多送一層');
  s=with_('angel',false,s=>{s.lots[9]={owner:2,lv:1,wrap:null};});assert.deepEqual([s.lots[9].lv,s.lots[11].lv],[2,3],'天使沿路加蓋，別人的也會');
  s=base();s.players[0].god={k:'prince',left:3};assert.equal(X.act(s,'roll').events.find(e=>e.k==='dice').d.length,3);
});
test('大富翁：歪神的效果，以及三回合後離開',()=>{
  const fee=with_('tiger').ask.fee;
  assert.equal(with_('jinx',true).ask.fee,fee,'歪神不影響過路費');
  let s=with_('jinx',true,land0);assert.deepEqual([s.lots[11].owner,s.players[0].cash],[null,2000],'大衰神一定蓋不成');
  s=with_('devil',false,s=>{s.lots[9]={owner:0,lv:1,wrap:null};});assert.deepEqual([s.lots[9].owner,s.lots[11].lv],[null,1],'惡魔連自己的也拆');
  // 魔神仔：不管怎麼擲，都停在擲得到的格子裡最倒楣的那一格；點數、路口、坐騎、烏龜、雯雯、倒著走都一樣
  const lead=(pos,bad,set)=>{const s=base();s.gods=[];s.folk=[];s.roam=[];s.gifts=[null,null];s.players[0].pos=pos;s.players[0].ride=null;s.players[0].god={k:'imp',left:3};s.lots[bad]={owner:1,lv:3,wrap:null};set?.(s);return s;};
  const F=M.FORK, far=(n,w)=>{let t=F;while(n--)t=M.next(t,w);return t;}, lots=[...Array(M.tiles.length).keys()].filter(t=>M.tiles[t].kind==='lot');
  const until=(ok,n)=>{for(let k=n[0];k<=n[1];k++)for(const w of [0,1]){const t=far(k,w);if(lots.includes(t)&&ok(k))return [t,k,w];}};
  for(let r=1;r<40;r++) for(const [name,pos,[bad],set] of [['一顆',F,until(k=>k>=3,[1,6])],['兩顆',F,until(k=>k>=8,[2,12]),s=>{s.players[0].ride='car';}],['雯雯',F,until(k=>k>=3,[1,6]),s=>{s.players[0].allies=['wen'];}],['阿米',F,until(k=>k>=3,[1,6]),s=>{s.players[0].allies=['ami'];}]]){
    const n=X.act(lead(pos,bad,s=>{s.rng=r*7919;set?.(s);}),'roll'), st=n.events.filter(e=>e.k==='step');
    assert.equal(st.at(-1).t,bad,'魔神仔沒有帶去最貴的地方：'+name);assert(n.events.every(e=>e.k!=='dice'||e.d.every(x=>x>=1&&x<=6)),name+' 骰子點數不對');assert.notEqual(n.ask.k,'way');assert.notEqual(n.ask.k,'dice');}
  s=lead(F,until(()=>true,[1,1])?.[0]??far(2,0),s=>{s.players[0].slow=2;});s=X.act(s,'roll');assert.equal(s.events.filter(e=>e.k==='step').length,1,'烏龜還是只走一步');assert.notEqual(s.ask.k,'way');
  s=lead(20,lots.filter(t=>t<20&&t>=14)[0],s=>{s.players[0].flip=true;});const behind=s.lots.findIndex(l=>l.owner===1);s=X.act(s,'roll');assert.equal(s.events.filter(e=>e.k==='step').at(-1).t,behind,'倒著走也被牽去最倒楣的一格');
  s=lead(9,12,s=>{s.drops[13]={k:'mine',by:1};s.lots[12]={owner:null,lv:0,wrap:null};});s=X.act(s,'roll');assert.equal(s.players[0].stay?.k,'hospital','沒有房子可以付錢，就帶去踩地雷');
  // 路上有東西時，挑的是真的走得到的那一種：被路障攔下來的不算、坑和豆花的錢也算、推土機先拆掉一層再算
  const stop=(pos,set)=>{const s=lead(pos,pos+1,s=>{s.lots[pos+1]={owner:null,lv:0,wrap:null};set(s);});return X.act(s,'roll');}, rent=(t,lv)=>({owner:1,lv,wrap:null});
  assert.equal(stop(10,s=>{s.lots[11]=rent(11,1);s.lots[16]=rent(16,3);s.drops[13]={k:'cone',by:1};}).players[0].pos,11,'貴的那間被路障擋住，改帶去走得到的收費房');
  assert.equal(stop(10,s=>{s.lots[11]=rent(11,1);s.lots[16]=rent(16,3);s.drops[13]={k:'cone',by:0};}).players[0].pos,11,'自己放的路障照樣攔住自己');
  assert.equal(M.side(stop(F,s=>{s.drops[far(1,0)]={k:'cone',by:1};s.lots[far(2,1)]=rent(far(2,1),1);s.lots[far(6,0)].owner=null;}).players[0].pos),M.side(far(1,1)),'一邊被擋住就帶去另一邊');
  assert.equal(stop(10,s=>{s.lots[16]=rent(16,1);s.players.slice(1).forEach(q=>{q.pos=16;});}).players[0].pos,16,'收費房裡站了三個人，照樣帶去付錢');
  assert.notEqual(stop(17,s=>{s.gifts=[22,null];}).players[0].pos,22,'不會帶去撿大紅包');
  for(let t=10;t<15;t++)for(let r=1;r<9;r++){const n=stop(9,s=>{s.rng=r*7919;s.players.forEach((q,i)=>{if(i)q.pos=29+i;});s.players[1].pos=t;s.players[1].god=poor();});assert.deepEqual([n.events.filter(e=>e.k==='step').at(-1).t,n.events.find(e=>e.k==='god'&&e.g==='poor')?.i],[t,0],'沒有別的倒楣事，就帶你去踩窮神');}
  assert.equal(stop(9,s=>{s.players[0].bomb=5;s.players[1].pos=15;}).players[0].bomb!=null,true,'不會幫忙把炸彈丟給別人');
  for(const [name,set] of [['地上有土地公',s=>{s.gods=[{k:'earth',big:false,t:16}];}],['站著帶土地公的人',s=>{s.players[2].pos=16;s.players[2].god={k:'earth',big:false,left:3};}],['地上有大財神',s=>{s.gods=[{k:'wealth',big:true,t:16}];}]])
    assert.equal(stop(10,s=>{s.lots[11]=rent(11,1);s.lots[16]=rent(16,3);set(s);}).players[0].pos,11,name+'：去了反而免付，改帶去真的要付錢的那間');
  s=stop(10,s=>{s.lots[11]=rent(11,1);s.lots[12]=rent(12,1);s.players[1].pos=11;s.players.slice(2).forEach(q=>{q.pos=30;});});assert.deepEqual([s.players[0].pos,s.players[0].god?.k],[12,'imp'],'兩間一樣貴，不會挑到能把牠丟給別人的那間');
  s=stop(F,s=>{s.drops[far(4,1)]={k:'pit',by:1};});assert(s.events.some(e=>e.k==='trap'&&e.what==='pit'),'坑也是倒楣事');
  s=base();s.players[1].god={k:'aunt',left:3};s.players[1].allies=['wen'];s.roam=s.roam.filter(r=>r.c!=='wen');s.players[0].pos=9;
  s=step(s,11);assert.deepEqual(s.players[1].allies,[]);assert(s.roam.some(r=>r.c==='wen'),'被叼走的搭檔回到地圖上');
  s=base();s.players[1].god={k:'death',left:0};s.players[0].pos=9;s=step(s,11);
  assert.deepEqual([s.players[1].god,s.players[1].pos,s.turn],[null,at('hospital'),2],'死神時間到就住院');
  s=X.act(s,X.cpu(s));while(s.players[1].stay){s=X.act(s,X.cpu(s));assert(s.round<3,'住太久');}
  assert.equal(s.players[1].stay,null,'住院停一回合就出來');
});
test('大富翁：附身當下的好處和壞處',()=>{
  const got=(k,big)=>{const s=base();s.players[0].pos=9;s.players[0].cards=['dice','pit','cone'];s.gods=[{k,big,t:11}];s.lots[11]={owner:0,lv:3,wrap:null};return step2(s,11);};
  const step2=(s,t)=>X.act(s,'card:dice:'+t);
  assert.equal(got('wealth',true).players[0].cash,3000);assert.equal(got('wealth',false).players[0].cash,2500);
  assert.equal(got('luck',false).players[0].cards.length,3);
  assert.equal(got('jinx',true).players[0].cards.length,1);
});
test('大富翁：神明、搭檔球、路人都要停在那格才算，路過留在原地',()=>{
  const put={神明:s=>{s.gods=[{k:'jinx',big:true,t:11}];},球:s=>{s.roam=[{c:'wen',t:11}];s.pod.wen=0;},...Object.fromEntries(Object.keys(X.FOLKS).map(k=>[k,s=>{s.folk=[{k,t:11}];}]))};
  const pic=s=>[s.gods,s.roam,s.folk].map(l=>l.filter(x=>x.t===11).length).join(''), hit=e=>['god','ally','npc'].includes(e.k);
  for(const [what,set] of Object.entries(put)){
    const to=t=>{const s=base();s.players[0].pos=9;s.players[0].ride='car';s.lots[11]={owner:1,lv:1,wrap:null};s.lots[12]={owner:null,lv:0,wrap:null};set(s);return [pic(s),ask(s,t)];};
    let [was,s]=to(12);assert(!s.events.some(hit),what+' 路過就碰上');assert.equal(pic(s),was,what+' 路過就不見');assert.deepEqual([s.players[0].pos,s.players[0].cash,s.players[0].ride],[12,2000,'car'],what);
    [was,s]=to(11);assert(what==='crew'?s.events.some(e=>e.k==='pass'):s.events.some(hit),what+' 停下來沒碰上');
  }
  // 整局都一樣：碰上以後不會再往前走；搭檔球不會自己滾到人腳下
  let n=0;for(let g=1;g<=60;g++){let s=X.create([0,1,2,3].map(i=>ALL[(g+i*2)%9]),g*7919);
    while(s.ask.k!=='over'){const id=X.cpu(s);s=X.act(s,id);s.events.forEach((e,k)=>{if(!(e.k==='npc'&&e.how!=='punch'||e.k==='ally'||e.k==='god'&&e.t!=null))return;n++;const end=s.events.findIndex((x,j)=>j>k&&x.k==='turn');
      assert(!s.events.slice(k,end<0?undefined:end).some(x=>x.k==='step'&&x.i===e.i&&x.how!=='truck'),e.k+' 碰上了還在走');
      if(e.k==='ally'&&id!=='buy:find'&&!s.events.slice(0,k).some(x=>x.k==='event'&&x.n==='搭檔來投靠'))assert(s.events.slice(0,k).some(x=>x.k==='swap'||['step','fly'].includes(x.k)&&x.i===e.i),'沒有走到就拿到搭檔');});}}
  assert(n>200);
});
test('大富翁：搬人的牌被媽祖丟回來，自己一樣碰上落點的東西，但搶不到人',()=>{
  for(const mazu of [false,true])for(const [what,set,ok] of [['財神',s=>{s.gods=[{k:'wealth',big:false,t:11}];},p=>p.god?.k==='wealth'],['球',s=>{s.roam=s.roam.filter(r=>r.c!=='wen');s.roam.push({c:'wen',t:11});s.pod.wen=0;},p=>p.allies[0]==='wen'],['野狗',s=>{s.folk=[{k:'dog',t:11}];},p=>p.stay?.k==='hospital']]){
    const s=base();s.players[1].pos=30;s.players[0].cards=['warp'];if(mazu)s.players[1].god={k:'mazu',left:3};set(s);assert(ok(X.act(s,'card:warp:1:11').players[mazu?0:1]),what+(mazu?'丟回自己':'送對手'));}
  let s=base();s.players[0].pos=17;s.players[0].cards=['rocket'];s.players[1].pos=30;s.players[1].god={k:'mazu',left:3};s.gods=[{k:'tiger',big:false,t:11}];assert.equal(X.act(s,'card:rocket:1').players[0].god?.k,'tiger','沖天炮倒退六格');
  s=base();s.players[0].pos=9;s.players[0].cards=['thread'];Object.assign(s.players[1],{pos:30,god:{k:'mazu',left:3},allies:['wen']});s.roam=s.roam.filter(r=>r.c!=='wen');s=X.act(s,'card:thread:1');
  assert.deepEqual([s.players[0].pos,s.players[0].allies,s.players[1].allies],[30,[],['wen']],'牌被擋下來，不能反而搶到搭檔');
});
test('大富翁：路人，野狗咬人、警察攔車、工程車免過路費、乞丐、扒手、造型師',()=>{
  const met=(k,set)=>{const s=base();s.players[0].pos=9;s.lots[11]={owner:0,lv:3,wrap:null};s.folk=[{k,t:11}];set?.(s);return step(s,11);};
  let s=met('dog');assert.deepEqual([s.players[0].pos,s.players[0].stay?.k,s.turn],[at('hospital'),'hospital',1]);
  s=met('dog',s=>{s.players[0].ride='car';});assert.equal(s.players[0].pos,11);assert(!s.folk.some(x=>x.k==='dog'),'跑車撞飛野狗');
  s=met('cop',s=>{s.players[0].ride=null;});assert.equal(s.players[0].cash,2000,'走路沒事');
  s=met('cop',s=>{s.players[0].ride='scooter';});assert.deepEqual([s.players[0].cash,s.players[0].ride],[1500,null]);
  assert.equal(met('beggar').players[0].cash,1800);assert.equal(met('thief').players[0].cash,1700);
  s=met('stylist');assert.deepEqual([s.ask.k,s.players[0].pos,X.options(s).length],['stylist',11,s.players.reduce((n,p)=>n+X.LOOKS[p.c].length,0)],'停下來選人');
  s=X.act(s,'look:2:1');assert.deepEqual([s.players[2].dress.k,s.players[0].pos,s.turn],[1,11,1]);
  s=met('stylist',s=>{s.lots[11]={owner:1,lv:1,wrap:null};});s=X.act(s,'look:2:1');assert.equal(s.ask.k,'toll','選完再算腳下那一格');
  s=met('crew',s=>{s.lots[11]={owner:1,lv:2,wrap:null};});assert.deepEqual([s.players[0].cash,s.players[1].cash,s.turn,s.folk.some(x=>x.k==='crew')],[2000,2000,1,true],'施工中收不到過路費');assert(s.events.some(e=>e.k==='pass'));
});
test('大富翁：算命師，擲骰或塞紅包，當場應驗一次，之後每回合不會再跳小事件',()=>{
  const meet=()=>{const s=base();s.players[0].pos=9;s.players[1].pos=40;s.folk=[{k:'seer',t:11}];s.lots[11]={owner:0,lv:3,wrap:null};return step(s,11);};
  let s=meet();assert.equal(s.ask.k,'seer');
  const dice=X.act(s,'cast:1').events.find(e=>e.k==='tell');assert(dice.die>=1&&dice.die<=6&&dice.i===1);
  s=X.act(s,'bribe:1:4');assert.deepEqual([s.players[0].cash,s.players[0].pos,s.turn],[2000-X.SEER,11,1]);
  assert.equal(s.players[1].cash,1000,'大凶當場賠');
  for(let n=0;n<60;n++){s=X.act(s,X.cpu(s));assert(!s.events.some(e=>['gain','pay'].includes(e.k)&&e.why==='omen')||s.events.some(e=>e.k==='tell'),'沒有算命就不會跳吉凶');}
  s=X.act(meet(),'bribe:0:0');assert.equal(s.players[0].cash,2000-X.SEER+1000);
  s=meet();s.players[0].cash=100;assert.equal(X.options(s).length,4,'塞不起紅包就只能擲骰');
  // 直接飛到算命師那格也要問
  s=base(['wen','niu','qi','geng']);s.players[0].rage=X.RAGE;s.folk=[{k:'seer',t:11}];s=X.act(s,'ult:11');assert.equal(s.events.find(e=>e.k==='fly').how,'stage','雯雯到場開趴');assert.equal(s.ask.k,'seer');s=X.act(X.act(s,'cast:2'),'build');assert.deepEqual([s.turn,s.ask.k,s.lots[11].owner],[0,'turn',0]);
});
test('大富翁：打完十回合，冠軍幫最後一名挑造型才公布結果',()=>{
  let s=X.create(['jing','niu','qi','geng'],9);while(s.ask.k!=='crown')s=X.act(s,X.cpu(s));
  const r=X.rank(s);assert.deepEqual([s.ask.i,s.ask.to],[r[0].i,r.at(-1).i]);
  s=X.act(s,'crown:2');assert.equal(s.ask.k,'over');assert.equal(s.players[r.at(-1).i].dress.k,2);assert.deepEqual(X.rank(s),r);
});
test('大富翁：二林監獄，蹲兩回合或繳保釋金，關著收不到過路費',()=>{
  let s=hit('frame',s=>{s.lots[3]={owner:1,lv:2,wrap:null};});
  assert.deepEqual([s.players[1].pos,s.players[1].stay],[at('jail'),{k:'jail',left:X.JAIL}]);assert.equal(X.toll(s,s.players[0],3),null);
  s.players[0].pos=9;s=step(s,11);assert.deepEqual([s.ask.i,s.ask.k],[1,'jail']);
  const out=X.act(s,'bail');assert.deepEqual([out.players[1].cash,out.players[1].stay,out.ask.k],[1500,null,'turn']);
  const sit=X.act(s,'sit');assert.deepEqual([sit.players[1].stay.left,sit.turn],[1,2]);
});
test('大富翁：變裝，碰到人就要付封口費，三回合後換回來',()=>{
  let s=base();s.players[0].cards=['dress'];assert.equal(X.options(s).filter(o=>o.startsWith('card:dress')).length,s.players.slice(1).reduce((n,p)=>n+X.LOOKS[p.c].length,0));
  s=X.act(s,'card:dress:1:2');assert.equal(s.players[1].dress.k,2);
  s.players[0].pos=9;s.players[1].pos=10;s.lots[11]={owner:0,lv:3,wrap:null};s=step(s,11);assert.deepEqual([s.players[0].cash,s.players[1].cash],[2000+X.PHOTO,2000-X.PHOTO]);
  assert(X.COLLEAGUES.every(c=>X.LOOKS[c].length>=3));assert.deepEqual(X.LOOKS.niu.map(x=>x[0]),['珍珠奶茶','殭屍大人','灌酒酒鬼','蛋頭媽媽'],'牛牛的香蕉換成酒鬼和蛋頭媽媽');
  s.players[1].dress.left=0;while(s.turn!==0)s=X.act(s,X.cpu(s));while(s.turn!==1)s=X.act(s,X.cpu(s));assert.equal(s.players[1].dress,null);
});
const hit=(c,set)=>{const s=base();s.players[0].cards=[c];s.players[1].pos=20;set?.(s);return X.act(s,'card:'+c+':1');};
test('大富翁：新卡片各自的效果',()=>{
  let s=hit('turtle');assert.equal(s.players[1].slow,2);
  s=hit('tax');assert.equal(s.players[1].cash,1600);
  s=hit('seal');assert.equal(s.players[1].seal,'seal');s.players[0].pos=9;s=step(s,11);assert.equal(s.turn,2,'被定住的人跳過');assert.equal(s.players[1].seal,null);
  s=hit('thread',s=>{s.players[0].pos=10;s.players[1].allies=['wen'];s.roam=s.roam.filter(r=>r.c!=='wen');});assert.equal(s.players[1].pos,10);assert.deepEqual(s.players[0].allies,['wen']);
  s=hit('rocket');assert.equal(s.players[1].pos,14);
  s=hit('steal',s=>{s.players[1].cards=['pit'];});assert.deepEqual([s.players[0].cards,s.players[1].cards],[['pit'],[]]);
  s=hit('swap',s=>{s.lots[5]={owner:0,lv:1,wrap:null};s.lots[3]={owner:1,lv:3,wrap:null};});assert.deepEqual([s.lots[5].owner,s.lots[3].owner,s.lots[3].lv],[1,0,3]);
  s=base();s.players[0].cards=['god'];s=X.act(s,'card:god');assert(X.GOOD.includes(s.players[0].god.k));
  s=base();s.players[0].cards=['bwei'];s=X.act(s,'card:bwei');assert.equal(s.events.filter(e=>e.k==='bwei').length,1);
  s=base();s.players[0].cards=['cone'];s=X.act(s,'card:cone:4');s.players[0].pos=9;s=step(s,11);
  s=step(s,6);assert.equal(s.players[1].pos,4,'撞到三角錐就停');assert.equal(s.drops[4],null);
  s=hit('monster',s=>{s.lots[3]={owner:1,lv:3,wrap:null};});assert.deepEqual(s.lots[3],{owner:null,lv:0,wrap:null});
  s=hit('send',s=>{s.players[0].god={k:'jinx',big:true,left:2};});assert.deepEqual([s.players[0].god,s.players[1].god],[null,{k:'jinx',big:true,left:2}]);
  s=base();s.players[0].cards=['sleep'];s=X.act(s,'card:sleep');assert.deepEqual(s.players.map(p=>p.seal),[null,'sleep','sleep','sleep']);
  s=base();s.players[0].cards=['buyout'];s.players[0].pos=3;s.lots[3]={owner:1,lv:1,wrap:null};s=X.act(s,'card:buyout');assert.deepEqual([s.lots[3].owner,s.players[1].cash],[0,2000+X.worth(3,1)]);
  s=base();s.players[0].ride='car';s=X.act(s,'roll');assert.equal(s.events.find(e=>e.k==='dice').d.length,3);
  s=base();s.players[0].cards=['robo'];s.folk=[{k:'dog',t:5}];s.drops[4]={k:'pit',by:1};s=X.act(s,'card:robo');assert.deepEqual([s.folk,s.drops[4]],[[],null]);
  s=base();s.players[0].cards=['hike'];s.lots[3]={owner:0,lv:1,wrap:null};assert.equal(X.act(s,'card:hike').players[0].bloom,true);
});
test('大富翁：燙手山芋碰到人就換人拿，時間到會爆',()=>{
  let s=hit('bomb');assert.equal(s.players[1].bomb,3);
  s.players[0].pos=9;s=step(s,11);assert.equal(s.players[1].bomb,2);
  s.players[1].pos=1;s.players[2].pos=2;s=step(s,3);assert.equal(s.players[1].bomb,null);assert.equal(s.players[2].bomb,1,'傳過去再過一回合');
  s=base();s.players[1].bomb=1;s.players[0].pos=9;s.players[2].pos=s.players[3].pos=30;s=step(s,11);assert.deepEqual([s.players[1].bomb,s.players[1].pos,s.turn],[null,at('hospital'),2],'爆炸送醫院');
});
test('大富翁：定時炸彈爆炸，同一格的人一起送醫院，媽祖擋得住',()=>{
  let s=base();s.players[1].bomb=1;s.players[0].pos=9;s.players.slice(1).forEach(p=>{p.pos=20;});s.players[3].god={k:'mazu',left:3};s=step(s,11);
  assert.deepEqual(s.events.filter(e=>e.k==='detain').map(e=>e.i),[1,2]);assert(s.events.some(e=>e.k==='perk'&&e.g==='mazu'));
});
test('大富翁：不想付過路費可以改擲骰子，點數大的贏、平手重擲，不問出什麼拳；法院由被告挑',()=>{
  const sum=d=>d[0]+d[1],all=Array.from({length:80},(_,r)=>{let s={...landed(),rng:r+1};const cash=s.players[0].cash,fee=s.ask.fee;s=X.act(s,'duel:dice');assert.equal(s.ask.k,'bet');s=X.act(X.act(s,'bet:0'),'bet:1');
    const rolls=s.events.filter(e=>e.k==='rps'),e=rolls.at(-1);assert(rolls.every(x=>x.dice&&[...x.x,...x.y].every(n=>n>=1&&n<=6)));assert(rolls.slice(0,-1).every(x=>x.win==null&&sum(x.x)===sum(x.y)));
    assert.equal(e.win,sum(e.x)>sum(e.y)?0:1);assert.equal(s.ask.k,e.win?'prank':'greed');assert.equal(s.players[0].cash,cash-(e.win?fee*2:0));
    if(!e.win){const m=X.act(s,'more');assert.notEqual(m.ask.k,'rps');assert(m.events.filter(x=>x.k==='rps').every(x=>x.dice));}return rolls;});
  assert(all.some(r=>r.length>1),'要遇過平手');const wins=all.filter(r=>!r.at(-1).win).length;assert(wins>20&&wins<60);
  let c=X.act(visit('court'),'court:jail:1:indecent');while(c.ask.k==='bet')c=X.act(c,'bet:pass');assert(!X.options(c).includes('rps:dice'),'審判長不能挑');c=X.act(c,'rps:1');assert(X.options(c).includes('rps:dice'));
  const e=(c=X.act(c,'rps:dice')).events.filter(e=>e.k==='rps').at(-1);assert(e.dice);assert.equal(c.duel,null);assert.equal(!!c.players[1].stay,e.win===0);
});
test('大富翁：他請客，過路費換人付；被想得美擋掉就回到原本的選擇',()=>{
  const go=nope=>{const s=base();s.lots[3]={owner:1,lv:2,wrap:null};s.players[2].cards=nope?['nope']:[];const n=step(s,3);n.players[0].cards=['treat'];return X.act(n,'treat:2');};
  let s=go(false);const fee=X.rent({...s},3);
  assert.deepEqual(s.players.map(p=>p.cash),[2000,2000+fee,2000-fee,2000]);assert.equal(s.turn,1);
  s=go(true);assert.equal(s.ask.k,'nope');s=X.act(s,'nope');
  assert.deepEqual([s.ask.k,s.ask.i,s.ask.t],['toll',0,3]);assert.deepEqual(X.options(s),['pay','duel','duel:dice']);
});

test('大富翁：坐騎決定骰子數，也決定怕不怕野狗、警察、陷阱',()=>{
  const as=(ride,set)=>{const s=base();s.players[0].ride=ride;s.players[0].pos=9;set?.(s);return s;};
  for(const [ride,n] of [[null,1],['scooter',2],['boar',2],['ball',2],['car',3],['ufo',3],['pink',3]]) assert.equal(X.act(as(ride),'roll').events.find(e=>e.k==='dice').d.length,n,ride+' 骰子數');
  // 陷阱：貢丸彈過去、飛碟飛過去，坑還留在原地
  for(const [ride,fall] of [['scooter',true],['boar',false],['ball',false],['ufo',false],['pink',false]]){const s=step(as(ride,s=>{s.drops[10]={k:'pit',by:1};}),12);assert.equal(s.players[0].pos,fall?10:12,ride);assert.equal(s.drops[10]===null,fall||ride==='boar',ride+' 的坑');}
  // 野狗：機車和貢丸會被咬，其他撞飛；被咬就住院，坐騎也沒了
  for(const [ride,bite] of [[null,true],['scooter',true],['ball',true],['boar',false],['car',false],['ufo',false],['pink',false]]){const s=step(as(ride,s=>{s.folk=[{k:'dog',t:12}];}),12);assert.equal(!!s.players[0].stay,bite,ride+' 遇野狗');assert.equal(s.players[0].ride,bite?null:ride);}
  // 警察只攔有車牌的
  for(const [ride,tow] of [['scooter',true],['car',true],['boar',false],['ball',false],['ufo',false],['pink',true]]) assert.equal(step(as(ride,s=>{s.folk=[{k:'cop',t:12}];}),12).players[0].ride,tow?null:ride,ride+' 遇警察');
  // 公司不送坐騎
  const home=as(null,s=>{s.players[0].pos=M.tiles.length-1;});assert.equal(step(home,3).players[0].ride,null);
});
test('大富翁：粉紅超跑最貴，防壞人和豆花以外的陷阱，警察照開單',()=>{
  const R=X.RIDES,{pink}=R;assert(Object.values(R).every(r=>r===pink||r.fee<pink.fee),'金額最貴');assert.equal(pink.dice,3);
  const as=set=>{const s=base();s.players[0].ride='pink';s.players[0].pos=10;set?.(s);return s;};
  for(const k of ['dog','beggar','thief','punk']){const s=step(as(s=>{s.folk=[{k,t:13}];}),13),p=s.players[0];assert.deepEqual([p.ride,p.stay,p.cash,p.cards.length,p.rage],['pink',null,2000,0,0],k+' 近不了身');assert.deepEqual(s.folk,[{k,t:13}],k+' 還留在那裡');}
  for(const k of ['pit','cone','mine','bowl']){const s=step(as(s=>{s.drops[11]={k,by:1};}),13);assert.deepEqual([s.players[0].pos,s.players[0].cash,s.players[0].stay],k==='bowl'?[14,1900,null]:[13,2000,null],k);assert.equal(!!s.drops[11],k!=='bowl',k);}
  const m=step(as(s=>{s.players[0].ride=null;Object.assign(s.players[2],{ride:'pink',pos:11});s.drops[11]={k:'mine',by:1};}),11);assert.deepEqual([m.players[2].stay,m.players[2].ride,m.players[0].stay?.k],[null,'pink','hospital'],'別人踩爆同一格的地雷，也炸不到轎子');
  const s=step(as(s=>{s.folk=[{k:'cop',t:13}];}),13);assert.deepEqual([s.players[0].ride,s.players[0].cash],[null,1500],'罰款加拖吊');
  // 二林監獄請來的惡人不能找坐轎子的人，醫院的救護車可以
  const who=(id,k)=>X.options(visit(id,s=>{s.players.forEach(p=>{p.cash=5000;p.cards=['dice'];});s.players[1].ride='pink';})).filter(x=>x.startsWith('buy:'+k+':')).map(x=>+x.split(':')[2]);
  for(const k of ['thief','robber','thug'])assert.deepEqual(who('jail',k),[2,3],k);assert.deepEqual(who('hospital','nurse'),[1,2,3]);
});
test('大富翁：輪到騎機車的人，8+9 都等在他前面六步左右；剛騎上機車他也馬上到',()=>{
  let seen=0,near=0;for(let g=1;g<=40;g++){let s=X.create(['jing','niu','qi','geng'],g*31);s.players[2].ride='scooter';for(let n=0;n<400&&s.round<4&&s.ask.k!=='over';n++){s=X.act(s,X.cpu(s));const p=s.players[s.turn];if(s.ask.k!=='turn'||!s.events.some(e=>e.k==='turn')||p.ride!=='scooter')continue;const k=s.folk.filter(x=>x.k==='punk'),d=k.map(x=>M.ahead(p.pos,x.t));assert.equal(k.length,1);assert(s.folk.length<=6);near+=d[0]>=4&&d[0]<=8;seen++;}}
  assert(seen>40&&near>seen*.95,'驗到幾次 '+seen+'，四到八步 '+near);
  const s=base();s.players[0].ride=null;s.players[0].cards=['scooter'];const n=X.act(s,'card:scooter');assert.equal(n.players[0].ride,'scooter');assert.deepEqual(n.folk.map(x=>[x.k,M.ahead(n.players[0].pos,x.t)]),[['punk',6]]);assert(X.options(n).includes('roll:1'),'馬上就能擲兩顆');
});
test('大富翁：機車抽卡、機會、命運都拿得到，已經騎一樣快的不能用',()=>{
  const opts=ride=>{const s=base();s.players[0].ride=ride;s.players[0].cards=['scooter'];return X.options(s).includes('card:scooter');};
  assert.deepEqual([null,'scooter','boar','car'].map(opts),[true,false,false,false]);
  const got=[1,2,3].flatMap(k=>Array.from({length:200},(_,g)=>X.create(['niu','geng','wen','xian'],g*31+k)).flatMap(s=>s.players.flatMap(p=>p.cards))),n=c=>got.filter(x=>x===c).length;assert(n('scooter')>n('turtle')*2,'機車比一般的牌好抽 '+n('scooter'));
  const run=(type,name,set)=>{const s=base();s.events=[];s.players.forEach(p=>{p.ride=null;});set?.(s);X.EVENTS[type].find(e=>e[0]===name)[2](s,s.players[0]);return s;};
  let s=run('chance','尾牙抽中機車');assert.deepEqual(s.players.map(p=>p.ride),['scooter',null,null,null]);s=run('chance','尾牙抽中機車',s=>{s.players[0].ride='car';});assert.deepEqual([s.players[0].ride,s.players[0].cash],['car',2500]);
  s=run('fate','機車行倒店大清倉',s=>{s.players[1].ride='ufo';s.players[2].stay={k:'jail',left:2};});assert.deepEqual(s.players.map(p=>p.ride),['scooter','ufo',null,'scooter']);assert.equal(s.folk.filter(x=>x.k==='punk').length,1);
  let hit=0;for(let g=1;g<=60;g++){let s=X.create([0,1,2,3].map(i=>ALL[(g+i)%8]),g*7919),had=false;while(s.ask.k!=='over'){s=X.act(s,X.cpu(s));had||=s.events.some(e=>e.k==='race');}hit+=had;}assert(hit>=24,'六十局裡只有 '+hit+' 局有人被搶車');
});
test('大富翁：8+9 搶了機車沿路去撞最近的人，沒機車就吵架',()=>{
  const run=(ride,set)=>{const s=base();Object.assign(s.players[0],{ride,pos:9});[32,16,44].forEach((t,k)=>{s.players[k+1].pos=t;});s.folk=[{k:'punk',t:14}];set?.(s);return step(s,14);};
  let s=run('scooter');const e=s.events.find(x=>x.k==='race');
  assert.deepEqual([s.players[0].ride,s.players[0].stay,e.i,e.to],[null,null,0,2],'16 離 14 最近');
  assert.deepEqual([s.players[2].stay?.k,s.players[2].rage,s.players[1].stay,s.players[3].stay],['hospital',1,null,null]);
  assert.equal(e.path.at(-1),16);[14,...e.path].forEach((t,k,a)=>{if(k)assert.equal(M.far(a[k-1],t),1,'一格一格沿著路騎');});assert.deepEqual(s.folk.filter(x=>x.t===14),[]);
  for(const ride of [null,'boar','ball','car','ufo']){s=run(ride);assert.deepEqual([s.players[0].ride,s.players[0].rage,s.players[2].stay],[ride,1,null],ride+' 只是吵架');assert(!s.events.some(x=>x.k==='race'));}
  s=run('scooter',s=>{s.players[3].pos=14;});assert.equal(s.players[3].stay?.k,'hospital','同一格的人最近');assert.equal(s.events.find(x=>x.k==='race').path.length,2,'繞一格回來撞');
  s=run('scooter',s=>{s.players[2].stay={k:'jail',left:2};s.players[2].pos=at('jail');});assert.equal(s.events.find(x=>x.k==='race').to,1,'關起來的人撞不到');
  for(const set of [s=>{s.players[2].ride='pink';},s=>{s.players[2].god={k:'mazu',left:3};},s=>{s.players[2].god={k:'prince',left:3};},s=>{s.players[2].god={k:'luck',big:true,left:3};}]){s=run('scooter',set);assert.deepEqual([s.players[2].stay,s.players[2].rage,s.players[0].ride,s.events.find(x=>x.k==='race').hard],[null,0,null,true],'擋得住');}
  s=run('scooter',s=>{s.players[2].god={k:'luck',big:false,left:3};});assert.equal(s.players[2].stay?.k,'hospital','小福神擋不住');
  s=run('scooter',s=>{s.players[1].pos=12;s.players[2].pos=13;});assert.deepEqual([s.events.find(x=>x.k==='race').to,s.players[1].stay],[2,null],'一樣近就撞前面那位');
  s=run('scooter',s=>{s.players.slice(1).forEach(p=>{p.stay={k:'jail',left:2};p.pos=at('jail');});});assert.equal(s.events.find(x=>x.k==='race').to,null,'沒人可以撞就騎走');
});
test('大富翁：媽祖接住整人卡丟回去，歪神和山芋近不了身',()=>{
  const L=M.tiles.flatMap((x,t)=>x.kind==='lot'&&x.tier===0?[t]:[]),[A,B,C]=[L[2],L[3],L[4]];
  const at1=(card,set)=>{const s=base();s.players[0].cards=[card];s.players[1].god={k:'mazu',left:3};s.lots[A]={owner:1,lv:2,wrap:null};s.lots[B]={owner:0,lv:2,wrap:null};set?.(s);return s;};
  let s=X.act(at1('wreck'),'card:wreck:1');assert.deepEqual([s.lots[A].lv,s.lots[B].lv],[2,1],'拆到自己的房子');assert.equal(s.events.find(e=>e.k==='bounce').back,true);
  s=X.act(at1('frame'),'card:frame:1');assert.deepEqual([s.players[0].stay?.k,s.players[1].stay,s.turn],['jail',null,1],'自己被抓，這回合也沒了');
  s=X.act(at1('bomb'),'card:bomb:1');assert(s.players[0].bomb>0&&s.players[1].bomb==null);
  s=X.act(at1('jinx'),'card:jinx:1');assert.deepEqual([s.players[0].god?.k,s.players[1].god.k],['jinx','mazu']);
  s=X.act(at1('wreck',s=>{s.players[1].cards=['nope'];}),'card:wreck:1');assert.deepEqual(s.players[1].cards,['nope'],'媽祖擋了就不用出想得美');
  s=X.act(at1('swap',s=>{s.lots[C]={owner:0,lv:1,wrap:null};s.lots[A].lv=3;}),'card:swap:1');assert.equal(s.events.find(e=>e.k==='bounce').back,false);assert.deepEqual([s.lots[A].owner,s.lots[C].owner],[1,0],'丟回去沒意義就作廢');
  s=at1('dice',s=>{s.players[0].god=poor();s.players[0].bomb=2;s.players[0].pos=9;s.players[1].pos=11;});s=X.act(s,'card:dice:11');
  assert.deepEqual([s.players[0].god.k,s.players[1].god.k,s.players[1].bomb],['poor','mazu',null],'停在同一格也傳不過去');
  s=base();s.players[0].god={k:'mazu',left:3};s.players[0].pos=9;s.gods=[{k:'jinx',big:true,t:11}];s=step(s,11);assert.deepEqual([s.players[0].god.k,s.gods.some(g=>g.k==='jinx')],['mazu',false],'踩到歪神，歪神跑掉');
  s=base();s.players[0].bomb=2;s.players[0].pos=9;s.gods=[{k:'mazu',big:false,t:11}];s=step(s,11);assert.equal(s.players[0].bomb,null,'媽祖來了順手丟掉山芋');
});
test('大富翁：媽祖連陷阱也接，挖坑的人自己賠',()=>{
  for(const [k,amt] of [['pit',300],['bowl',100],['cone',0]]){const s0=base();s0.players[0].god={k:'mazu',left:3};s0.players[0].ride=null;s0.players[0].pos=10;s0.drops[11]={k,by:1};
    const s=step(s0,13);assert.deepEqual([s.players[0].pos,s.players[0].cash,s.players[1].cash,s.drops[11]],k==='bowl'?[14,2000-amt,2000+amt,null]:[13,2000+amt,2000-amt,null],k);}
});
test('大富翁：濟公劫富濟貧，三太子踢飛找麻煩的路人',()=>{
  let s=base();s.players[1].god={k:'monk',left:3};s.players[3].cash=5000;s.players[0].pos=9;s=step(s,12);assert.deepEqual([s.players[1].cash,s.players[3].cash],[2300,4700]);
  for(const k of ['dog','beggar','thief','cop']){s=base();s.players[0].god={k:'prince',left:3};s.players[0].pos=9;s.folk=[{k,t:14}];s=step(s,14);assert.deepEqual([s.players[0].pos,s.players[0].cash,s.players[0].ride,s.folk],[14,2000,'scooter',[]],k);}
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
test('大富翁：突發新聞十五輪大約五則，第三輪起才有，同一則不重複，九種都會出現',()=>{
  const seen=new Set();let all=0;
  for(let g=1;g<=60;g++){
    let s=X.create([0,1,2,3].map(i=>ALL[(g+i)%9]),g*7919,'quick');const mine=[];
    while(s.ask.k!=='over'){s=X.act(s,X.cpu(s));for(const [n,e] of s.events.entries())if(e.k==='news'){assert(e.round>=3&&e.n&&e.d);assert(s.events.slice(n).some(x=>x.k==='turn'),'演完要換人，畫面才會切回來');mine.push(e.id);}}
    assert.equal(new Set(mine.slice(0,9)).size,Math.min(9,mine.length),'九種都出過以前，同一則不能出現兩次');mine.forEach(k=>seen.add(k));all+=mine.length;
  }
  assert.deepEqual([...seen].sort(),Object.keys(X.NEWS).sort());assert(all/60>4&&all/60<6.5,'一局平均 '+all/60+' 則');
});
test('大富翁：突發新聞每一種的效果',()=>{
  const lot=(owner,lv)=>({owner,lv,wrap:null}),z=M.tiles.flatMap((t,n)=>t.zone===M.tiles[at('lukang')].zone?[n]:[]),far=M.tiles.findIndex((t,n)=>t.kind==='lot'&&!z.includes(n));
  const built=s=>{s.lots[z[0]]=lot(1,2);s.lots[z[1]]=lot(2,1);s.lots[far]=lot(3,3);},lv=s=>[z[0],z[1],far].map(t=>s.lots[t].lv),guard=s=>{built(s);s.players[1].allies=['xin'];s.roam=s.roam.filter(r=>r.c!=='xin');s.bag=s.bag.filter(c=>c!=='xin');s.players[2].god=god('luck',3,true);};
  const raw=(id,set,ts)=>{const s=base();s.round=5;s.events=[];set?.(s);X.NEWS[id].go(s,ts?.filter(t=>s.lots[t].owner!=null));return s;};
  let s=raw('typhoon',s=>{built(s);s.drops[7]={k:'mine',by:0};},z);assert.deepEqual([lv(s),s.lots[z[1]].owner,s.drops.filter(Boolean)],[[1,0,3],null,[]]);
  assert.deepEqual(lv(raw('typhoon',guard,z)),[2,1,3],'小昕、大福神擋得住');
  assert.deepEqual(lv(raw('quake',built)),[2,1,2]);assert.equal(X.NEWS.quake.when(raw('rain')).length,0,'沒有高樓就不地震');
  s=raw('flood',built,z);assert.deepEqual([X.toll(s,s.players[0],z[0]),X.toll(s,s.players[0],far)?.to],[null,3]);s.round++;assert.equal(X.toll(s,s.players[0],z[0]).to,1,'下一輪就退水');
  s=raw('crowd',built);const twice=X.rent(s,far);s.round++;assert.equal(twice,2700);assert.equal(X.rent(s,far),1800);
  s=raw('meteor',s=>{built(s);s.players.forEach(p=>{p.pos=far;});s.players[0].god=god('mazu');});assert.equal(s.events.filter(e=>e.k==='blast').length,3);assert(!s.players[0].stay,'媽祖擋得住');assert(s.lots[far].lv<3===s.players.slice(1).every(p=>p.stay));
  s=raw('flu');assert.equal(s.players.filter(p=>p.stay?.k==='hospital').length,2);
  s=raw('alien',s=>{s.players[2].cash=9000;});assert.deepEqual(s.players.map(p=>p.cash),[2400,2400,7800,2400]);assert.notEqual(s.players[2].pos,M.START);
  s=raw('alien',s=>{s.players[2].cash=9000;s.players[2].god=god('wealth',3,true);});assert.equal(s.players[2].cash,9000);
  assert.deepEqual(raw('sale').players.map(p=>p.cards.length),[2,2,2,2]);
  s=raw('rain');assert(s.players.every(p=>[100,300,600,1200].includes(p.cash-2000)));
});
test('大富翁：造型比較多的人被媽祖丟回來，對方穿自己有的造型',()=>{
  const s=base(['geng','niu','qi','jing']);s.players[1].god=god('mazu');s.players[0].cards=['dress'];const n=X.act(s,'card:dress:1:3');assert(n.players[0].dress.k<X.LOOKS.geng.length);assert.equal(n.players[1].dress,null);
});
test('大富翁：清單裡的每張圖都在，資料夾也沒有用不到的圖',()=>{
  const fs=require('fs'),path=require('path'),dir=path.join(__dirname,'../art/rich'),a=X.art(ALL),want=[...a.first,...a.rest];
  assert.deepEqual(want.filter(n=>!fs.existsSync(path.join(dir,n+'.webp'))),[]);
  assert.equal(new Set(want).size,want.length);
  // 這兩張只有畫面會用到，開場不用先載；其他換下來的舊圖要刪掉（刪圖要換 data-av）
  const extra=['fx-cuffs','god-poor-s','fly-wen-g','nurse',...ALL.flatMap(c=>['doll-'+c+'-g','ride-'+c+'-g','doll-'+c+'-b']),'fx-gate','fx-wisp','fx-haunt','fx-ghosticons','fx-rebirth',...ALL.flatMap(c=>['gag-role-'+c,'gag-wolf-'+c]),'id-back','room-night','fx-night','fx-dawn',...Object.keys(X.EVILS).map(k=>'gag-ult-'+k)];   // 住院、變成鬼才下載的圖也算
  assert.deepEqual(extra.filter(n=>!fs.existsSync(path.join(dir,n+'.webp'))),[]);
  assert.deepEqual(fs.readdirSync(dir).filter(f=>!want.includes(f.replace('.webp',''))&&!extra.includes(f.replace('.webp',''))&&!['cover.webp','cover-s.webp'].includes(f)),[]);
});
test('大富翁：連線只傳動作清單，照著重播一定得到同一局',()=>{
  const c=['geng','qi','xian','ami'], log=[]; let s=X.create(c,20261225);
  while(s.ask.k!=='over'){const id=X.cpu(s);log.push(id);s=X.act(s,id);}
  const again=JSON.parse(JSON.stringify(log)).reduce((v,id)=>X.act(v,id),X.create(c,20261225));
  assert.deepEqual(again,s);
});

// 大富翁4 的 28 張卡片、13 種道具，一樣都不能少（紅卡、黑卡是股票用的，這裡沒有股票所以不收）；值是我們的代號（機車、汽車在載具店賣）
const RM4={購地卡:'buyout',換地卡:'swap',換屋卡:'switch',均富卡:'share',均貧卡:'split',查稅卡:'tax',搶奪卡:'steal',陷害卡:'frame',冬眠卡:'sleep',夢遊卡:'dream',烏龜卡:'turtle',停留卡:'seal',轉向卡:'flip',怪獸卡:'monster',天使卡:'grow',惡魔卡:'raze',拆除卡:'wreck',改建卡:'mart',漲價卡:'hike',查封卡:'seize',同盟卡:'pact',請神符:'god',送神符:'send',復仇卡:'avenge',嫁禍卡:'treat',免費卡:'free',免罪卡:'pardon',拍賣卡:'auction',
  機車:'scooter',跑車:'car',遙控骰子:'dice',路障:'cone',地雷:'mine',定時炸彈:'bomb',機器娃娃:'robo',機器工人:'worker',飛彈:'missile',核子飛彈:'nuke',傳送機:'warp',時光機:'rewind',工程車:'dozer'};
test('大富翁：大富翁4 的卡片（不含股票的兩張）和十三種道具都有，而且都買得到',()=>{
  assert.equal(Object.keys(RM4).length,41);
  const sold=new Set([...X.stock('cards'),...X.stock('tools'),...X.stock('shop'),...Object.keys(X.RIDES)]);
  for(const [n,k] of Object.entries(RM4)){assert.equal((X.CARDS[k]||X.RIDES[k])?.n,n);assert(sold.has(k),n+' 沒地方買');}
  for(const [c,x] of Object.entries(X.CARDS))assert.equal(sold.has(c)&&!X.RIDES[c],!x.wild,c);
  const all=['cards','tools','shop'].flatMap(X.stock);assert.equal(new Set(all).size,all.length,'兩家店和黑市賣的都不一樣');
  for(let seed=1;seed<400;seed++)for(const p of X.create(['niu','geng','wen','xian'],seed).players)assert.ok(p.ride==null&&p.cards.every(c=>c==='scooter'||!X.RIDES[c]),'開局用走的，手上頂多有機車');
  for(let g=1;g<=30;g++){let s=X.create(['niu','geng','wen','xian'],g*7919);while(s.ask.k!=='over'){s=X.act(s,X.cpu(s));for(const e of s.events)if(e.k==='ride'&&e.to&&e.to!=='scooter')assert(s.events.some(x=>x.k==='deal'&&x.i===e.i&&x.who===e.to&&X.RIDES[e.to].at.includes(x.id)),'機車以外的坐騎載具只有店裡買得到');}}
});
const own=(...a)=>s=>a.forEach(([t,owner,lv=1])=>{s.lots[t]={owner,lv,wrap:null};});
const play=(id,set)=>{const s=base();s.players[0].cards=[id.split(':')[1]];s.players[1].pos=20;set?.(s);return X.act(s,id);};
const owners=s=>s.lots.flatMap((l,t)=>l.owner==null?[]:[[t,l.owner,l.lv]]);
test('大富翁：有坐騎可以選擲幾顆，走路只有一顆',()=>{
  const as=(ride,set)=>{const s=base();s.players[0].ride=ride;s.players[0].pos=10;set?.(s);return s;}, rolls=s=>X.options(s).filter(o=>o.startsWith('roll')), n=(s,id)=>X.act(s,id).events.find(e=>e.k==='dice').d.length;
  assert.deepEqual([null,'scooter','ufo'].map(r=>rolls(as(r))),[['roll'],['roll','roll:1'],['roll','roll:1','roll:2']]);
  assert.deepEqual([n(as('ufo'),'roll'),n(as('ufo'),'roll:1'),n(as('ufo'),'roll:2')],[3,1,2]);assert.throws(()=>X.act(as(null),'roll:1'));assert.throws(()=>X.act(as('scooter'),'roll:3'));
  assert.deepEqual(rolls(as('ufo',s=>{s.players[0].slow=1;})),['roll'],'騎烏龜沒得選');
  let s=as('ufo',s=>{s.players[0].allies=['ami'];s.roam=s.roam.filter(r=>r.c!=='ami');});s=X.act(X.act(s,'roll:2'),'again');assert.equal(s.events.find(e=>e.k==='dice').d.length,2,'重擲還是一樣幾顆');
});
test('大富翁：身上一次只跟一位神明，踩到新的就換掉；媽祖在的時候歪神進不來',()=>{
  const on=(old,k)=>{const s=base();s.players[0].pos=9;s.players[0].god={k:old,left:3};s.gods=[{k,t:11}];return step(s,11).players[0].god.k;};
  assert.deepEqual([on('tiger','angel'),on('tiger','devil'),on('devil','monk'),on('mazu','devil'),on('mazu','earth')],['angel','devil','monk','mazu','earth']);
});
test('大富翁：停在黑市商人那格才買得到，買完腳下那格照樣算',()=>{
  const go2=()=>{const s=base();s.players[0].pos=9;s.players[0].cards=[];s.folk=[{k:'dealer',t:11}];return ask(s,11);};
  let s=go2();assert.deepEqual([s.ask.k,s.ask.id,s.folk.length],['spot','shop',0]);assert(s.ask.goods.every(c=>X.stock('shop').includes(c)));
  s.players[0].cash=9000;const c=s.ask.goods[0];const first=X.act(s,'buy:'+c);assert.equal(first.ask.bought,1);assert(!X.options(first).includes('buy:'+c));
  const n=X.act(first,'leave');assert.deepEqual([n.players[0].cards,n.players[0].cash,n.ask.k,n.ask.t],[[c],9000-X.price(c),'lot',11],'商人站的那塊空地還是可以買');
  s=X.act(go2(),'leave');assert.deepEqual([s.ask.k,s.ask.t],['lot',11]);
  s=go2();s.players[0].cards=['pit'];const f=X.act(s,'buy:fence');assert.deepEqual(f.players[0].cards,[]);assert(f.events.some(e=>e.k==='gain'&&e.why==='fence'));
});
test('大富翁：動房子的卡',()=>{
  const [a,b,c]=M.tiles.flatMap((x,t)=>x.zone==='yuanlin'?[t]:[]), other=at('hemei');
  let s=play('card:switch:1',own([a,0,1],[other,1,3]));assert.deepEqual(owners(s),[[a,0,3],[other,1,1]],'地沒換人，樓對調');
  s=play('card:auction',s=>{own([3,1,2])(s);s.players[0].pos=3;});assert.deepEqual([owners(s),s.players[0].cash],[[],2000+X.worth(3,2)]);
  s=play('card:mart:'+a,own([a,0,2],[b,2,1]));assert.equal(s.lots[a].mart,true);const one=X.rent(s,a);s.lots[other]={owner:0,lv:1,wrap:null,mart:true};assert.equal(X.rent(s,a),one+300,'連鎖店越多越貴');
  s=play('card:worker:'+a,own([a,0,2]));assert.equal(s.lots[a].lv,3);assert.equal(s.players[0].cash,2000);
  s=play('card:grow:'+a,own([a,0,1],[b,1,3],[c,2,2],[other,0,1]));assert.deepEqual(owners(s),[[a,0,2],[b,1,3],[c,2,3],[other,0,1]]);
  s=play('card:raze:'+b,s=>{own([a,0,1],[b,1,3],[c,2,2],[other,1,1])(s);s.players[2].allies=['xin'];s.roam=s.roam.filter(r=>r.c!=='xin');});assert.deepEqual(owners(s),[[c,2,2],[other,1,1]],'小昕罩著的還在');assert(s.events.some(e=>e.k==='perk'&&e.c==='xin'),'小昕要跳出來講');
  s=play('card:seize:'+b,own([a,0,1],[b,1,3],[c,2,2],[other,1,1]));assert.deepEqual([X.toll(s,s.players[0],b),X.toll(s,s.players[0],c),X.toll(s,s.players[1],a)?.to,X.toll(s,s.players[0],other)?.to],[null,null,0,1]);
  assert(X.toll({...s,round:3},s.players[0],b),'兩輪後解封');
  s=play('card:dozer',s=>{own([9,1,2],[10,0,2],[11,1,2])(s);s.players[0].pos=8;});assert.equal(X.options(s).filter(o=>o.startsWith('roll')).length,2,'工程車有兩顆骰子');
  s.players[0].cards=['dice'];s.played=false;s=X.act(s,'card:dice:12');assert.deepEqual(owners(s),[[9,1,1],[10,0,2],[11,1,1]],'輾過別人的房子各拆一層，自己的沒事');
});
test('大富翁：爆炸類，地雷、飛彈、核彈',()=>{
  const H=at('hospital');
  let s=base();s.players[0].cards=['mine'];s=X.act(s,'card:mine:4');s.players[0].pos=9;s=step(s,12);s=ask(s,6);assert.deepEqual([s.players[1].pos,s.players[1].stay?.k,s.drops[4]],[H,'hospital',null]);
  s=base();s.players[0].god={k:'mazu',left:3};s.players[0].ride=null;s.players[0].pos=9;s.drops[11]={k:'mine',by:1};s=step(s,14);assert.deepEqual([s.players[0].pos,s.players[1].stay?.k],[14,'hospital'],'媽祖把地雷丟回去');
  const t=at('hemei'),near=[t-1,t,t+1];
  s=play('card:missile:1',s=>{own([t,1,2])(s);s.players[1].pos=t;s.players[2].pos=t+1;s.players[3].pos=t+2;});assert.deepEqual([s.lots[t].lv,...s.players.map(p=>p.stay?.k)],[1,undefined,'hospital','hospital',undefined]);assert.deepEqual([...s.events.find(e=>e.k==='blast').ts].sort((a,b)=>a-b),near);
  s=play('card:nuke:1',s=>{own([t,1,3],[at('xianxi'),2,1],[at('lukang'),2,1])(s);s.players[1].pos=t;s.players[0].pos=t-3;s.players[2].god={k:'mazu',left:3};s.players[2].pos=t+1;});
  assert.deepEqual([owners(s),s.events.filter(e=>e.k==='detain').map(e=>e.i),s.players[2].stay],[[[at('lukang'),2,1]],[0,1],null],'四格內夷平，站太近自己也進醫院');
});
test('大富翁：動人的卡，傳送、轉向、夢遊、結盟、復仇、免罪',()=>{
  const t=at('hemei');
  let s=play('card:warp:1:'+t);assert.equal(s.players[1].pos,t);assert.equal(s.turn,0);
  s=play('card:warp:0:'+t);assert.deepEqual([s.ask.k,s.ask.t],['lot',t]);s=X.act(s,'build');assert.deepEqual([s.turn,s.ask.k],[0,'turn'],'送自己：辦完事還能擲骰');
  s=play('card:flip:0',s=>{s.players[0].pos=20;s.gifts=[30,40];});s=X.act(s,'roll');assert.equal(s.events.find(e=>e.k==='step').t,19);assert.equal(s.players[0].flip,false);
  s=play('card:flip:0',s=>{s.players[0].pos=20;s.players[0].god={k:'imp',left:3};});assert.equal(X.act(s,'roll').events.find(e=>e.k==='step').t,19,'被魔神仔牽著也照樣倒著走');
  // 夢遊：自己走、不買東西、收不到過路費
  s=play('card:dream:1',s=>{own([3,1,2])(s);});assert.equal(s.players[1].dream,2);assert.equal(X.toll(s,s.players[0],3),null);s.players[0].pos=9;s=step(s,11);
  assert.equal(s.turn,2,'不用他按');assert(s.events.some(e=>e.k==='dice'&&e.i===1));assert(!s.events.some(e=>e.k==='buy'&&e.i===1));assert.equal(s.players[1].dream,1);
  s=play('card:pact:1',own([3,1,2]));assert(X.pals(s,0,1)&&X.pals(s,1,0));assert.equal(X.toll(s,s.players[0],3),null);assert(X.toll(s,s.players[2],3));
  s.players[0].cards=['wreck'];s.played=false;s=X.act(s,'card:wreck:1');assert(s.events.some(e=>e.k==='betray'));assert(X.toll(s,s.players[0],3),'翻臉就要付錢');
  s=play('card:wreck:1',s=>{own([3,1,2],[19,0,2])(s);s.players[1].cards=['avenge'];});assert.deepEqual([owners(s),s.players[1].cards],[[[3,1,1],[19,0,1]],[]],'兩個人都被拆');
  s=play('card:frame:1',s=>{s.players[1].cards=['avenge'];});assert.deepEqual([s.players[0].stay?.k,s.players[1].stay?.k,s.turn],['jail','jail',1]);
  s=play('card:frame:1',s=>{s.players[1].cards=['pardon'];});assert.deepEqual([s.players[1].stay,s.players[1].cards],[null,[]]);
});
test('大富翁：動錢的卡，均貧、免費卡；沒有股票卡',()=>{
  let s=play('card:split:1',s=>{s.players[1].cash=4000;});assert.deepEqual(s.players.map(p=>p.cash),[3000,3000,2000,2000]);
  assert(!X.CARDS.red&&!X.CARDS.black&&!Object.values(X.CARDS).some(c=>/股票/.test(c.d)));
  s=base();own([3,1,2])(s);s=ask(s,3);s.players[0].cards=['free'];assert(X.options(s).includes('free'));s=X.act(s,'free');assert.deepEqual([s.players[0].cash,s.players[0].cards,s.turn],[2000,[],1]);
});
test('大富翁：時光機，全場回到上一輪開始，手上的卡不變',()=>{
  let s=X.create(['jing','niu','qi','geng'],76);const was=structuredClone(s);assert(!X.options({...s,players:s.players.map((p,i)=>i?p:{...p,cards:['rewind']})}).includes('card:rewind'),'第一輪沒有上一輪可以回');
  while(!(s.round===2&&s.turn===0&&s.ask.k==='turn'))s=X.act(s,X.cpu(s));
  s.players[0].cards=['rewind','pit'];s.played=false;s=X.act(s,'card:rewind');
  assert.deepEqual(s.players.map(p=>[p.cash,p.pos,p.allies]),was.players.map(p=>[p.cash,p.pos,p.allies]));assert(s.lots.every(l=>l.owner==null));assert.deepEqual([s.players[0].cards,s.round],[['pit'],2]);
  s.players[0].cards=['rewind'];s.played=false;const v=X.act(s,'card:rewind');assert.notEqual(v.players,v.past.players,'還原的是複本');
});

// iPhone 的 LINE 內建瀏覽器跟著系統走，iOS 15 沒有這些寫法；抽到那張牌才會炸，平常測不出來。
test('大富翁：不用舊 iPhone 沒有的寫法',()=>{
  const fs=require('node:fs'), path=require('node:path');
  for(const f of fs.readdirSync(path.join(__dirname,'../js/richman')).filter(f=>f.endsWith('.js')))assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../js/richman',f),'utf8'),/\.(toSorted|toReversed|toSpliced|findLast|findLastIndex|groupBy)\(/,f);
});
test('大富翁地圖：路面一格接一格，圖都在，接口對得起來',()=>{
  const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
  const D={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]}, open={i:'NS',l:'NE',t:'NSE'}, key=String, has=new Map(M.roads.map(r=>[key(r.at),r]));
  assert.equal(has.size,M.roads.length,'同一格鋪了兩次');
  const sides=r=>[...open[r.art.at(-1)]].map(d=>'NESW'['NESW'.indexOf(d)+r.turn&3]);
  for(const [t,p] of M.at.entries()){
    const r=has.get(key(p));assert(r,M.tiles[t].name+' 沒有路');assert(fs.existsSync(path.join(root,'art/rich',r.art+'.webp')),r.art);
    for(const d of sides(r)){const q=has.get(key(p.map((n,i)=>n+D[d][i])));assert(q&&sides(q).includes('SWNE'['NESW'.indexOf(d)]),M.tiles[t].name+' 往 '+d+' 的路斷了');}
    for(const w of [0,1]){const n=M.at[M.next(t,w)];assert(sides(r).some(d=>key(p.map((x,i)=>x+D[d][i]))===key(n)),M.tiles[t].name+' 走不到下一格');}}
  assert(new Set(M.at.map(p=>has.get(key(p)).art.split('-')[1])).size>=6,'路面種類太少');
});
test('大富翁地圖：田和樹不會壓到路、房子，也不會擋住路上的人',()=>{
  const see=([c,r])=>[c-r,(c+r)*.625], gap=(p,q)=>Math.max(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1])), lots=M.tiles.map((x,t)=>x.art?[x,M.plot[t]]:null).filter(Boolean);
  for(const [n,p,size] of M.land){
    if(['bridge','arches'].includes(n))continue;   // 橋本來就架在路上
    const half=Math.abs(size)/192/(size>0?4:8);   // 田是整塊菱形；立著的只算底部
    for(const [t,q] of M.at.entries())assert.ok(gap(p,q)>half+.25,n+p+'壓到'+M.tiles[t].name);
    for(const r of M.roads)assert.ok(gap(p,r.at)>half+.25,n+p+'壓到馬路');
    for(const [x,q] of lots)assert.ok(gap(p,q)>half+.2,n+p+'壓到'+x.name);
    if(size<0)for(const [t,q] of M.at.entries()){const [a,b]=see(p),[c,d]=see(q);assert.ok(!(d<b&&d>b-Math.abs(size)/192*.9&&Math.abs(a-c)<Math.abs(size)/192*.5),n+p+'擋到後面的'+M.tiles[t].name);}
  }
});
test('樣式檔的大括號有開有關：少一個，後面整段就只剩開了減少動態的人看得到',()=>{
  const fs=require('node:fs'),path=require('node:path');
  for(const f of ['css/party.css','style.css']){let d=0;for(const c of fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\/\*[^]*?\*\//g,'')){if(c==='{')d++;if(c==='}')d--;assert(d>=0,f+' 多一個右括號');}assert.equal(d,0,f+' 少一個右括號');}
});
test('大富翁：data-id 只給地圖上的人物，店家按鈕才按得到',()=>{
  const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/richman/party-ui.js'),'utf8');
  assert.equal((ui.match(/dataset\.id = /g)||[]).length,1);
});
test('大富翁：每個音效和語音都有檔案，也沒有用不到的',()=>{
  const fs=require('node:fs'), R=__dirname+'/../', ui=fs.readFileSync(R+'js/richman/party-ui.js','utf8').replace(/\r/g,''), rules=fs.readFileSync(R+'js/richman/party.js','utf8'), i=ui.indexOf('const clips = ');
  const all=new Function('X',ui.slice(i,ui.indexOf(';\n',i))+';return clips;')(X)(ALL), files=fs.readdirSync(R+'bgm/rich').map(f=>f.replace('.mp3','')).sort();
  assert.deepEqual(files.filter(n=>!['look-niu-2','god-poor-star'].includes(n)),[...all].sort(),'look-niu-2 是香蕉裝、god-poor-star 是窮光蛋星的舊語音，下次換素材版號時刪');
  for(const src of [ui,rules])for(const [,n] of src.matchAll(/(?:sfx|speak)\('([\w-]+)'[,)]|(?:clip|sound): '([\w-]+)'(?! \+)/g))if(n)assert.ok(all.includes(n),n+' 沒有列進音檔清單');
  assert.ok(fs.existsSync(R+'bgm/rich1.mp3')&&fs.existsSync(R+'bgm/rich2.mp3'));
});
test('大富翁：大福神在身上，機會命運的壞事都不算',()=>{
  const run=(type,name,big)=>{const s=base();s.events=[];s.players[0].god={k:'luck',big,left:3};s.players[0].cash=9000;s.players[0].ride='car';X.EVENTS[type].find(e=>e[0]===name)[2](s,s.players[0]);const p=s.players[0];return [p.god?.k,!!p.stay,!!p.dress,p.ride,p.cash<9000];};
  for(const [type,name] of [['fate','鬼門開'],['fate','衰神搬家'],['fate','尾牙變裝大賽'],['fate','警察臨檢'],['chance','誤闖竹林'],['chance','打麻將被抓'],['chance','吃壞肚子']]){
    assert.deepEqual(run(type,name,true),['luck',false,false,'car',false],name);assert.notDeepEqual(run(type,name,false),['luck',false,false,'car',false],name+'：小福神擋不住');}
  const s=base();s.events=[];s.players.forEach((p,i)=>{p.allies=[['ami'],['xin'],[],['wen']][i];});s.players[0].god={k:'luck',big:true,left:3};X.EVENTS.fate.find(e=>e[0]==='跳槽潮')[2](s);
  assert.deepEqual(s.players.map(p=>p.allies),[['ami'],['wen'],['xin'],[]],'大福神的搭檔不跳槽，也不收別人的，其他人照順序傳');
});
test('大富翁：被別人送過去不會碰上造型師，自己搭車過去才會',()=>{
  const fire=folk=>{const s=base();s.folk=folk;Object.assign(s.players[0],{pos:20,cards:['rocket']});Object.assign(s.players[1],{pos:10,god:{k:'mazu',left:3}});return X.act(s,'card:rocket:1');};
  const to=fire([]).players[0].pos;assert.notEqual(to,20,'媽祖把火箭丟回來');
  let s=fire([{k:'stylist',t:to}]);assert.deepEqual([s.players[0].pos,s.ask.k,s.folk.length],[to,'turn',1]);
  s=visit('hsr',s=>{s.folk=[{k:'stylist',t:20}];});s=X.act(s,'buy:ticket:20');assert.deepEqual([s.players[0].pos,s.ask.k,s.folk.length],[20,'stylist',0]);
  // 走一步踩到地雷進醫院、或夢遊走過去，路人都留在原地，不會追來問；踩到路障只是停下來，照問
  for(const k of ['stylist','seer','dealer'])for(const [what,set,want] of [['地雷',s=>{s.drops[3]={k:'mine',by:1};},false],['夢遊',s=>{s.players[0].dream=1;s.asleep=true;},false],['路障',s=>{s.drops[3]={k:'cone',by:1};},true],['沒事',()=>{},true]]){
    let s=base();s.folk=[{k,t:3}];Object.assign(s.players[0],{pos:2,slow:1});s.gods=[];set(s);s=X.act(s,'roll');
    const met=s.events.some(e=>e.k==='npc'&&e.how==='meet');assert.deepEqual([met,s.ask.i===0&&(s.ask.k===k||s.ask.id==='shop')],[want,want],k+what);}
});
test('大富翁：同一格站再多人，圖和名字都不會互相蓋住',()=>{
  const fs=require('fs'),path=require('path'),read=f=>fs.readFileSync(path.join(path.dirname(__dirname),f),'utf8'),ui=read('js/richman/party-ui.js'),css=read('css/party.css');
  const spots=eval(ui.match(/const SPOTS = (.+?);/)[1]),scale=k=>+css.match(new RegExp('pt-token.'+k+'.scale:(.+?)}'))[1];
  assert.equal(spots.length,9);
  // 最寬的圖 152（籠子、病床），名字再往下 12；人看得見的部分約占圖寬七成
  spots.forEach((list,n)=>{assert.equal(list.length,n);list.forEach(([x,y],i)=>list.slice(i+1).forEach(([a,b])=>{const k=scale(n>4?'crowd':n>2?'tight':'pack');assert(Math.abs(a-x)>=152*k*.7||Math.abs(b-y)>=164*k,n+' 個人：'+[x,y,a,b]);}));});
});
test('大富翁：搭檔裝在球裡，顏色每局重抽，看顏色猜不到是誰',()=>{
  const seen={};
  for(let seed=1;seed<400;seed++){
    const s=X.create(['niu','geng','wen','xian'],Math.imul(seed,2654435761)>>>0);
    assert.deepEqual([...new Set(s.roam.map(r=>s.pod[r.c]))].sort(),[0,1,2,3],'四種顏色都有');assert.deepEqual([s.roam.length,s.bag.length],[4,5]);
    for(const r of s.roam)(seen[r.c]||=new Set()).add(s.pod[r.c]);
  }
  assert.equal(Object.keys(seen).length,9,'一開局九位都可能在球裡');for(const c in seen)assert.equal(seen[c].size,4,c+' 每種顏色都可能');
});
test('大富翁：路上的球在打開之前，畫面不能講出裡面是誰',()=>{
  const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/richman/party-ui.js'),'utf8');
  const uses=[...ui.matchAll(/view\.roam\.(?:map|filter\(r => r\.t === t\)\.forEach)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g)].map(m=>m[0]);
  assert.equal(uses.length,2,'地圖上的球、格子說明');for(const x of uses)assert.ok(!/who\(|doll\(|bust\(|ROLES/.test(x),x);
});
test('大富翁：搭檔牛牛路過就把壞路人打飛，警察不打；自己停在那格也不會被整',()=>{
  const go=(k,t)=>{const s=base();s.players[0].pos=9;s.players[0].allies=['niu'];s.roam=s.roam.filter(r=>r.c!=='niu');s.lots[11]=s.lots[12]={owner:null,lv:0,wrap:null};s.folk=[{k,t:11}];return ask(s,t);};
  for(const k of ['dog','punk','beggar','thief'])for(const t of [11,12]){const s=go(k,t);assert.deepEqual(s.events.filter(e=>e.k==='npc').map(e=>[e.what,e.how]),[[k,'punch']],k);assert(!s.folk.some(f=>f.k===k));assert.deepEqual([s.players[0].cash,s.players[0].stay??null],[2000,null]);}
  const s=go('cop',12);assert(s.folk.some(f=>f.k==='cop'));assert(!s.events.some(e=>e.k==='npc'));
});
test('大富翁：大招和搭檔的金額，五個人以上每人收少一點',()=>{
  const ult=(c,n)=>{const cs=[c,...ALL.filter(x=>x!==c)].slice(0,n),s=X.act(X.open(cs,5),'mode:quick');s.gods=[];s.folk=[];s.roam=[];s.players.forEach((p,k)=>{p.pos=20+k;p.god=null;p.allies=[];p.cash=3000;});s.players[0].pos=9;s.players[0].rage=X.RAGE;return X.act(s,'ult');};
  for(const [c,why,few,many] of [['jing','fee',200,50],['qi','tip',150,100]])for(const n of [4,5,8]){const pay=ult(c,n).events.filter(e=>e.k==='pay'&&e.why===why);assert.equal(pay.length,n-1);assert(pay.every(e=>e.amt===(n>4?many:few)),c+n);}
  const luck=new Set();for(let r=1;r<40;r++){const s=X.act(X.open(['geng','niu','xin','qi'],r*7919),'mode:quick');s.players[0].rage=X.RAGE;luck.add(X.act(s,'ult').events.find(e=>e.k==='tell'&&e.i===0).omen);}
  assert.deepEqual([...luck].sort(),[0,1],'沛董只會抽到大吉、小吉');
  const s=base();s.lots[3]={owner:1,lv:2,wrap:null};const fee=X.rent(s,3);s.players[1].allies=['jing'];assert.equal(X.rent(s,3),fee*1.5,'屋主帶著靖雯，多收一半');
  // 靖雯大招：到她下回合為止，別人踩別人家也是付給她；金額照原屋主算；她在坐牢就照舊給屋主
  const j=base(['jing','niu','geng','qi']);j.players[0].rage=X.RAGE;let v=X.act(j,'ult');assert.equal(v.stamp,0);v.lots[11]={owner:2,lv:2,wrap:null};v.turn=1;v.ask={i:1,k:'roll'};v.players[1].pos=9;v.players[1].ride=null;const due=ask(v,11);assert.deepEqual([due.ask.k,due.ask.to,due.ask.fee],['toll',0,X.rent({...v,stamp:null},11)]);
  const own=structuredClone(v);own.lots[11].owner=1;own.lots[11].lv=3;assert.notEqual(ask(own,11).ask.k,'toll','踩自己家不用付');v.players[0].stay={k:'jail',left:2};assert.equal(ask(v,11).ask.to,2);
});
test('大富翁：會動手的路人、事件，畫面都有自己的一段戲，用到的圖都在',()=>{
  const fs=require('node:fs'),root=require('node:path').dirname(__dirname)+'/',ui=fs.readFileSync(root+'js/richman/party-ui.js','utf8').replace(/\r/g,''),rules=fs.readFileSync(root+'js/richman/party.js','utf8');
  const block=name=>ui.split('const '+name+' = {')[1].split('\n  };')[0], foes=block('FOES');
  for(const m of rules.matchAll(/say\('(\w+)'\)|how: '(punch)'/g)){const h=m[1]||m[2];if(h!=='meet')assert(new RegExp('^    (async )?'+h+'[:(]','m').test(foes),h+' 沒有畫面');}
  const all=['chance','fate'].flatMap(k=>X.EVENTS[k].map(x=>x[0]));for(const m of block('ACTS').matchAll(/(?:^    |, )([\u4e00-\u9fff]{3,}): /gm))assert(all.includes(m[1]),m[1]+' 沒有這個事件');
  const {rest}=X.art(ALL);for(const n of ['niu','dogpull','punk','thief','beggar','dog','cop',...ALL.flatMap(c=>['hit-'+c,'bite-'+c])]){assert(rest.some(x=>x.includes('gag-'+n)),n);assert(fs.existsSync(root+'art/rich/gag-'+n+'.webp'),'缺圖 gag-'+n);}
});
test('大富翁：搭檔每次幫上忙，畫面都演得出來',()=>{
  const did=(c,run)=>assert(run().events.some(e=>e.k==='perk'&&e.c===c),c+' 沒有演');
  const w=(c,set)=>{const s=base();s.players[0].pos=9;s.players[0].allies=[c];s.roam=s.roam.filter(r=>r.c!==c);set?.(s);return s;};
  did('wen',()=>X.act(X.act(w('wen'),'roll'),'step:1'));did('xian',()=>ask(w('xian'),11));
  did('ami',()=>{let s=X.act(w('ami'),'roll');assert.equal(s.ask.k,'dice');return X.act(s,'again');});
  // 小昕：飛彈、惡魔、工程車拆不掉，每次都要跳出來講（流氓、惡魔卡在各自的測試裡）
  const guard=(set,id)=>{const s=base();s.players[1].allies=['xin'];s.roam=s.roam.filter(r=>r.c!=='xin');s.players[1].pos=20;s.lots[11]={owner:1,lv:2,wrap:null};s.players[0].pos=9;s.players[0].ride=null;set(s);const n=id(s);assert.equal(n.lots[11].lv,2);return n;};
  for(const [set,id] of [[s=>{s.players[0].cards=['missile'];s.players[1].pos=11;},s=>X.act(s,'card:missile:1')],[s=>{s.players[0].god={k:'devil',left:3};},s=>ask(s,12)],[s=>{s.crush=true;},s=>ask(s,12)]])did('xin',()=>guard(set,id));
  const ch=M.tiles.findIndex(x=>x.kind==='chance');did('geng',()=>ask(w('geng',s=>{s.players[0].pos=M.prev(ch);}),ch));
});
test('簽名、畫臉的草稿一律用「第幾個決定」比對：有人中途加入過，按鈕才不會失效',()=>{
  const path=require('path'),ui=require('fs').readFileSync(path.join(path.dirname(__dirname),'js/richman/party-ui.js'),'utf8');assert.doesNotMatch(ui,/\bb\.n\s*[!=]==\s*at\b|\bat\s*[!=]==\s*b\.n\b|\bmore\s*[!=]==\s*(?:at|log\.length)\b/);assert.equal(ui.match(/\bb\.n\b/g).length,3);
});
test('大富翁：多人房最多八個人，每個人的顏色都不同；遊戲中隨時按得到離開',()=>{
  const fs=require('fs'),path=require('path'),read=f=>fs.readFileSync(path.join(path.dirname(__dirname),f),'utf8'),ui=read('js/richman/party-ui.js'),main=read('js/main.js');
  const colors=eval(ui.match(/const colors = (\[.+?\]);/)[1]);assert.deepEqual([colors.length,new Set(colors).size],[8,8]);
  assert(!/colors\[[^\]]*%/.test(ui),'八個人的顏色不能輪著用');
  assert.match(main,/seatMax = \(\) => selectedGame === 'rich' \? 8 : 4;/);assert.match(main,/on\('#btnHost4', \(\) => hostRoom\(seatMax\(\)\)\)/);
  const Q={PCOLORS:['a','b','c','d','e']},seat=eval(main.match(/const seatColor = (.+?);\r?\n/)[1]);assert.equal(new Set([0,1,2,3,4,5,6,7].map(seat)).size,8,'房間裡的顏色');
  // 收到別人傳來的對局：四到八個人才收
  const richOk=eval('(Q)=>{const cast='+main.match(/const cast = (.+?);   \/\//)[1]+';return '+main.match(/const richOk = (.+?);\r?\n/)[1]+'}')({CHARS:X.COLLEAGUES.map(id=>({id}))});
  for(const n of [3,4,8,9])assert.equal(richOk({chars:[...X.COLLEAGUES,'niu'].slice(0,n),seed:1,log:[]}),n===4||n===8,n+' 個人');
  const key=k=>ui.indexOf("if (key === '"+k+"')"),busy=ui.indexOf('if (busy && !modal.open)');
  assert.match(ui,/button\('leave', ui\('exit'\), 'pt-exit'\)/);assert(key('leave')>0&&key('leave')<busy,'演出中也要按得到離開');
});
test('大富翁：搭檔球的介紹不透露還有誰沒被抽到',()=>{
  const ui=require('fs').readFileSync(require('path').join(require('path').dirname(__dirname),'js/richman/party-ui.js'),'utf8');
  assert(!/COLLEAGUES\.filter/.test(ui),'不能列出剩下的人');assert(!/view\.bag|s\.bag/.test(ui),'畫面用不到袋子裡還有誰');
});
// 一局打到底，回傳最後的狀態和結束的那一則事件
const ended=(mode,seed,n=4)=>{let s=X.create(ALL.slice(0,n),seed*7919,mode),e;while(s.ask.k!=='crown'){s=X.act(s,s.round>8&&X.can(s,'bell')?'bell':X.cpu(s));check(s);e=s.events.find(x=>x.k==='final');}return {s,e};};
test('大富翁：開局先挑玩法，挑完才開始；電腦代挑限輪快打',()=>{
  const s=X.open(['niu','geng','wen','xian'],3);
  assert.deepEqual(X.options(s),['quick','bust','yield','goal','time:20','time:30','time:45','knock',...['0011','0101','0110','1001','1010','1100'].map(x=>'team:'+x),'evil'].map(k=>'mode:'+k));assert.equal(X.cpu(s),'mode:quick');assert.throws(()=>X.act(s,'roll'));assert.throws(()=>X.act(s,'mode:nope'));
  for(const [mode,M_] of Object.entries(X.MODES)){
    const n=X.act(s,X.options(s).filter(id=>id.split(':')[1]===mode).at(-1));assert.equal(n.mode,mode);assert.equal(n.mins,mode==='time'?45:null);assert.equal(n.ask.k,'turn');assert(n.players.every(p=>p.cash===(M_.cash||2000)),mode+' 開局的錢');
    const v=structuredClone(s);for(const e of n.events)X.replay(v,e);assert.deepEqual([v.mode,v.mins,v.gate,v.last],[mode,n.mins,null,n.last]);assert.deepEqual(v.players.map(p=>p.cash),n.players.map(p=>p.cash),'畫面上的錢');
  }
  assert.equal(X.create(['niu','geng'],3).mode,'quick');
  assert(!/10 回合|十回合/.test(require('fs').readFileSync(require('path').join(__dirname,'../js/main.js'),'utf8')),'選角畫面不能寫死回合數');
});
test('大富翁：每種玩法照自己的條件結束，贏家都對',()=>{
  const why={};
  for(const [mode,R] of Object.entries(X.MODES))for(let seed=1;seed<=16;seed++){
    const {s,e}=ended(mode,seed,[4,6,8][seed%3]),r=X.board(s);(why[mode]||=new Set()).add(e.why);
    assert.deepEqual([e.i,e.to],[r[0].i,r.at(-1).i]);assert.equal(s.why,e.why,'結算畫面寫的原因');
    if(R.evil){assert.equal(e.why,'last');const bad=r.filter(x=>x.evil).length;assert(!r[0].evil||r.slice(0,bad).every(x=>x.evil),'冠軍是壞人，壞人全部算贏');}
    else assert.equal(e.why,{quick:'last',bust:'bust',yield:'yield',goal:'goal',time:'time',knock:'knock',team:'last'}[mode],mode+' 只能照自己寫的條件結束，不能偷偷設回合上限');
    if(e.why==='last')assert.equal(s.round,X.rounds(mode,s.players.length),mode+' 提早結束');
    if(e.why==='bust'){assert(R.bust);assert.equal(r.at(-1).i,s.bust,'破產的人墊底');assert.equal(X.mine(s,s.bust).length,0,'房子都賣光了');}
    if(e.why==='yield'){assert(s.round>=R.yield);assert(s.round<80,'電腦也要知道認輸，不能永遠打不完：'+s.round+' 輪');assert.equal(r.at(-1).i,s.bust,'投降的人墊底');}
    if(e.why==='goal')assert(r[0].total>=R.goal);else if(R.goal)assert(r[0].total<R.goal,'到目標就要結束');
    if(e.why==='time')assert.equal(s.round,9,'鈴響那一輪打完就結束');
    if(e.why==='knock'){const o=r.map(x=>x.out).slice(1);assert(s.round<60,'要打得完：'+s.round+' 輪');assert(o.every(Boolean)&&o.every((n,k)=>!k||n<=o[k-1]),'越晚出局名次越前面');}
  }
  assert.deepEqual(Object.values(X.MODES).map(m=>m.last),[[15,12,10],undefined,undefined,undefined,undefined,undefined,[15,12,10],[15,12,10]]);
});
test('計時局：鈴響打完那一輪才結算，不換人、不動亂數；猜拳中不響，也不會響兩次',()=>{
  let s=X.act(X.open(ALL.slice(0,4),5),'mode:time:30');assert(!X.can(X.open(ALL.slice(0,4),5),'bell'));assert(!X.can(X.create(ALL.slice(0,4),5),'bell'),'別的玩法沒有鈴');
  while(s.round<3||s.turn!==1)s=X.act(s,X.cpu(s));
  const n=X.act(s,'bell'),v=structuredClone(s);for(const e of n.events)X.replay(v,e);
  assert.deepEqual([n.last,v.last,n.rng,n.turn],[s.round,s.round,s.rng,s.turn]);assert.deepEqual(n.ask,s.ask);assert(!X.can(n,'bell'));assert.deepEqual(X.guests(n),[],'最後一輪不收新的人');
  for(const k of ['bet','rps','crown','over'])assert(!X.can({...s,ask:{...s.ask,k}},'bell'),k);
  let m=n;while(m.ask.k!=='crown')m=X.act(m,X.cpu(m));assert.deepEqual([m.round,m.why],[s.round,'time']);
});
test('破產變鬼：沒有人會因為墊底被踢掉，只有付不出錢才變鬼；鬼門開了活人才要繳普渡金',()=>{
  for(let seed=1;seed<=12;seed++){let s=X.create(ALL.slice(0,[3,4,6,8][seed%4]),seed*131,'knock'),open=false;
    while(s.ask.k!=='crown'){const was=s;s=X.act(s,X.cpu(s));let broke=false;
      for(const e of s.events){if(e.k==='pay'){if(e.broke)broke=true;if(e.why==='gate'){assert(open,'還沒有人變鬼就收錢');assert(!was.players[e.i].out,'鬼不用繳');}}if(e.k==='out'){assert(broke,'沒有付不出錢就變鬼');open=true;}}}
    assert(open);assert.equal(X.live(s).length,1);}
  let s=X.create(ALL.slice(0,4),5,'knock');assert.deepEqual([3,4,5,6].map(n=>X.hike({...s,round:n})),[1,2,3,4]);assert.deepEqual([X.dues(s),X.dues({...s,gate:5,round:5}),X.dues({...s,gate:5,round:7})],[0,200,600]);
  assert(X.guests(s).length,'還沒有人破產就能中途加入');s.gate=3;s.players[1].out={round:3,total:0};assert.deepEqual(X.guests(s),[],'有人變鬼就不收新的人');
  for(let seed=7,seen=0;!seen;seed++){let r=X.create(ALL.slice(0,4),seed,'knock');while(r.ask.k!=='crown'){r=X.act(r,X.cpu(r));if(r.events.some(e=>e.k==='rebirth')){seen=1;assert.deepEqual(X.guests(r),[],'鬼投胎以後也不再收，新來的人繳不起普渡金');}}}
});
test('破產變鬼：破產的人東西全部放掉，誰都選不到他；鬼嚇同一格的人，媽祖身邊嚇不動',()=>{
  const s=base(ALL.slice(0,5));Object.assign(s,{mode:'knock',round:4,turn:1,eek:[]});s.players.forEach((p,k)=>{p.cash=k===1?100:3000;p.pos=20+k;p.cards=['dress'];});s.ask={i:1,k:'toll',t:20,to:0,fee:2000};
  Object.assign(s.players[1],{god:{k:'poor',left:2,n:0},heart:{i:2,anchor:1,until:9},pal:{i:3,until:9},allies:['wen'],bomb:2,ride:'scooter'});s.players[2].heart={i:1,anchor:1,until:9};s.players[3].pal={i:1,until:9};s.lots[3]={owner:2,lv:1,wrap:{by:1,left:2}};s.drops[8]={k:'mine',by:1};s.stamp=1;
  let n=s;{const v=structuredClone(n);n=X.act(n,'pay');for(const e of n.events)X.replay(v,e);assert.deepEqual(v.players.map(p=>[p.cash,p.pos,p.out,p.heart,p.pal,p.allies]),n.players.map(p=>[p.cash,p.pos,p.out,p.heart,p.pal,p.allies]));}
  const g=n.players[1];assert.deepEqual([g.out.round,g.cash,g.cards,g.god,g.heart,g.pal,g.allies,g.bomb,g.ride],[4,0,[],null,null,null,[],null,null]);assert.deepEqual([n.players[2].heart,n.players[3].pal,n.lots[3].wrap,n.drops[8],n.gate],[null,null,null,null,4]);assert(n.stamp!==1&&n.hunt?.to!==1);assert.equal(n.past,null,'不能倒流把人救活');
  assert(!X.live(n).includes(g));assert.equal(X.board(n).at(-1).i,1);
  n=structuredClone(n);n.turn=1;n.players[2].god={k:'mazu',left:2};n.players[0].god=null;n.eek=['purse:0'];const at=M.tiles.findIndex((x,t)=>x.kind==='lot'&&t>25);n.players.forEach(p=>{p.pos=p.i===4?5:at;});n.lots[at]={owner:4,lv:1,wrap:null};n.ask={i:1,k:'spook',t:at};const o=X.options(n);
  assert(o.includes('haunt')&&!o.includes('wisp')&&!o.some(id=>id.endsWith(':4')),'房子能鬧鬼，不在同一格的人嚇不到');assert(o.includes('spook:imp:0')&&!o.includes('spook:purse:0')&&!o.some(id=>/:[12]$/.test(id)),'同一招一輪只能對同一個人用一次；媽祖和自己不行');
  const cash=n.players[3].cash,pot=n.pot,m=X.act(n,'spook:purse:3');assert.deepEqual([m.players[3].cash,m.pot,m.players[1].pos],[cash-200,pot+200,n.players[3].pos]);assert.notEqual(m.ask.i,1);
  for(const c of ['dress','warp','turtle','frame']){const t=structuredClone(m);t.turn=0;t.played=false;t.players[0].cards=[c];t.ask={i:0,k:'turn'};assert(!X.options(t).some(id=>id.startsWith('card:'+c+':1')),c+' 不能選鬼');}
});
test('破產變鬼的鬼：從南天宮出來；鬧鬼免付、鬼火嚇退、怨氣、投胎、附身，重播一致',()=>{
  const H=X.HELL,L=M.tiles.flatMap((x,t)=>x.kind==='lot'?[t]:[]),act=(s,id)=>{const v=structuredClone(s),n=X.act(s,id);for(const e of n.events)X.replay(v,e);const see=x=>[x.players.map(p=>({...p,lag:0,spree:0})),x.lots,x.drops,x.reborn];assert.deepEqual(see(v),see(n),id+' 重播要一樣');return n;};
  const make=()=>{const s=base(ALL.slice(0,5));Object.assign(s,{mode:'knock',round:5,turn:0,gods:[],folk:[],roam:[],hunt:null,gifts:[H]});s.lots=s.lots.map(()=>({owner:null,lv:0,wrap:null}));s.drops.fill(null);s.players.forEach((p,k)=>{p.cash=3000;p.pos=L[k];p.cards=[];p.god=null;});return s;};
  const dead=(o={})=>{const s=make();Object.assign(s.players[0],{out:{round:4,total:0},cash:0,pos:H,lost:{2:500,1:100},...o});s.ask={i:0,k:'ghost'};return s;};
  // 破產
  let s=make();s.players[0].cash=50;s.players[0].ink='x';s.lots[L[9]]={owner:1,lv:3,wrap:null};s.ask={i:0,k:'toll',t:L[9],to:1,fee:2000};let n=act(s,'pay');
  assert.deepEqual([n.players[0].out.round,n.players[0].pos,n.players[0].ink,n.bust],[5,H,null,null]);assert.notEqual(n.ask.k,'crown','還有人活著就繼續');assert.equal(n.players[0].lost[1],50,'記得錢是誰拿走的');
  // 飄：點數以內哪格都能停，前後都算
  s=act(dead(),'float');const far=s.dice.reduce((a,b)=>a+b);assert.equal(s.ask.k,'drift');assert(s.ask.to.every(t=>t!==H&&M.far(H,t)<=far)&&s.ask.to.some(t=>M.far(t,H)<=far));
  // 鬧鬼：仇人的房子兩點怨氣，下一個踩到的人免付，只算一次
  s=dead();s.lots[L[8]]={owner:2,lv:2,wrap:null};s.ask={i:0,k:'drift',to:[L[8]]};n=act(s,'drift:'+L[8]);assert.deepEqual([n.lots[L[8]].haunt,n.players[0].grudge,X.nemesis(s,s.players[0])],[0,2,2]);assert.equal(X.toll(n,n.players[1],L[8]),null);
  // 鬼火：空格才放得了，一點怨氣；踩到退三格
  s=dead();s.ask={i:0,k:'drift',to:[L[8]]};n=act(s,'drift:'+L[8]);assert.deepEqual([n.drops[L[8]],n.players[0].grudge],[{k:'wisp',by:0},1]);
  let hit=0,free=0;for(let r=1;r<200;r++){s=make();s.rng=r;s.players[4].out={round:4,total:0};L.forEach((t,k)=>{if(r%2)s.lots[t]={owner:1,lv:2,wrap:null,haunt:4};else s.drops[t]={k:'wisp',by:4};});s.ask={i:0,k:'turn'};n=act(s,'roll');const e=n.events,f=e.find(x=>x.k==='fly'&&x.how==='wisp');if(f){hit++;let t=f.from;for(let k=0;k<X.BACKOFF;k++)t=M.prev(t);assert.equal(f.t,t);}if(e.some(x=>x.k==='boo'&&x.free)){free++;assert(!e.some(x=>x.k==='pay'&&x.why==='toll'));}}
  assert(hit>9&&free>9,'兩種都要真的發生過 '+hit+' '+free);
  // 投胎：整局一個名額，帶著本錢直接擲骰
  assert.deepEqual(X.options(dead({grudge:X.GRUDGE-1})),['float']);s=dead({grudge:X.GRUDGE});n=act(s,'rebirth');assert.deepEqual([n.players[0].out,n.players[0].cash,n.players[0].grudge,n.reborn,n.ask.k,n.ask.i],[null,X.REBORN,0,true,'turn',0]);assert(!X.options({...s,reborn:true}).includes('rebirth'));
  assert.deepEqual([n.past,n.now],[null,null],'不能倒流，不然又變回鬼');
  // 附身：這回合照樣能飄；他下次擲骰由鬼選，選完就解開
  n=act(s,'hex:1');assert.deepEqual([n.players[1].hex,n.players[0].grudge,n.ask],[0,0,{i:0,k:'ghost'}]);
  s=structuredClone(n);s.turn=1;s.ask={i:1,k:'turn'};n=act(s,'roll');assert.deepEqual([n.ask.k,n.ask.i,n.turn],['steer',0,1]);const o=n.ask.to.at(-1);n=act(n,'steer:'+o.t);assert.equal(n.players[1].hex,null);assert.equal(n.events.filter(e=>e.k==='step').length,o.n);
  // 烏龜狀態被附身，一樣由鬼選；只走得了一步
  s=make();s.players[4].out={round:4,total:0};Object.assign(s.players[0],{hex:4,slow:2});s.ask={i:0,k:'turn'};n=act(s,'roll');assert.deepEqual([n.ask.k,n.ask.i,n.players[0].slow],['steer',4,1]);
  // 把別人弄到破產：他當場變鬼，自己的回合照走，該付的過路費照付
  s=make();Object.assign(s.players[0],{pos:L[10],cards:['thread']});s.lots[L[10]]={owner:0,lv:3,wrap:null};s.players[1].cash=10;s.ask={i:0,k:'turn'};n=act(s,'card:thread:1');assert(n.players[1].out);assert.deepEqual([n.turn,n.ask.i,n.ask.k,n.bust,n.broke],[0,0,'turn',null,[]]);assert(X.options(n).includes('roll'));
  // 換輪的時候才出局，畫面記的輪數也要一樣
  s=make();s.round=6;const v6=structuredClone(s);v6.round=5;X.replay(v6,{k:'out',i:2,left:4,round:6});assert.equal(v6.players[2].out.round,6);
  let paid=0;for(let r=1;r<60;r++){s=make();s.rng=r*2654435761>>>0;Object.assign(s.players[0],{pos:M.START,allies:['niu']});s.players[1].pos=M.next(M.START,0);s.players[1].cash=10;for(const t of L)s.lots[t]={owner:2,lv:3,wrap:null};s.ask={i:0,k:'turn'};n=act(s,'roll');if(n.players[1].out&&n.ask.k==='toll'&&n.ask.i===0)paid++;}
  assert(paid>3,'路上弄倒別人，停下來還是要付過路費 '+paid);
});
test('大富翁：有人投降為止，第五輪起輪到自己才能舉白旗；付光錢還能撐，其他玩法不能投降',()=>{
  const s=base();s.round=X.MODES.yield.yield;for(const mode of Object.keys(X.MODES)){s.mode=mode;assert.equal(X.options(s).includes('yield'),mode==='yield',mode);}
  s.mode='yield';s.round--;assert(!X.options(s).includes('yield'));assert.throws(()=>X.act(s,'yield'));s.round++;
  s.players[0].cash=99999;const n=X.act(s,'yield'),e=n.events.find(e=>e.k==='final');assert.deepEqual([n.ask.k,n.ask.to,n.bust,e.why,X.rank(n).at(-1).i],['crown',0,0,'yield',0],'再有錢，投降就是最後一名');assert.notEqual(n.ask.i,0);
  assert.equal(X.act(n,X.cpu(n)).ask.k,'over');
  s.lots[11]={owner:1,lv:3,wrap:null};s.players[0].pos=9;s.players[0].cash=100;s.players[1].pos=30;const m=X.act(ask(s,11),'pay');assert.deepEqual([m.bust,m.players[0].cash,m.turn],[null,0,1]);
  assert.deepEqual([7,8,10,11,14,15,16].map(r=>{s.round=r;return X.hike(s);}),[1,1.2,1.2,1.4,1.6,2,2.5]);
});
test('大富翁：破產為止，第八輪起每三輪調漲，第十五輪起加速，人多漲更早也更貴，付不出來當場結束',()=>{
  const s=base();s.mode='bust';s.lots[11]={owner:1,lv:3,wrap:null};s.round=5;const was=X.rent(s,11);
  assert.deepEqual([6,7,8,10,11,14,15,16].map(n=>{s.round=n;return X.rent(s,11)/was;}),[1,1,1.2,1.2,1.4,1.6,2,2.5]);s.mode='quick';assert.equal(X.rent(s,11),was,'快打不隨輪數漲');
  const big=structuredClone(s);for(let i=4;i<7;i++)big.players.push({...structuredClone(big.players[3]),i});assert.equal(X.rent(big,11),Math.round(was*1.6/10)*10,'七個人，過路費多六成');
  big.mode='bust';assert.deepEqual([4,5,8,9,10].map(n=>{big.round=n;return X.hike(big);}),[1,1.2,1.4,2,2.5],'七個人，提早三輪開始漲、提早六輪加速');
  assert.deepEqual([2,4,5,6,7,8].map(n=>X.rounds('quick',n)),[15,15,12,12,10,10]);assert.equal(X.rounds('bust',8),null);
  s.mode='bust';s.players[0].pos=9;s.players[0].cash=100;s.players[1].pos=30;let n=ask(s,11);assert.equal(n.ask.k,'toll');n=X.act(n,'pay');
  assert.deepEqual([n.ask.k,n.bust,n.ask.to],['crown',0,0]);assert.equal(n.events.at(-1).why,'bust');
  s.mode='quick';n=X.act(ask(s,11),'pay');assert.equal(n.bust,null);assert.equal(n.turn,1,'快打付光還能玩');
});
test('大富翁：同一格再擠，最長的名字也不會壓到隔壁',()=>{
  const css=require('fs').readFileSync(require('path').join(require('path').dirname(__dirname),'css/party.css'),'utf8');
  const wide=k=>+css.match(new RegExp('pt-token\\.'+k+'[^{}]*\\.pt-tag\\{max-width:(\\d+)px'))[1],scale=k=>+css.match(new RegExp('pt-token\\.'+k+'\\{scale:(.+?)\\}'))[1];
  assert(wide('crowd')*scale('crowd')<=80,'五人以上');
});
test('多人房：每個入口都先填名字，開打訊息都帶著全房的名字',()=>{
  const fs=require('fs'),path=require('path'),read=f=>fs.readFileSync(path.join(path.dirname(__dirname),f),'utf8'),main=read('js/main.js');
  const starts=main.match(/\{ t: 'start'.*/g);assert.equal(starts.length,3);for(const x of starts)assert.match(x,/seats/,x);
  for(const f of ['hostRoom','joinRoom','recruitRoom'])assert.match(main.slice(main.indexOf('function '+f+'(')).slice(0,900),/!named\) return askName\(/,f);
  assert.match(main,/Q\.nicks = m\.seats \|\| \{\}/);
  assert.match(main,/rich: Q\.rich\.game, seats: Q\.rich\.seats/,'房主的憑證要記名字');assert.match(main,/\.\.\.room\.resume\?\.seats, \.\.\.seatNames\(\)/,'房主重開，晚接回來的人名字還在');
  for(const f of ['js/main.js','js/world3d.js','js/pop-view.js'])assert(!/Q\.label\((\w+)\)\} \$\{Q\.nameOf/.test(read(f)),f+' 自己拼名字，沒有用 Q.tag');
  assert.match(read('index.html'),/id="nickInput" maxlength="8" required/);
});
test('大富翁：換輪的新聞發錢，有人因此到一萬就當場結束',()=>{
  let hit=0;
  for(let seed=1;seed<=60;seed++){
    let s=X.create(ALL.slice(0,4),seed,'goal');s.round=5;s.turn=s.ask.i=3;s.told=Object.keys(X.NEWS).filter(k=>k!=='rain');s.hunt={t:30,to:1,why:'rich',no:null,bait:null,f:null,n:1,left:3};s.players.forEach(p=>{p.cash=9950;});
    while(s.round===5&&s.ask.k!=='crown')s=X.act(s,X.options(s).find(o=>['skip','leave','pay','stop','keep','way:0'].includes(o))||X.cpu(s));
    const news=s.events.some(e=>e.k==='news'&&e.id==='rain');
    if(news){hit++;assert.equal(s.ask.k,'crown','紅包雨後有人過一萬，要馬上結束');assert.equal(s.events.at(-1).why,'goal');}
    if(s.ask.k!=='crown')assert(X.rank(s)[0].total<10000);
  }
  assert(hit>3,'要真的遇到紅包雨 '+hit);
});

test('大富翁語音：聲音壓縮再還原聽起來一樣，別人送來的怪東西一律不收',()=>{
  require('../js/richman/party-talk.js'); const T=window.Q.RichTalk;
  for(let x=-1;x<=1;x+=.01)assert(Math.abs(T.stretch(T.squash(x))-x)<.002+Math.abs(x)*.05,'聲音走樣 '+x);
  const wave=Float32Array.from({length:4800},(_,k)=>.5*Math.sin(k*2*Math.PI*300/48000)), small=T.shrink(wave,48000);
  assert.equal(small.length,1200);assert(small.every((b,k)=>Math.abs(T.stretch(b)-.5*Math.sin((k*4+1.5)*2*Math.PI*300/48000))<.03));
  assert.deepEqual(T.unpack(T.pack(small)),small);
  assert.deepEqual(T.clean({s:'  你\n好 ',i:3,t:'ra'}),{t:'tk',s:'你 好'});
  assert.equal(T.clean({s:'長'.repeat(500)}).s.length,80);
  for(const m of [{},{s:'   '},{s:{}},{hi:9},{m:'1'},{d:'x'.repeat(9000)},{d:[]},{k:'1',o:'v=0'},{k:1,o:{}},{k:1,c:'x'.repeat(2000)}])assert.equal(T.clean(m),null,JSON.stringify(m).slice(0,60));
});
﻿
// ===== 窮神 =====
const poorAt=s=>s.players.findIndex(p=>p.god?.k==='poor');
// 0 號帶著變成 f 的窮神從第 9 格走到第 11 格的空地、不買，回合結束窮神動手；換亂數直到出 want 這一招。回傳 [之後, 那件事, 動手前]
const haunt=(f,want,set)=>{for(let r=1;r<600;r++){const s=base();s.rng=r*7919;Object.assign(s.players[0],{pos:9,ride:null,god:poor(f),cards:['dice','pit','cone']});set?.(s);let n=X.act(s,'card:dice:11');if(n.ask.k==='lot')n=X.act(n,'skip');const w=n.events.find(e=>e.k==='woe');assert(w,'窮神沒動手');if(w.w===want)return [n,w,s];}assert.fail(want+' 一直沒出現');};
// 場上只剩 h 這個窮神，輪到最後一個人；他放棄之後大家都走完，窮神出來走。回傳走完之後的狀態
const prowl=(h,set,r=1)=>{const s=base();s.rng=r*7919;s.gifts=[null,null];s.roam=[];s.round=3;s.turn=s.ask.i=3;[20,30,45,50].forEach((t,i)=>{Object.assign(s.players[i],{pos:t,ride:null});});s.players[1].cash=9000;s.hunt=hunt(...h);s.ask={i:3,k:'lot',t:50,lv:0,fee:100,left:0};set?.(s);return X.act(s,'skip');}, seen=(n,how)=>n.events.find(e=>e.k==='hunt'&&e.how===how);
test('大富翁：窮神第三輪開始，從台中、南投、雲林的交界走進來，鬧滿次數才走',()=>{
  assert.deepEqual(M.GATES.map(g=>g.name),['台中','南投','雲林']);const gates=new Set();let all=0,left=0;
  for(let g=1;g<=60;g++){let s=X.create([0,1,2,3].map(i=>ALL[(g+i)%9]),g*7919),came=0;while(s.ask.k!=='over'){const r0=s.round;s=X.act(s,X.cpu(s));for(const e of s.events)if(e.k==='hunt'&&e.how==='in'){assert(e.at.t===M.GATES[e.gate].t&&e.at.left===X.WOES);assert(X.COMES===3&&!s.events.some(e=>e.k==='news'&&e.round===X.COMES));assert(r0<X.COMES&&s.round>=X.COMES,'第三輪開頭才來，那一輪不播新聞');came=s.round;gates.add(e.gate);all++;came=s.round+0;break;}else if(e.k==='bye'&&e.g==='poor')left++;if(s.events.some(e=>e.k==='hunt'&&e.how==='in'))came=null;if(came===null)break;}}
  assert.equal(all,60,'每一局都要來');assert.equal(gates.size,3,'三個路口都會出現');
  let s=base();s.players[0].god={...poor(),left:1};s.players[0].pos=9;s.players[0].ride=null;s=ask(s,11);s=s.ask.k==='lot'?X.act(s,'skip'):s;assert.equal(poorAt(s),-1,'鬧滿就走');assert(s.events.some(e=>e.k==='bye'));assert.equal(s.hunt,null);
});
test('大富翁：窮神平常追首富，附近有貪心鬼就改追；剛趕走他的、有媽祖的、住院坐牢的不追',()=>{
  const aim=(set,at=26)=>{const n=prowl([at],set),h=seen(n,'walk')?.at;return h&&[h.to,h.why];};
  assert.deepEqual(aim(s=>{s.players[1].god=god('mazu');s.players[2].cash=8000;}),[2,'rich'],'首富有媽祖就追第二名');
  assert.deepEqual(aim(),[1,'rich']);assert.deepEqual(aim(s=>{s.hunt.no=1;s.players[2].cash=8000;}),[2,'rich']);assert.deepEqual(aim(s=>{s.players[1].stay={k:'jail',left:2};s.players[2].cash=8000;}),[2,'rich']);
  assert.deepEqual(aim(s=>{s.players[0].vice='idle';}),[0,'idle']);assert.deepEqual(aim(s=>{s.players[0].vice='buy';}),[0,'buy']);
  assert.deepEqual(aim(s=>{s.players[0].vice='buy';},48),[1,'rich'],'太遠的貪心鬼他聞不到');
  assert.deepEqual(aim(s=>{s.players[0].vice='idle';s.hunt.bait=2;}),[2,'bait'],'便當最香');
  // 什麼叫貪心：連續兩回合買地，或兩回合加起來走不到四步
  const go=(p,moved)=>{const s=base();Object.assign(s.players[0],{pos:9,ride:null,lag:9,...p});return step(s,9+moved).players[0].vice;};
  assert.deepEqual([go({spree:1},2),go({spree:0},2),go({lag:1},2),go({lag:2},2)],['buy',null,'idle',null]);
  const s=base();Object.assign(s.players[0],{pos:9,ride:null,lag:1});s.lots[11]={owner:0,lv:3,wrap:null};assert.equal(ask(s,11).players[0].vice,'idle','沒買地也算龜縮');
});
test('大富翁：窮神擲一顆骰子走最短的路，停在誰那格就抓誰，路過沒事；路障、坑洞、地雷擋得住一次',()=>{
  let walked=0;for(let r=1;r<40;r++){const n=prowl([26],null,r),e=seen(n,'walk'),way=M.route(26,30),[sum]=e.d;assert.equal(e.d.length,1);assert.deepEqual(e.path,way.slice(0,sum));assert.equal(e.at.t,e.path.at(-1));walked++;
    if(sum>=way.length){assert.deepEqual([poorAt(n),n.hunt],[1,null]);assert.deepEqual(n.events.filter(e=>e.k==='god').map(e=>[e.i,e.from,e.t,e.left]),[[1,null,30,3]]);}else assert.deepEqual([poorAt(n),n.hunt.t],[-1,e.at.t]);}
  assert(walked);assert.equal(M.far(26,30),M.route(26,30).length);
  const on=M.route(26,30)[1];for(const k of ['cone','pit','mine']){const n=prowl([26],s=>{s.drops[on]={k,by:0};}),e=seen(n,'walk');assert.deepEqual([e.block,e.at.t,n.drops[on]],[on,on,null],k);}
  let past=0;for(let r=1;r<60;r++){const n=prowl([26],s=>{s.players[2].pos=on;},r),e=seen(n,'walk');if(e.path.length>2){past++;assert.notEqual(poorAt(n),2,'路過就抓人');}else if(e.path.at(-1)===on)assert.equal(poorAt(n),2,'停在同一格，不是目標也抓');}assert(past);
  assert.equal(poorAt(prowl([30])),1,'要追的人就在同一格');
  const n=prowl([26],s=>{s.players[1].god=god('jinx');},7);if(poorAt(n)===1)assert.equal(n.players[1].god.k,'poor');
});
test('大富翁：走去踩到路上的窮神也會被跟；魔神仔會帶你去；媽祖不怕他',()=>{
  const go=(set,to=11)=>{const s=base();s.players[0].pos=9;s.players[0].ride=null;s.hunt=hunt(11);[30,31,32].forEach((t,i)=>{s.players[i+1].pos=t;});set?.(s);return ask(s,to);};
  assert.deepEqual([poorAt(go()),go().hunt],[0,null]);assert.equal(poorAt(go(null,12)),-1,'路過沒事');const n=go(s=>{s.players[0].god=god('mazu');});assert.deepEqual([poorAt(n),n.hunt.t],[-1,11]);
  assert.equal(go(s=>{s.players[0].cards=['dice','robo'];s.hunt.t=20;}).hunt.t,20);let s=base();s.players[0].cards=['robo'];s.hunt=hunt(4);s=X.act(s,'card:robo');assert.equal(s.hunt,null,'機器娃娃掃得掉');
});
test('大富翁：誘餌便當只有窮神在路上才能用，掛給誰就追誰',()=>{
  let s=base();s.players[0].cards=['bait'];assert(!X.options(s).some(o=>o.startsWith('card:bait')));s.hunt=hunt(26,{to:0,why:'rich'});assert.deepEqual(X.options(s).filter(o=>o.startsWith('card:bait')),['card:bait:1','card:bait:2','card:bait:3']);
  const n=X.act(s,'card:bait:2');assert.deepEqual([n.hunt.to,n.hunt.why,n.hunt.bait,seen(n,'lock').by],[2,'bait',2,0]);assert(!X.options({...n,players:n.players.map(p=>({...p,cards:p.i?p.cards:['bait']}))}).includes('card:bait:2'),'已經掛著了');
  s.players[2].god=god('mazu');const m=X.act(s,'card:bait:2');assert.notEqual(m.hunt.to,2,'有媽祖的人掛了也不追');
});
test('大富翁：窮神要停在同一格才換人跟，兩個方向都算，路過沒事；媽祖不收',()=>{
  const go=(set,to=10)=>{const s=base();s.players[0].pos=9;s.players[0].ride=null;s.players[1].pos=10;s.players[2].pos=30;s.players[3].pos=31;set(s);return ask(s,to);};
  const mine=s=>{s.players[0].god=poor('king',1);},his=s=>{s.players[1].god=poor('king',1);};
  for(const [set,old,now] of [[mine,0,1],[his,1,0]]){assert.equal(poorAt(go(set,12)),old,'路過就換人了');const s=go(set);assert.equal(poorAt(s),now,'停在同一格沒換人');assert.deepEqual([s.players[now].god.f,s.players[now].god.n],['king',1],'變身照舊');}
  assert.equal(poorAt(go(s=>{his(s);s.players[2].pos=10;})),0,'同一格有第三個人，也不會剛接手就轉出去');
  let s=go(s=>{mine(s);s.players[1].god=god('mazu');});assert.deepEqual([poorAt(s),s.players[1].god.k],[0,'mazu']);assert.equal(s.events.filter(e=>e.k==='perk'&&e.g==='mazu').length,1,'媽祖只講一次');
  s=go(s=>{mine(s);s.players[1].god=god('mazu');s.players[2].pos=10;});assert.equal(poorAt(s),2,'媽祖不收，就給同一格的下一個人');
  s=go(s=>{his(s);s.players[0].god=god('mazu');});assert.deepEqual([poorAt(s),s.players[0].god.k],[1,'mazu']);
  s=go(s=>{mine(s);s.players[1].god=god('tiger');});assert.deepEqual([poorAt(s),s.players[0].god.k],[1,'tiger'],'丟掉窮神，順手搶走好神明');
  s=go(s=>{his(s);s.players[0].god=god('tiger');});assert.deepEqual([poorAt(s),s.players[1].god],[0,null],'好神明被窮神嚇跑');
  s=go(s=>{his(s);s.players[0].god=god('jinx');});assert.deepEqual([poorAt(s),s.players[1].god.k],[0,'jinx'],'歪神互換');
  s=go(s=>{mine(s);s.players[1].stay={k:'hospital',left:1};s.players[1].ride=null;});assert.equal(poorAt(s),0,'住院的人在屋子裡，碰不到');
});
test('大富翁：窮神每回合結束搞一次破壞，四招都對，鬧完就變身',()=>{
  let [n,w]=haunt(null,'spree');assert.deepEqual([w.amt,n.players[0].cash,w.x<X.JUNK.length],[300,1700,true]);assert.equal(n.players[0].rage,1,'被整會累積怒氣');
  assert(n.players[0].god.f,'鬧完就變身');assert.equal(n.events.filter(e=>e.k==='woe').length,1);
  [n,w]=haunt(null,'dump',s=>{s.lots[32]={owner:0,lv:2,wrap:null};});assert.deepEqual([w.t,n.lots[32].owner,n.players[0].cash],[32,null,2000+Math.round(X.worth(32,2)*.3/10)*10],'三折賤賣');
  [n]=haunt(null,'toss');assert.equal(n.players[0].cards.length,1);[n]=haunt(null,'back');assert.equal(n.players[0].pos,8);
  [n]=haunt(null,'back',s=>{s.players[0].cash=0;s.players[0].cards=['dice'];});assert.equal(n.players[0].god.f,'loan','沒錢才會變大窮神');
  for(let r=1;r<200;r++){const s=base();s.rng=r*7919;Object.assign(s.players[0],{pos:9,ride:null,god:poor()});const n=X.act(ask(s,11),'skip');if(n.players[0].cash>=500)assert(n.players[0].god.f);}
  [n]=haunt(null,'back',s=>{s.players[1].pos=8;});assert.equal(poorAt(n),1,'倒退剛好停在別人那格，就換人跟');
  const tiger=left=>s=>{s.gods=[{k:'tiger',big:false,t:8}];s.players[0].god.left=left;};
  [n]=haunt(null,'back',tiger(3));assert.deepEqual([n.players[0].god.k,n.hunt.n,n.hunt.left,n.hunt.no],['tiger',1,2,0],'倒退剛好退到好神明那格，窮神被擠下來');[n]=haunt(null,'back',tiger(1));assert.deepEqual([n.players[0].god.k,n.hunt],['tiger',null],'最後一次就直接走了');
});
test('大富翁：窮神一趟只變身一次，鬧滿五次走人，休息兩輪才回來；這局第一次才演完整登場',()=>{
  assert.deepEqual([X.WOES,X.CALM,X.REST],[5,2,2]);let full=0,trips=0;
  for(let g=1;g<=60;g++){let s=X.create([0,1,2,3].map(i=>ALL[(g+i)%8]),g*7919),up=0,down=0,woes=0,due=X.COMES,first=true;
    while(s.ask.k!=='over'){const r=s.round;s=X.act(s,X.cpu(s));if(s.events.some(e=>e.k==='rewind'))break;
      for(const e of s.events){if(e.k==='hunt'&&e.how==='in'){assert.equal(s.round,due,'第幾輪進場');assert.equal(e.first,first);first=false;up=down=woes=0;trips++;}
        if(e.k==='woe'){woes++;assert.equal(e.f!=null,up>down,'變身期間才用新招');}
        if(e.k==='morph'){if(e.f)up++;else down++;assert(up<=1&&down<=1,'一趟變身超過一次');if(e.f)assert(woes>=X.CALM);}
        if(e.k==='bye'&&e.g==='poor'||e.k==='hunt'&&e.how==='gone'){assert(woes<=X.WOES);full+=woes===X.WOES;due=r+X.REST+1;}}
      if(!s.hunt&&!s.players.some(p=>p.god?.k==='poor'))due=s.due;}}
  assert(full>10&&trips>70,full+'/'+trips);
});
test('選角大廳的麥克風：進房才下載，離開房間先關，換畫面收掉，開打後同一間房才接著開',()=>{
  const fs=require('node:fs'),R=__dirname+'/../',main=fs.readFileSync(R+'js/main.js','utf8'),talk=fs.readFileSync(R+'js/richman/party-talk.js','utf8');
  assert.doesNotMatch(fs.readFileSync(R+'index.html','utf8'),/<script[^>]*party-talk/);
  assert.match(main,/function leaveRoom\(\)[^\n]*\n\s*Q\.LobbyTalk\?\.stop/); assert.match(main,/screen === 'lobby'\) \{[^\n]*Q\.LobbyTalk\?\.\(\)/);
  assert.equal(main.match(/\(Q\.rich \|\| Q\.LobbyTalk\)\?\.hear/g).length,2,'房主和其他人都要收得到');
  assert.match(main,/code: room\?\.code/); assert.match(talk,/const table = H\.code/);
  assert.match(talk,/mic && !H\.once/); assert.match(talk,/once: room\.game !== 'rich'/,'其他遊戲打完回大廳，沒按就不能自己開');
});
test('語音中斷：來電、凍結、拔掉都會自己接回來；自己關掉、離開、不給權限的絕對不會自己打開',async()=>{
  const code=require('node:fs').readFileSync(__dirname+'/../js/richman/party-talk.js','utf8'), rest=async()=>{for(let k=0;k<12;k++)await null;};
  // 假的瀏覽器：時鐘自己撥，麥克風給不給、有沒有聲音自己決定
  function table(){
    let now=1e6; const jobs=[],asks=[],pcs=[],acs=[],sent=[],doc={},any=()=>new Proxy(function(){},{get:(_,k)=>k===Symbol.iterator?function*(){for(let i=0;i<3;i++)yield any();}:k===Symbol.toPrimitive?()=>'':any(),set:()=>true,apply:()=>any()});
    const B={mode:'ok',asks,pcs,sent,mics:()=>asks.filter(x=>x.track?.readyState==='live').length};
    class AC{constructor(){this.state='running';this.currentTime=0;this.destination={};this.sampleRate=48000;acs.push(this);}resume(){return Promise.resolve();}close(){this.state='closed';}createMediaStreamSource(){return{connect(){},disconnect(){}};}createScriptProcessor(){return this.tap={connect(){}};}createGain(){return{gain:{},connect:x=>x};}createDynamicsCompressor(){return{threshold:{},ratio:{},attack:{},knee:{},connect:x=>x};}}
    class PC{constructor(){this.connectionState='new';pcs.push(this);}addTrack(){}createOffer(){return Promise.resolve({type:'offer',sdp:'o'});}setLocalDescription(d){this.localDescription=d;return Promise.resolve();}close(){this.connectionState='closed';}to(x){this.connectionState=x;this.onconnectionstatechange();}}
    const win={Q:{net:{sendTo:(j,m)=>sent.push({...m,j})}},AudioContext:AC,RTCPeerConnection:PC,Audio:function(){return any();},document:{hidden:false,createElement:any,querySelector:any,addEventListener:(k,f)=>{doc[k]=f;},removeEventListener(){}},
      navigator:{audioSession:{type:'auto'},mediaDevices:{getUserMedia:()=>{const ask={type:win.navigator.audioSession.type};asks.push(ask);if(B.mode==='wait')return new Promise(r=>{ask.yes=()=>r(give(ask));});return B.mode==='ok'?Promise.resolve(give(ask)):Promise.reject(Object.assign(Error(),{name:B.mode}));}}},
      addEventListener:(k,f)=>{doc[k]=f;},removeEventListener(){},matchMedia:()=>({matches:false}),setInterval:f=>{jobs.push({f,every:2000,at:now+2000});return 1;},clearInterval(){},setTimeout:(f,ms)=>{jobs.push({f,at:now+(ms||0)});},clearTimeout(){},Date:{now:()=>now},btoa,atob};
    const give=ask=>{const t=ask.track={readyState:'live',muted:false,stop(){t.readyState='ended';}};return{getTracks:()=>[t],getAudioTracks:()=>[t]};};
    win.window=win; require('node:vm').runInNewContext(code,win);
    const H={me:0,host:true,online:true,lobby:true,once:true,code:'1234',seats:[{n:'1'},{n:'1'},{n:'1'}]}, talk=win.Q.RichTalk(H,{note:x=>{B.said=x;},changed(){},bubble(){},img:()=>'',name:()=>'',color:()=>''});
    // 過幾秒；sound：這段時間麥克風收到什麼（null＝整條線停住，連資料都沒有）
    B.pass=async(sec,sound=.3)=>{for(let k=0;k<sec*10;k++){now+=100;for(const a of acs)if(a.state==='running')a.currentTime+=.1;const a=acs.findLast(x=>x.tap?.onaudioprocess);if(a&&sound!=null)a.tap.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(128).fill(sound)}});for(const j of [...jobs])if(j.at<=now){if(j.every)j.at=now+j.every;else jobs.splice(jobs.indexOf(j),1);j.f();}await rest();}};
    B.freeze=sec=>{now+=sec*1000;}; B.see=()=>doc.visibilitychange(); B.tap=()=>doc.click(); B.now=()=>asks.at(-1).track; B.talk=talk; B.H=H; B.win=win; B.on=()=>talk.state(0);
    return B;
  }
  const open=async()=>{const B=table();B.talk.flip();await rest();await B.pass(5);assert.equal(B.asks.length,1);assert.equal(B.pcs.length,2,'對另外兩個人各一條');for(const p of B.pcs)p.to('connected');return B;};
  let B=await open();await B.pass(60);assert.equal(B.asks.length,1,'好好的不可以一直重拿');assert.equal(B.pcs.length,2);
  for(const [why,hurt,sound] of [['一片安靜',()=>{},0],['被整個關掉',b=>{b.now().readyState='ended';b.now().onended();},null],['資料停住',()=>{},null]]){
    B=await open();hurt(B);await B.pass(8,sound);assert(B.asks.length>1,why+'：要重拿麥克風');assert.equal(B.mics(),1,why+'：舊的要放掉');
    await B.pass(3);assert.equal(B.pcs.length,4,why+'：有聲音了就對每個人重接');assert.equal(B.on(),'live',why);
  }
  B=await open();B.mode='NotReadableError';B.now().muted=true;B.now().onmute();await B.pass(200,null);
  assert.equal(B.on(),'','通話中要老實說沒開');assert.equal(B.sent.findLast(m=>m.m!=null).m,0);assert(B.asks.length<25,'不可以一直問 '+B.asks.length);
  B.mode='ok';B.see();await rest();await B.pass(3);assert.equal(B.on(),'live','掛掉電話就接回來');assert.match(B.said,/接回來了/);
  B=await open();B.freeze(40);B.see();await rest();assert.equal(B.asks.length,2,'凍結回來要重拿');assert.equal(B.sent.filter(m=>m.hi===1&&m.j===1).length,2,'也請大家對我重接');
  B=await open();B.pcs[0].to('failed');await B.pass(6);assert.equal(B.pcs.length,3,'直連失敗要重接');
  B=await open();B.H.hear(1,{t:'tk',m:1});B.H.hear(1,{t:'tk',v:1});await B.pass(8);assert.equal(B.sent.filter(m=>m.hi===1&&m.j===1).length,2,'他在講話我卻沒聲音：請他重接');
  B=table();B.talk.flip();await rest();for(let k=0;k<4;k++){await B.pass(2);await B.pass(1,0);}await B.pass(1);await B.pass(60,0);assert.equal(B.asks.length,1,'安靜時本來就全是 0 的麥克風不算壞');assert.equal(B.on(),'open');
  B.freeze(40);B.see();for(let k=0;k<12;k++){await B.pass(5,0);B.tap();}assert.equal(B.asks.length,2,'切回來重拿一次就好，之後安靜又一直點畫面也不能一直重拿');assert.equal(B.on(),'open');const had=B.pcs.length;await B.pass(1);assert.equal(B.on(),'live');assert.equal(B.pcs.length,had+2,'一講話就對每個人重接');
  B=table();B.talk.flip();await rest();for(let k=0;k<24;k++){await B.pass(5,0);B.tap();}assert(B.asks.length<9,'開了一直沒講話、手一直點，也不能一直重拿 '+B.asks.length);await B.pass(1);assert.equal(B.on(),'live');
  // 切到別的畫面：iPhone 要標成通話，系統才不會停掉聲音；背景裡一直有在收，回來就不可以重拿（全桌會聽到斷一下）
  B=await open();const type=()=>B.win.navigator.audioSession.type,hide=on=>{B.win.document.hidden=on;B.see();};assert.equal(type(),'play-and-record');hide(true);await B.pass(60);assert.equal(B.on(),'live','在背景照樣說得出去');hide(false);await B.pass(5);assert.equal(B.asks.length,1);assert.equal(B.pcs.length,2);B.talk.flip();assert.equal(type(),'auto','關掉就還給系統');
  B=await open();hide(true);B.now().muted=true;B.now().onmute();await B.pass(8,null);assert.equal(B.sent.findLast(m=>m.m!=null).m,0,'系統不准在背景收音：跟大家說');assert.equal(B.asks.length,1,'人不在就不要一直問');B.now().muted=false;hide(false);await rest();await B.pass(3);assert.equal(B.asks.length,2);assert.equal(B.on(),'live','回來自動接上');assert.equal(B.pcs.length,4);
  B=table();B.H.hear(1,{t:'tk',k:1,o:'x'});await B.pass(3);assert.equal(type(),'playback','只聽不說的人，切出去也要聽得到');B.mode='wait';B.talk.flip();assert.equal(B.asks[0].type,'play-and-record','標成播放時系統不給麥克風，要之前就要換');await B.pass(5);assert.equal(type(),'play-and-record','還在問權限也不可以換回去');B.asks[0].yes();await rest();assert.equal(B.on(),'open');B.talk.flip();assert.equal(type(),'playback');B.H.hear(1,{t:'tk',m:0});assert.equal(type(),'auto');
  B=table();B.mode='NotAllowedError';B.talk.flip();await rest();assert.equal(type(),'auto','不給權限就還給系統');B=table();B.mode='wait';B.talk.flip();B.talk.flip();B.talk.stop();assert.equal(type(),'auto','還在問就離開');
  // 絕對不會自己打開
  B=await open();B.talk.flip();const n=B.asks.length;B.see();B.freeze(60);B.see();await B.pass(60);assert.equal(B.asks.length,n);assert.equal(B.mics(),0,'自己關掉的');
  B=table();B.mode='wait';B.talk.flip();B.talk.stop();B.asks[0].yes();await rest();assert.equal(B.mics(),0,'問權限時離開了，答應也不能開');
  B=await open();B.mode='wait';B.now().readyState='ended';B.now().onended();await B.pass(3,null);assert.equal(B.asks.length,2);B.talk.stop();B.asks[1].yes();await rest();await B.pass(30);assert.equal(B.mics(),0,'重拿到一半離開了');assert.equal(B.asks.length,2);
  B=await open();B.mode='NotAllowedError';B.now().readyState='ended';B.now().onended();await B.pass(60,null);assert.equal(B.asks.length,3,'連兩次不准就不要再問');assert.equal(B.on(),'');assert.match(B.said,/權限/);
});
test('大富翁：畫面上的每條音量都有自己的線；代打一律不會替真人投降',()=>{
  const read=f=>require('fs').readFileSync(require('path').join(__dirname,'..',f),'utf8'), ui=read('js/richman/party-ui.js'), io=read('js/io.js'), keys=[...ui.matchAll(/\['(\w+)', '(音樂|音效|大家說話)'\]/g)].map(x=>x[1]);
  assert.deepEqual(keys,['music','sfx','voice']);for(const k of keys)assert(io.includes("pct('vol."+k+"'"),k);
  assert.equal(ui.split('X.cpu(s)').length,1,'電腦代打只能走 auto()');assert.match(ui,/a === 'yield' && human\(s\.ask\.i\) \? 'roll'/);
  const s=base();s.mode='yield';s.round=9;s.players[0].cash=0;assert(X.options(s).includes('roll'),'換成擲骰子一定可以');
});
test('大富翁：窮神變身後每一種的招式',()=>{
  let [n,w]=haunt('baby','baby');assert.deepEqual([n.players[0].cash,n.players[0].god.f],[1900,null],'寶寶只討 $100，討完變回原本的窮神');
  [n]=haunt('baby','baby',s=>{s.players[0].cash=30;});assert.equal(n.players[0].cash,0);
  [n,w]=haunt('loan','loan',s=>{s.players[0].cash=100;s.lots[32]={owner:0,lv:3,wrap:null};});assert.deepEqual([w.amt,n.lots[32].owner,n.players[0].cash],[w.d[0]*300,null,100+X.worth(32,3)-w.amt],'還不出來就賣房子');
  [n]=haunt('court','court',s=>{s.lots[32]={owner:0,lv:3,wrap:null};s.players[0].allies=['xin'];s.roam=s.roam.filter(r=>r.c!=='xin');s.players[0].god=poor('court',2);});assert.deepEqual([n.lots[32].owner,n.players[0].cash,n.players[0].god.f,n.players[0].god.n],[null,2000,'court',1],'小昕也保不住，一毛錢都沒有');
  [n]=haunt('court','tow',s=>{s.players[0].ride='scooter';});assert.equal(n.players[0].ride,null);[n]=haunt('court','fine');assert.equal(n.players[0].cash,1700);
  [n,w]=haunt('king','dice',s=>{s.players[0].cash=9000;});assert.equal(w.d.length,10);assert.equal(n.players[0].cash,9000-w.d.reduce((a,b)=>a+b)*50);
  [n]=haunt('king','dice',s=>{s.players[0].cash=200;s.lots[32]={owner:0,lv:1,wrap:null};});assert.deepEqual([n.players[0].cash,n.lots[32].owner],[0,0],'噴到剩零為止，不逼人賣房子');
  [n]=haunt('king','wipe');assert.deepEqual([n.players[0].cards,n.players[0].bomb],[[],3]);
  for(const f of ['js/richman/party.js','js/richman/party-ui.js','css/party.css'])assert.doesNotMatch(require('fs').readFileSync(__dirname+'/../'+f,'utf8'),/窮光蛋星|fx-star|god-poor-star|pt-orbit/,'窮光蛋星已經拿掉：'+f);
  // 毀滅號：三顆骰子往前衝，沿路的房子不管誰的都夷平，小昕罩著的還在；經過公司不領薪水，也不撿東西
  const lots=M.tiles.flatMap((x,t)=>x.kind==='lot'?[t]:[]);
  for(const pos of [11,M.prev(M.START)]){
    const s=base();lots.forEach((t,k)=>{s.lots[t]={owner:k%4,lv:3,wrap:null};});s.players[3].allies=['xin'];s.roam=s.roam.filter(r=>r.c!=='xin');Object.assign(s.players[0],{pos:M.prev(pos),ride:null,cash:99999,god:poor('truck')});s.players.slice(1).forEach(p=>{p.pos=pos===11?40:3;p.stay={k:'jail',left:2};p.ride=null;});
    let n=ask(s,pos);const all=[...n.events];while(!all.some(e=>e.k==='morph')){n=X.act(n,X.options(n).find(o=>['skip','leave','pay','stop','keep'].includes(o))||X.cpu(n));all.push(...n.events);}
    const w=all.find(e=>e.k==='woe'),k=all.indexOf(w),run=all.slice(k).filter(e=>e.k==='step'&&e.how==='truck');assert.equal(run.length,w.d.reduce((a,b)=>a+b));assert.equal(n.players[0].pos,run.at(-1).t);
    for(const {t} of run)if(X.kind(t)==='lot')assert.equal(n.lots[t].owner,s.lots[t].owner===3?3:null);
    assert(!all.slice(k,all.findIndex(e=>e.k==='morph')).some(e=>['gain','draw','open','ally'].includes(e.k)),'暴衝的路上什麼都不算');}
  // 專挑房子多的路；一棟都沒撞到就不停車；沒得撞（沒人買地、小昕罩著）才照點數停
  const ride=(owned,seed,set,at=11)=>{const s=base();s.rng=seed*7919;lots.forEach(t=>{s.lots[t]=owned.includes(t)?{owner:1,lv:2,wrap:null}:{owner:null,lv:0,wrap:null};});s.gods=[];s.folk=[];s.roam=[];s.drops=s.drops.map(()=>null);Object.assign(s.players[0],{pos:M.prev(at),ride:null,cash:99999,god:poor('truck')});s.players.slice(1).forEach(p=>{p.pos=40;p.stay={k:'jail',left:2};p.ride=null;p.allies=[];});set?.(s);
    let n=ask(s,at);const all=[...n.events];for(let k=0;k<20&&!all.some(e=>e.k==='woe');k++){n=X.act(n,X.options(n).find(o=>['skip','leave','pay','stop','keep'].includes(o))||X.cpu(n));all.push(...n.events);}
    const w=all.find(e=>e.k==='woe'),run=all.filter(e=>e.k==='step'&&e.how==='truck');return{n,run,sum:w.d.reduce((a,b)=>a+b),hit:all.filter(e=>e.k==='wreck'&&e.by==='truck').map(e=>e.t)};};
  const back1=lots.filter(t=>t<M.FORK),left=lots.filter(t=>M.side(t)===0),right=lots.filter(t=>M.side(t)===1);
  for(let seed=1;seed<9;seed++){
    let r=ride([back1[0]],seed);assert.deepEqual(r.hit,[back1[0]],'再遠也會開到');assert.equal(r.run.at(-1).t,back1[0],'撞到就停');assert.equal(r.run.findIndex(e=>e.wild),r.sum,'超過點數才說不肯停');
    r=ride([],seed);assert.equal(r.run.length,r.sum);assert.deepEqual(r.hit,[]);assert(!r.run.some(e=>e.wild));
    r=ride([back1[0]],seed,s=>{s.players[1].allies=['xin'];});assert.equal(r.run.length,r.sum,'小昕罩著的不算');assert.deepEqual(r.hit,[]);
    for(const mine of [left,right]){r=ride(mine,seed,null,5);assert(mine.includes(r.hit[0]),'路口挑有房子的那條');}
  }
});
test('大富翁：窮神趕得走、死不了，天公請客、神明生日會先把他收走',()=>{
  const fate=(name,set)=>{const s=base();s.events=[];set(s);X.EVENTS.fate.find(e=>e[0]===name)[2](s);return s;};
  let s=X.act(visit('buddha',s=>{s.players[0].god=poor('king',2);s.players[2].cash=9000;}),'buy:pray');assert.deepEqual([s.players[0].god,s.hunt.to,s.hunt.f,s.hunt.n,s.hunt.left,s.hunt.no],[null,2,'king',2,3,0],'拜拜把窮神趕下來，變身照舊，改追最有錢的人');s=X.act(visit('buddha',s=>{s.hunt=hunt(30,{to:0,why:'rich'});s.players[0].cash=9000;}),'buy:pray');assert.notEqual(s.hunt.to,0,'他正在追你，拜一拜就改追別人');assert.equal(s.players[0].god,null);
  s=X.act(visit('hospital',s=>{s.players[0].god=poor();s.players[0].poop=true;s.players[2].cash=9000;s.players[2].god=god('mazu');s.players[1].cash=5000;}),'buy:check');assert.deepEqual([s.players[0].god,s.players[0].poop,s.hunt.to],[null,false,1],'最有錢的有媽祖，換下一個');
  s=hit('send',s=>{s.players[0].god=poor('truck');});assert.deepEqual([s.players[0].god,s.players[1].god.f],[null,'truck'],'送神符');
  const on=(k,set)=>{const s=base();s.players[0].pos=9;s.players[0].ride=null;s.players[0].god=poor();s.players[3].cash=9000;s.gods=[{k,big:false,t:11}];set?.(s);return ask(s,11);};
  s=on('tiger');assert.deepEqual([s.players[0].god.k,poorAt(s),s.hunt.to,s.hunt.no],['tiger',-1,3,0],'好神明上身，窮神被擠下來，改追最有錢的人');
  s=on('jinx');assert.deepEqual([s.players[0].god.k,s.gods.some(g=>g.k==='jinx')],['poor',false],'別的歪神不敢來');
  s=on('tiger',s=>{s.players.length=2;s.players[1].god=god('mazu');});assert.deepEqual([poorAt(s),s.hunt.to],[-1,null],'沒人能追就留在原地');
  s=fate('天公請客',s=>{s.players[1].god=poor();});assert.deepEqual([poorAt(s),s.hunt],[-1,null]);s=fate('天公請客',s=>{s.hunt=hunt(20);});assert.equal(s.hunt,null);
  s=fate('神明生日',s=>{s.players[1].god=poor();});assert.deepEqual([poorAt(s),s.players.every(p=>X.GOOD.includes(p.god.k))],[-1,true]);
  s=fate('鬼門開',s=>{s.players[1].god=poor();});assert.equal(poorAt(s),1);assert.equal(s.players.filter(p=>p.god).length,4);
  // 有窮神的人，別的歪神和請衰神都打不進去
  s=base();s.players[1].god=poor();s.players[0].cards=['jinx','send'];s.players[0].god=god('devil');assert.deepEqual(X.options(s).filter(o=>/jinx|send/.test(o)),['card:jinx:2','card:jinx:3','card:send:2','card:send:3']);
});
// ===== 猜拳贏家整輸家 =====
const duel=(s,...ids)=>[ 'duel','bet:0','bet:1',...ids].reduce((s,id)=>X.act(s,id),s), beaten=set=>{const s=landed();set?.(s);return duel(s,'rps:0','rps:1');};   // 0 號猜輸，1 號來整他
test('大富翁：猜拳分出勝負，贏家改輸家的名字、換髮型或在頭上放大便',()=>{
  assert(X.NAMES.every(n=>n.length<=5)&&new Set(X.NAMES).size===X.NAMES.length&&X.NAMES.length>=8+3,'名牌放得下、夠八個人分');
  let s=beaten();assert.deepEqual([s.ask.i,s.ask.k,s.ask.to,X.options(s).length,new Set(s.ask.names).size],[1,'prank',0,7+X.DOODLES.length,3]);
  let n=X.act(s,'name:1');assert.deepEqual([n.players[0].alias,n.turn],[s.ask.names[1],1]);
  const own=X.act(s,'name:~夜市 阿伯');assert.deepEqual([own.players[0].alias,own.events.find(e=>e.k==='alias').n],['夜市 阿伯','夜市 阿伯'],'名字可以自己打');
  assert.equal(X.tidy(' 一二:三\n四\u200b五六七八九十 '),'一二：三 四五六');assert(X.can(s,'name:~'+X.tidy('<b>:a"&')));for(const no of ['','~','~ 前面空白','~a:b','~一二三四五六七八九','~\u202e反過來','~\u3164','~\u00ad','~\ufe0f','~\ufff9','9'])assert(!X.can(s,'name:'+no),'不能取：'+no);assert(!X.can(beaten(),'hair:~夜市'));
  for (const n of ['❤️', '1️⃣', '🏳️‍🌈']) assert.equal(X.tidy(n), n);   // 表情符號原樣留著
  n=X.act(s,'hair:2');assert.deepEqual([n.players[0].hair.k,n.players[0].dress],[2,null]);
  let clean=0;for(let r=1;r<60&&!clean;r++){let turns=0;n=X.act({...structuredClone(s),rng:r*7919},'hair:2');while(n.players[0].hair&&turns<9){n=X.act(n,X.options(n).find(o=>['pay','stop','leave','sit','skip'].includes(o))||X.cpu(n));turns+=n.events.filter(e=>e.k==='turn'&&e.i===0).length;if(n.events.some(e=>['dress','hair','rewind'].includes(e.k)))turns=99;}if(turns<9){clean++;assert.equal(turns,X.HAIR+1,'頂滿五回合才恢復');}}assert(clean,'每一局都中途變裝，沒測到');
  n=X.act(s,'poop');assert.equal(n.players[0].poop,true);
  // 贏的人不想再賭、再賭又贏、再賭輸掉，三種結局都有得整
  const win=(...ids)=>{const s=duel(landed(),'rps:1','rps:0',...ids);return [s.ask.k,s.ask.i,s.ask.to,s.lots[3].owner];};
  assert.deepEqual([win('stop'),win('more','rps:1','rps:0'),win('more','rps:0','rps:1')],[['prank',0,1,1],['prank',0,1,0],['prank',1,0,1]]);
  // 頭上已經有大便就不能再放一坨；怪名字不會跟別人重複；電腦會挑
  s=beaten(s=>{s.players[0].poop=true;s.players[2].alias=X.NAMES[4];});assert(!X.options(s).includes('poop')&&!s.ask.names.includes(X.NAMES[4]));assert(X.options(s).includes(X.cpu(s)));
});
test('大富翁：分手擂臺每種 200，進門只能選一種，也可以不玩',()=>{
  const s=visit('arena'),kinds=[...new Set(X.options(s).filter(o=>o.startsWith('buy:')).map(o=>o.split(':')[1]))].sort(),cash=s.players.map(p=>p.cash);assert.equal(X.SPOTS.arena.host,'裁判長');
  assert.deepEqual([s.ask.k,s.ask.id,kinds],['spot','arena',['hair','ink','name','poop']]);assert.equal(X.options(s).filter(o=>o.startsWith('buy:')).length,12,'三個對手都能挑');
  for(const [buy,then,done] of [['buy:ink:1','ink:~010a1b',s=>s.players[1].ink==='010a1b'],['buy:poop:2',null,s=>s.players[2].poop],['buy:name:3','name:1',s=>s.players[3].alias!=null],['buy:hair:1','hair:2',s=>s.players[1].hair.k===2]]){
    let t=X.act(s,buy);
    if(then){const k=then.split(':')[0];assert.deepEqual([t.ask.k,t.ask.only,t.ask.to,t.turn],['prank',k,+buy.slice(-1),0]);assert(X.options(t).every(o=>o==='cancel'||o.startsWith(k+':')),'選好的那種才能動手');assert.equal(t.players[0].cash,cash[0],'還沒動手不收錢');
      const back=X.act(t,'cancel');assert.deepEqual([back.ask,back.players.map(p=>[p.cash,p.rage])],[s.ask,s.players.map(p=>[p.cash,p.rage])],'取消就回到擂臺，沒花錢也沒惹到人');assert(X.can(back,'buy:poop:2'),'可以換別的');for(let r=0;r<60;r++)assert(X.cpu({...t,rng:r*99991})!=='cancel','電腦不反悔');t=X.act(t,then);}
    assert.equal(t.players[0].cash,cash[0]-200,buy+' 要付 200');assert(done(t),buy);assert.equal(t.turn,1,'整完一種就換人');assert.deepEqual(t.players.slice(1).map(p=>p.cash),cash.slice(1),'錢不是付給對手');}
  const out=X.act(s,'leave');assert.deepEqual([out.turn,out.players[0].cash],[1,cash[0]],'不玩不用錢');
  assert(!X.options(visit('arena',s=>{s.players[0].cash=199;})).some(o=>o.startsWith('buy:')),'錢不夠不能玩');
  const again=visit('arena',s=>{s.players[1].ink='010a1b';s.players[1].poop=true;});assert(!X.can(again,'buy:ink:1')&&!X.can(again,'buy:poop:1')&&X.can(again,'buy:ink:2'),'已經畫花、頂著大便的不能重複');
});
test('大富翁：變裝和惡搞髮型只會留一種，後來的蓋掉前面的',()=>{
  let s=base();s.players[1].hair={k:0,left:3};s.players[0].cards=['dress'];s.players[1].pos=20;s=X.act(s,'card:dress:1:0');assert.deepEqual([s.players[1].dress.k,s.players[1].hair],[0,null]);
  s=beaten(s=>{s.players[0].dress={k:1,left:3};});s=X.act(s,'hair:0');assert.deepEqual([s.players[0].dress,s.players[0].hair.k],[null,0]);
});
test('大富翁：回公司付錢改回本名；頭上的大便去八堡圳、醫院或等淹水才洗得掉',()=>{
  let s=base();s.players[0].alias=X.NAMES[3];s.players[0].pos=M.prev(M.START);s.players[0].ride=null;s=ask(s,M.next(M.START,0));assert.equal(s.players[0].alias,null);assert(s.events.some(e=>e.k==='pay'&&e.why==='alias'&&e.amt===X.RENAME));
  const c=at('canal');s=base();s.players[0].poop=true;s.players[0].pos=M.prev(c);s.players[0].ride=null;s=ask(s,M.next(c,1));assert.equal(s.players[0].poop,false,'路過就洗乾淨');
  s=base();s.events=[];s.round=5;s.players[2].poop=true;X.NEWS.flood.go(s,[]);assert.equal(s.players[2].poop,false);
});
test('大富翁：麥克風在聊天室裡，一個人玩也看得到，按了會說明；猜拳時兩顆鍵讓開',()=>{
  const fs=require('node:fs'),R=__dirname+'/../',talk=fs.readFileSync(R+'js/richman/party-talk.js','utf8'),css=fs.readFileSync(R+'css/party.css','utf8');
  const head=talk.match(/<header>[\s\S]*?<\/header>/)[0],keys=talk.match(/pt-talk-keys">[\s\S]*?<\/div>/)[0];
  assert(head.includes('data-talk="mic"')&&!keys.includes('data-talk="mic"'),'麥克風收在聊天室裡面，不要獨立跑到外面');assert(!/H\.online \? [^\n:]*data-talk="mic"/.test(talk),'不能只在多人房才畫麥克風');assert.match(talk,/現在是一個人玩/);
  assert.match(css,/body:has\(\.pt-arena\.on\)>\.pt-talk\{top:auto/,'猜拳的時候，聊天鍵要讓開');
});
test('大富翁：臉上塗鴉，贏家畫輸家、奇異筆畫指定的人，八堡圳和醫院洗得掉',()=>{
  const mine='~010a1b2c.73ZZ',s=beaten();let n=X.act(s,'ink:'+mine);assert.equal(n.players[0].ink,mine.slice(1));assert.deepEqual(n.events.filter(e=>e.k==='ink').map(e=>[e.i,e.d,e.by]),[[0,mine.slice(1),1]]);assert.equal(X.act(s,'ink:1').players[0].ink,X.DOODLES[1]);
  for(const bad of ['~','~.','~0','~01','~010a1','~010a.','~010a..010a','~010a.01','~840a','~040a','~010-','~010a"><b','~010a:1b','~01'+'0a'.repeat(X.INKMAX/2),'9'])assert(!X.can(s,'ink:'+bad),bad);assert.throws(()=>X.act(s,'ink:~<svg>'));for(const bad of ['hair:~010a','poop:~010a',':~010a'])assert(!X.can(s,bad),'筆跡只能跟著塗鴉走：'+bad);
  assert(!X.options(beaten(s=>{s.players[0].ink='010a1b';})).some(o=>o.startsWith('ink')),'已經畫花的不能再畫');
  const w=base();w.players[0].cards=['ink'];n=X.act(w,'card:ink:2:'+mine);assert.deepEqual([n.players[2].ink,n.players[0].cards,n.ask.k],[mine.slice(1),[],'turn']);assert(!X.can(w,'card:ink:0:'+mine),'不能畫自己');w.players[0].cards=['ink','dress'];assert(X.can(w,'card:dress:1:0')&&!X.can(w,'card:dress:1:~010a'));w.players[0].cards=['ink'];
  w.players[2].god=god('mazu');n=X.act(w,'card:ink:2:'+mine);assert.deepEqual([n.players[2].ink,n.players[0].ink],[null,mine.slice(1)],'媽祖丟回來，畫到自己臉上');
  w.players[2].god=null;w.players[2].cards=['nope'];n=X.act(X.act(w,'card:ink:2:'+mine),'take');assert.equal(n.players[2].ink,mine.slice(1),'被問過要不要擋，畫的還是同一張');
  const c=at('canal');n=base();n.players[0].ink='010a1b';n.players[0].pos=M.prev(c);n.players[0].ride=null;n=ask(n,M.next(c,1));assert.equal(n.players[0].ink,null);
  n=X.act(visit('hospital',s=>{s.players[0].ink='010a1b';}),'buy:check');assert.equal(n.players[0].ink,null);
  for(const d of X.DOODLES)assert(X.can(s,'ink:~'+d),d+' 的筆跡格式不對');assert(X.can(s,'ink:~01'+'0a'.repeat(X.INKMAX/2-1)),'墨水用滿剛好還收');
});
test('大富翁：重新整理補清單的時候畫面還沒有，統計不能去讀畫面的狀態',()=>{   // 踩過：有人被畫臉之後，重新整理就進不了遊戲
  const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'../js/richman/party-ui.js'),'utf8').replace(/\r/g,'');
  const from=ui.indexOf('function tally('),body=ui.slice(from,ui.indexOf('\n  }',ui.indexOf('switch',from)));
  assert(body.includes("case 'ink'"));assert.doesNotMatch(body,/\bview\b/);
});
test('大富翁：每張看得到臉的人物圖都知道臉在哪，塗鴉才貼得上去',()=>{   // 凱哥舞獅坐飛碟那格整張臉都遮住了
  const fs=require('node:fs');(0,eval)(fs.readFileSync(require('node:path').join(__dirname,'..','js/richman/party-faces.js'),'utf8'));const F=window.Q.PartyFaces;
  for(const c of ALL){
    const n=X.LOOKS[c].length*3,want={['doll-'+c]:[0,1,2,3,4,5],['bust-'+c]:[0,1,2],['doll-'+c+'-x']:[...Array(n).keys()],['doll-'+c+'-h']:[...Array(9).keys()],['ride-'+c]:[0,1,2,6,8],['doll-'+c+'-g']:[0,1,2,3,4,5],['doll-'+c+'-b']:[0,1,2,3,4,5],['ride-'+c+'-g']:[0,1,2,3],['ride-'+c+'-x']:[...Array(n/3*4).keys()],['ride-'+c+'-h']:[...Array(12).keys()],['stay-'+c]:[0,1],['sleep-'+c]:[0],['dozer-'+c]:[0]};
    for(const [k,l] of Object.entries(want))for(const i of l){if(k==='ride-kai-x'&&i===3)continue;const f=F[k]?.[i];assert(f&&f.length===4&&f[0]>0&&f[0]<1000&&f[1]>0&&f[1]<1000&&f[2]>80&&f[2]<1000&&(Math.abs(f[3])<=60||k==='doll-ami-b'&&f[3]===180),k+' 第 '+i+' 格');}
  }
  for(const k of ['fly-wen','fly-wen-x','fly-wen-h'])for(const i of [0,1,2])assert.equal(F[k][i].length,4,'飛天車 '+k+i);assert.equal(F['fly-wen-g'][0].length,4);
});

test('多人同時押注和出拳：收到最後一份才公開、平手只重出拳、斷線與逾時可接續',()=>{
  const ui=require('node:fs').readFileSync(require.resolve('../js/richman/party-ui.js'),'utf8');
  const section=(start,end)=>ui.slice(ui.indexOf(start),ui.indexOf(end,ui.indexOf(start)));
  const code=section('const POLLS = {','let due = 0')+section('const joint = st','const auto = ()')+section('const latest = () =>','H.door = () =>')+section('H.ask = (i, m) =>','function popup(');
  function room(st){
    let now=0, timer, label='';
    const log=[],off=new Set(),lazy={}, H={host:true,online:true,seats:st.players.map((p,i)=>({n:'真人'+i})),off:{},drives:i=>off.has(i)||!H.seats[i].n,put:id=>log.push(id)};
    const env={X,s:st,H,at:0,ME:0,log,busy:false,lazy,TIME:40000,SLOW:8000,clock:0,sent:false,
      Date:{now:()=>now},setTimeout(fn,ms){timer={fn,due:now+ms}},clearTimeout(){timer=null},
      pump(){},panel(){},arena(o){label=o.title},stopCourtClock(){},startCourtClock(){},courtTimer:0,$:()=>({classList:{remove(){}}})};
    require('node:vm').runInNewContext(code,env);
    return {log,H,off,lazy,send:(i,id,n=0)=>H.ask(i,{id,n}),collect:env.collect,late(){now=timer.due;timer.fn();return label},due:()=>timer?.due-now};
  }
  let s=base();s.lots[3]={owner:1,lv:1,wrap:null};s=X.act(step(s,3),'duel');
  const r=room(s);r.collect();r.send(1,'rps:2');r.send(1,'rps:0');r.send(0,'rps:2');r.send(3,'bet:1');
  r.send(2,'rps:0');r.send(2,'bet:0',4);assert.deepEqual(r.log,[]);
  r.H.down='cut';r.send(2,'bet:0');assert.deepEqual(r.log,[]);r.H.down='';r.collect();
  assert.deepEqual(r.log,['bet:0','bet:1','rps:2','rps:2']);
  const tie=r.log.reduce(X.act,s),again=room(tie);again.send(3,'bet:0');again.send(1,'rps:1');again.send(0,'rps:2');
  assert.deepEqual(again.log,['rps:2','rps:1']);
  const more=X.act(again.log.reduce(X.act,tie),'more'),last=room(more);last.off.add(1);last.send(0,'rps:0');
  assert.equal(last.log.length,2);assert.equal(last.log[1],X.cpu(X.act(more,'rps:0')));
  const timeout=room(s);timeout.collect();assert.match(timeout.late(),/電腦代打/);assert.equal(timeout.log.length,0);
  timeout.late();assert.equal(timeout.log.length,4);assert.doesNotThrow(()=>timeout.log.reduce(X.act,s));
  // 法院 5 秒極速猜拳逾時：旁觀者全員可押注或跳過、5000ms 代打、不標記 AFK（lazy[0]）、四人決策送出後可正常結算
  const cs=X.act(visit('court'),'court:jail:1:indecent');
  const pass=room(cs);pass.send(0,'rps:pass');pass.send(1,'rps:pass');pass.send(2,'bet:pass');pass.send(3,'bet:pass');
  assert.deepEqual(pass.log,[]);pass.send(0,'rps:1');
  assert.deepEqual(pass.log,['bet:pass','bet:pass','rps:1','rps:pass']);
  assert.equal(pass.log.reduce(X.act,cs).players[1].stay.k,'jail');
  // 群魔亂舞天黑：座號 4 是公開的電腦，不用等他。全部選完才一次寫進清單，順序照座號；暫離的不動手，離開的當跑掉，逾時當沒選
  const w=X.act(X.open(ALL.slice(0,5),9),'mode:evil:00001');w.ask={i:0,k:'dark'};w.wolf.picks={};
  const nt=room(w);nt.H.seats[4].n='';nt.send(2,'dark:rest');nt.send(0,'dark:rest');nt.send(1,'dark:gone');nt.send(3,'dark:hit:9');nt.send(0,'dark:idle');assert.deepEqual(nt.log,[]);nt.off.add(3);nt.send(1,'dark:rest');
  assert.deepEqual(nt.log,['dark:rest','dark:rest','dark:rest','dark:idle']);assert.notEqual(nt.log.reduce(X.act,w).ask.k,'dark');
  const left=room(w);left.off.add(1);left.H.off[1]='left';for(const i of [0,2,3])left.send(i,'dark:rest');assert.equal(left.log[1],'dark:gone');
  const slow=room(w);slow.send(2,'dark:rest');slow.late();slow.late();assert.deepEqual(slow.log,['dark:idle','dark:idle','dark:rest','dark:idle']);assert(!slow.lazy[0],'沒選不算暫離');
  const court=room(cs);court.collect();assert.equal(court.due(),X.COURT_RPS_MS);
  assert.match(court.late(),/電腦代打/);assert(!court.lazy[0]);assert.equal(court.log.length,0);
  court.late();assert.equal(court.log.length,4);assert.deepEqual(court.log.slice(0,2),['bet:pass','bet:pass']);assert.doesNotThrow(()=>court.log.reduce(X.act,cs));
});

test('黑市交換卡只換指定兩人的現金或整批房產，擋牌與重播一致',()=>{
  const swap=['exchangeCash','exchangeLots'], ceiling=Math.max(...Object.keys(X.CARDS).filter(k=>!swap.includes(k)).map(X.price));
  const [a,b,c,d]=M.tiles.flatMap((x,i)=>x.kind==='lot'?[i]:[]);
  for(const k of swap){
    assert(X.price(k)>ceiling&&X.stock('shop').includes(k)&&X.CARDS[k].marketOnly);
    const s=base(), id='card:'+k+':1';
    s.players[0].cards=[k];s.players[0].cash=0;s.players[1].cash=4160;
    own([a,0],[b,1,3],[c,1,2],[d,2])(s);
    Object.assign(s.lots[b],{mart:true,shut:2,wrap:{by:0,left:2}});
    assert(!X.can(s,'card:'+k+':0'));
    const n=X.act(s,id),v=structuredClone(s);
    for(const e of n.events)X.replay(v,e);
    const cash=x=>x.players.map(p=>p.cash);
    assert.deepEqual(cash(n),k==='exchangeCash'?[4160,0,2000,2000]:cash(s));
    assert.deepEqual([a,b,c,d].map(t=>n.lots[t].owner),k==='exchangeLots'?[1,0,0,2]:[0,1,1,2]);
    assert.deepEqual(n.lots[b],k==='exchangeLots'?{...s.lots[b],owner:0,wrap:null}:s.lots[b]);
    assert.deepEqual(cash(v),cash(n));assert.deepEqual(v.lots,n.lots);
    s.players[1].cards=['nope'];const stopped=X.act(X.act(s,id),'nope');
    assert.deepEqual(cash(stopped),cash(s));assert.deepEqual(stopped.lots,s.lots);
    s.players[1].god={k:'mazu',left:1};assert(!X.act(s,id).events.some(e=>e.k==='exchange'));
    const hand=base();hand.ask={k:'spot',i:0,id:'shop',goods:[k]};
    const bought=X.act(hand,'buy:'+k);
    assert(bought.players[0].cards.includes(k));assert.equal(bought.players[0].cash,2000-X.price(k));
  }
});
test('坐騎店能從機車和其他坐騎換野豬，不重買、不透支',()=>{
  for(const ride of ['scooter','ball','ufo','car',null,'boar']){
    const s=visit('stable',s=>{s.players[0].ride=ride;});
    assert.equal(X.can(s,'buy:boar'),ride!=='boar');
    if(ride!=='boar')assert.equal(X.act(s,'buy:boar').players[0].ride,'boar');
  }
  const poor=visit('stable',s=>{s.players[0].cash=0;});
  assert.equal(poor.ask.id,'stable');assert.deepEqual(X.options(poor),['leave']);
});
const paired=c=>{
  const s=base([c,...ALL.filter(x=>x!==c).slice(0,3)]);
  Object.assign(s.players[0],{allies:[c],pos:9,rage:X.RAGE,ride:null});
  s.roam=[];s.hunt=null;
  return s;
};
test('同角色組合技只在配對時生效，九人的強化與大招各自生效',()=>{
  for(const c of ALL){
    const s=paired(c), p=s.players[0];
    assert.equal(X.role(p),X.COMBOS[c]);assert.notEqual(X.role(p).ult,X.ROLES[c].ult);
    p.allies=[];assert.equal(X.combo(p),null);assert.equal(X.role(p),X.ROLES[c]);
  }
  let s=X.act(paired('wen'),'roll');assert.deepEqual(X.options(s),['step:0','step:1','step:2']);
  assert(X.act(s,'step:2').events.some(e=>e.k==='step'));
  assert(X.act(paired('wen'),'ult:11').events.some(e=>e.k==='gain'&&e.amt===100));
  s=paired('ami');assert(X.options(s).includes('ult:24'));
  s=X.act(X.act(s,'roll'),'again');assert(X.can(s,'again'));assert(!X.can(X.act(s,'again'),'again'));
  s=paired('niu');s.players[1].pos=10;
  assert(ask(s,11).events.some(e=>e.why==='bump'&&e.amt===250));
  assert(X.act(s,'ult:0').events.some(e=>e.why==='ram'&&e.amt===400));
  s=paired('xin');own([21,1,2])(s);assert.equal(X.act(s,'ult:21').lots[21].wrap.left,4);
  s=paired('kai');s.gifts[0]=10;const gifts=X.act(s,'ult').events.filter(e=>e.k==='gain').map(e=>e.amt);
  assert(gifts.includes(150)&&gifts.includes(600));
  s=paired('geng');const t=M.tiles.findIndex(x=>['chance','fate'].includes(x.kind));
  s.players[0].pos=M.prev(t);assert(ask(s,t).events.some(e=>e.why==='extra'&&e.amt===550));
  assert([0,1].includes(X.act(s,'ult').events.find(e=>e.k==='tell'&&e.i===0).omen));
  for(const [c,f] of [['jing',240],['qi',190]])assert.deepEqual(X.act(paired(c),'ult').events.filter(e=>e.k==='pay').map(e=>e.amt),[f,f,f]);
});
test('端不住的他：平時最多三碗，絕招兩人依序踩，重播保留剩餘碗數',()=>{
  const s=paired('xian'), n=ask(s,15);
  assert.equal(n.events.filter(e=>e.k==='drop').length,3);
  const poured=ask(X.act(s,'ult'),12), t=10;
  assert.equal(poured.drops[t].count,2);
  let item={...poured.drops[t],by:3};
  for(const i of [1,2]){
    const st=base();st.players[0].pos=9;st.turn=i;st.ask={k:'turn',i};st.players[0].pos=0;st.players[i].pos=9;st.drops[t]=item;
    const v=structuredClone(st), result=ask(st,t);
    for(const e of result.events)X.replay(v,e);
    item=result.drops[t];assert.deepEqual(v.drops[t],item);
    assert.equal(item?.count??0,2-i);assert.equal(result.players[3].cash,2150);
  }
});
test('買房及兩次加蓋都能顯示按鈕，預覽餘額與小昕退款結算一致',()=>{
  const ui=require('node:fs').readFileSync(require.resolve('../js/richman/party-ui.js'),'utf8');
  const src=ui.slice(ui.indexOf("case 'lot': {",ui.indexOf('function panel()')),ui.indexOf("case 'toll':",ui.indexOf('function panel()')));
  for(const lv of [0,1,2]){
    const s=paired('xin'),t=21,p=s.players[0];p.pos=t;
    if(lv)own([t,0,lv])(s);
    const a=s.ask={k:'lot',i:0,t,lv,fee:X.cost(t,lv)};
    let info,actions;
    require('node:vm').runInNewContext("(()=>{switch(a.k){"+src+"}})()",{a,p,s,X,T:M.tiles,ME:0,house:l=>'home'+l.lv,art:()=>'',img:x=>x,
      preview:()=>({...s,lots:s.lots.map((l,i)=>i===t?{...l,owner:0,lv:lv+1}:l)}),button:k=>k,row:x=>x,money:n=>'$'+n,show:(o,keys)=>{info=o;actions=keys}});
    assert.deepEqual([...actions],['do:skip','do:build']);if(lv)assert.equal(info.art,'home'+(lv+1));
    const built=X.act(s,'build');assert.equal(built.lots[t].lv,lv+1);
    assert(info.text.includes('$'+built.players[0].cash+' 現金'));
    assert.equal(X.act(s,'skip').lots[t].lv,lv);
  }
});

test('稱號：門檻 2/4/6 次，第 1 次無稱號無能力且不覆蓋 last，路過與自炸不算',()=>{
  assert.deepEqual(X.TIERS,[2,4,6]);
  let s=base();s.players[0].pos=9;s.players[1].pos=10;s.drops[10]={k:'mine',by:1};
  s=ask(s,12);
  assert.equal(s.players[0].medals.hospital,1);
  assert.equal(X.level(s.players[0],'hospital'),0);
  assert.equal(X.honor(s.players[0],'hospital'),null);
  assert.equal(s.players[0].medals.last,undefined);
  assert.equal(s.events.find(e=>e.k==='badge'&&e.how==='visit').up,false);
  assert.equal(s.players[1].medals,undefined);
  assert(s.events.some(e=>e.k==='detain'&&e.i===1));
  for(const id of ['hospital','clinic']){
    const t=at(id);
    s=base();s.players[0].pos=M.prev(t);s=ask(s,t);
    assert.equal(s.players[0].medals,undefined);
    s=play('card:missile:1',r=>{r.players[1].pos=t;r.players[0].pos=M.prev(t);});
    assert.equal(s.players[1].medals[id],1);
    assert.equal(X.level(s.players[1],id),0);
    assert.equal(s.players[1].medals.last,undefined);
    assert.equal(s.players[0].medals,undefined);
  }
  // 驗證第 1..8 次升階時機與 up 旗標，以及跨棟不覆蓋既有 last
  const counts=[0,0,1,1,2,2,3,3,3],ups=[false,false,true,false,true,false,true,false,false];
  for(let prev=0;prev<8;prev++){
    const next=play('card:missile:1',r=>{r.players[1].pos=at('hospital');r.players[0].pos=M.prev(at('hospital'));if(prev)r.players[1].medals={hospital:prev,ready:99,...(prev>=2?{last:'hospital'}:{})};});
    assert.equal(next.players[1].medals.hospital,prev+1);
    assert.equal(X.level(next.players[1],'hospital'),counts[prev+1]);
    assert.equal(next.events.find(e=>e.k==='badge'&&e.how==='visit').up,ups[prev+1]);
    assert.equal(next.players[1].medals.last,prev+1>=2?'hospital':undefined);
  }
  const cross=play('card:missile:1',r=>{r.players[1].pos=at('clinic');r.players[0].pos=M.prev(at('clinic'));r.players[1].medals={hospital:3,last:'hospital'};});
  assert.equal(cross.players[1].medals.clinic,1);
  assert.equal(cross.players[1].medals.last,'hospital');
  s=play('card:frame:1',r=>{r.players[1].cards=['pardon'];});
  assert.equal(s.players[1].medals,undefined);
  // 第 1 次仍無免疫與無縮短住院回合
  const lowJinx=base();lowJinx.players[0].pos=9;lowJinx.players[0].medals={hospital:1};lowJinx.gods=[{k:'jinx',t:12,big:false}];
  assert.equal(ask(lowJinx,12).players[0].god?.k,'jinx');
  const lowDog=base();lowDog.players[0].pos=9;lowDog.players[0].medals={jail:1};lowDog.folk=[{k:'dog',t:12}];
  assert(!ask(lowDog,12).events.some(e=>e.k==='badge'&&e.how==='dog'));
  const lowStay=play('card:missile:1',r=>{r.players[1].pos=at('hospital');r.players[0].pos=M.prev(at('hospital'));r.players[1].medals={hospital:0};});
  assert.equal(lowStay.events.find(e=>e.k==='detain'&&e.i===1).left,X.SICK);
  assert.equal(lowStay.events.find(e=>e.k==='badge'&&e.how==='visit').up,false);
});
test('稱號：彰基避免大小衰神與死神、急救三輪冷卻不保房產、整人卡機率',()=>{
  const [t1,t2,t3]=X.TIERS;
  for(const k of ['jinx','death'])for(const big of [false,true]){
    const s=base();s.players[0].pos=9;s.players[0].medals={hospital:k==='death'?t3:t2};s.gods=[{k,t:12,big}];
    const z=ask(s,12);assert(!z.players[0].god);assert(z.events.some(e=>e.k==='badge'&&e.how===k));
  }
  for(const round of [1,2,3,4]){
    const t=at('hemei'),s=play('card:missile:1',r=>{r.round=round;r.players[1].pos=t;r.players[1].medals={hospital:t3,ready:round===1?0:4};own([t,1,2])(r);});
    assert.equal(s.lots[t].lv,1);
    assert.equal(!!s.players[1].stay,round===2||round===3);
    assert.equal(s.players[1].medals.ready,round===4?7:4);
  }
  let blocks=0;
  for(let rng=1;rng<=256;rng++){
    const s=play('card:frame:1',r=>{r.rng=rng;r.players[1].medals={hospital:t3};});
    if(!s.players[1].stay)blocks++;
  }
  assert(blocks>96&&blocks<160,'整人卡應約一半失效 '+blocks);
  assert(t1===2&&t2===4&&t3===6);
});
test('稱號：員基助跑三回合、路障穿越、車子彈回，傳送不開店',()=>{
  const [t1,t2,t3]=X.TIERS;
  let s=base();s.players[0].pos=9;
  const a=s.players[1];a.pos=at('clinic');a.medals={hospital:t1,clinic:t3};a.stay={k:'hospital',left:1};a.ride=null;
  s=step(s,11);assert.equal(s.ask.k,'ward');s=X.act(s,'sit');assert.equal(s.ask.k,'outfit');
  assert.equal(s.players[1].medals.run,3);assert.equal(s.players[1].cash,a.cash+100);
  s=X.act(s,'outfit:pink');assert.equal(s.ask.k,'imprint');
  s=X.act(s,'imprint:~02aaBB.62Xx88~♥');assert.equal(s.ask.k,'portal');
  s=X.act(s,'portal:'+at('hospital'));assert.equal(s.players[1].pos,at('hospital'));assert.equal(s.turn,2);
  assert(!s.events.some(e=>e.k==='deal'));
  s=base();s.players[0].pos=9;s.players[1].medals={clinic:t1,run:3};
  s=step(s,11);assert(s.assist);assert.equal(s.players[1].medals.run,2);
  s.players[1].pos=9;s.players[1].allies=['wen'];s.drops[10]={k:'cone',by:2};
  s=X.act(s,'roll');assert.equal(s.ask.n,s.dice.reduce((n,k)=>n+k,1));
  s=X.act(s,'step:0');assert(s.events.some(e=>e.k==='badge'&&e.how==='cone'));assert(s.drops[10]);
  for(const ride of ['scooter','car','dozer']){
    s=base();s.players[0].pos=9;s.players[0].ride=ride==='dozer'?null:ride;s.crush=ride==='dozer';
    s.players[1].pos=11;s.players[1].medals={clinic:t2};s=ask(s,12);
    assert.equal(s.players[0].pos,10);assert.equal(s.players[1].stay,null);assert(s.events.some(e=>e.how==='armor'));
  }
});
test('稱號：坐牢或保釋同樣可印花，動作驗證限制畫筆、標籤、長度，路人退開',()=>{
  const [t1,t2,t3]=X.TIERS;
  for(const leave of ['bail','sit']){
    let s=base(),p=s.players[0];p.medals={jail:t3,last:'jail'};p.stay={k:'jail',left:1};p.pos=at('jail');s.ask={i:0,k:'jail',fee:500,left:1};
    s=X.act(s,leave);assert.equal(s.ask.k,'outfit');s=X.act(s,'outfit:cat');
    for(const id of ['imprint:~72aa~','imprint:~02a~','imprint:~~<b>','imprint:~~12345','imprint:~02'+'x'.repeat(800)+'~','imprint:~02aa.~','roll'])assert(!X.can(s,id),id);
    for(const id of X.options(s))assert(X.can(s,id));
    const next=X.act(s,'imprint:~02abAc~讚');
    assert.equal(next.players[0].medals.jailPrint,'~02abAc~讚');assert.equal(next.turn,leave==='bail'?0:1);
  }
  for(const [idx,k] of ['dog','punk','cop'].entries()){
    let s=base();s.players[0].pos=9;s.players[0].medals={jail:[t1,t2,t3][idx]};s.folk=[{k,t:12}];s=ask(s,12);
    assert.equal(s.players[0].ride,'scooter');assert(!s.players[0].stay);assert(s.events.some(e=>e.k==='badge'&&e.how===k));
  }
  for(const c of ALL)assert.equal(X.honor({c},'jail',3).n,['ami','kai','geng'].includes(c)?'阿尼基':'阿涅基');
});
test('法院：位置、圖集清單、無罪出席費與全員在押退路',()=>{
  assert.equal(M.tiles[8].id,'court');
  assert.deepEqual(M.at[8],[10,7]);
  assert(!M.land.some(([n,p])=>n==='grape'&&p[0]===11.2&&p[1]===6.8),'葡萄田已挪開避免重疊');
  const arts=X.art(['ami','niu']).rest;
  for(const k of ['court','room-court','judge-ami','judge-niu'])assert(arts.includes(k),k);
  let s=visit('court');
  assert.equal(s.ask.k,'court');
  const before=s.players[0].cash;
  const acq=X.act(s,'court:acquit:1');
  assert.equal(acq.players[0].cash,before+X.COURT_FUN);
  assert.equal(acq.events.find(e=>e.k==='verdict')?.outcome,'acquit');
  assert.equal(acq.players[1].medals,undefined);
  // 全員在押或住院時只剩純過法官癮
  let locked=visit('court',r=>{for(const q of r.players.slice(1))q.stay={k:'jail',left:1};});
  assert.deepEqual(X.options(locked),['court:acquit']);
  locked=X.act(locked,'court:acquit');
  assert.equal(locked.players[0].cash,before+X.COURT_FUN);
});
test('法院：三種監獄罪名、三種醫院病名、租金減半歸零與出院恢復、免罪與媽祖攔截',()=>{
  const clearBets=(s,picks={})=>{while(s.ask.k==='bet'){const id=picks[s.ask.i]??'bet:pass';s=X.act(s,id);}return s;};
  const runCourt=(action,aHand,bHand,setup,picks)=>{
    let s=visit('court',setup);
    s=X.act(s,action);
    assert.equal(s.ask.k,'bet');
    s=clearBets(s,picks);
    assert.equal(s.ask.k,'rps');
    s=X.act(s,'rps:'+aHand);
    s=X.act(s,'rps:'+bHand);
    return s;
  };
  // 審判長出布(1)勝被告石頭(0)
  for(const ch of ['indecent','order','fraud']){
    const s=runCourt('court:jail:1:'+ch,1,0,r=>{r.players[1].cards=['wreck','tax'];r.players[1].cash=2000;});
    assert.equal(s.events.find(e=>e.k==='verdict')?.outcome,'guilty');
    assert.equal(s.players[1].pos,at('jail'));
    assert.equal(s.players[1].stay.k,'jail');
    assert.equal(s.players[1].medals.jail,1);
    if(ch==='indecent'){assert.deepEqual([s.players[1].cash,s.pot],[2000-X.WISH,X.WISH],'上訴失敗的訴訟費進獎金池');assert.equal(s.players[1].cards.length,2);}
    if(ch==='order'){assert.equal(s.players[1].cash,2000-X.WISH);assert.equal(s.players[1].cards.length,1);}
    if(ch==='fraud'){assert.deepEqual([s.players[1].cash,s.pot],[2000-X.COURT_FINE,X.COURT_FINE]);assert.equal(s.players[1].cards.length,2);}
  }
  for(const ch of ['indecent','order','fraud']){const s=runCourt('court:jail:1:'+ch,1,0,r=>{r.players[1].cards=['wreck','tax'];r.players[1].cash=2000;r.players[1].merit=3;});assert.deepEqual([s.players[1].stay,s.players[1].merit,s.players[1].cash,s.players[1].cards.length,s.pot],[null,0,2000,2,0],'神明擋下判刑，訴訟費、罰款、沒收全免');}
  // 免罪卡攔截法院坐牢，不累計次數
  const free=runCourt('court:jail:1:order',1,0,r=>{r.players[1].cards=['pardon'];r.players[1].cash=2000;});assert.deepEqual([free.players[1].cash,free.pot],[2000,0],'免罪就不收訴訟費');
  const pardoned=runCourt('court:jail:1:fraud',1,0,r=>{r.players[1].cards=['pardon'];});
  assert.equal(pardoned.players[1].stay,null);
  assert.equal(pardoned.players[1].medals,undefined);
  assert.equal(pardoned.events.find(e=>e.k==='verdict')?.outcome,'blocked');
  // 醫院三病名 × 彰基／員基（使用被告非下一順位者 p=2，避免 finish() 立刻換到被告回合將 SICK=1 結算出院）
  const lotT=at('lukang');
  for(const dest of ['hospital','clinic'])for(const [ch,mod] of [['dizzy',1],['nervous',.5],['mental',0]]){
    const s=runCourt('court:'+dest+':2:'+ch,1,0,r=>{r.lots[lotT]={owner:2,lv:2,wrap:null};r.players[2].medals={hospital:3,ready:0};});
    assert.equal(s.players[2].pos,at(dest));
    assert.equal(s.players[2].stay.k,'hospital');
    assert.equal(s.players[2].medals.ready,0,'法院送醫不得消耗地獄歸來者急救冷卻');
    const due=X.toll(s,s.players[3],lotT);
    const fullFee=Math.round(X.rent(s,lotT)/10)*10;
    if(mod===0)assert.equal(due,null);
    else assert.equal(due.fee,Math.round(fullFee*mod/10)*10);
    // 驗證 replay 獨立重放保留 stay.rent（不覆寫 v）
    const start=visit('court',r=>{r.lots[lotT]={owner:2,lv:2,wrap:null};r.players[2].medals={hospital:3,ready:0};});
    let real=start, v=structuredClone(start);
    for(const actId of ['court:'+dest+':2:'+ch,'bet:pass','bet:pass','rps:1','rps:0']){
      real=X.act(real,actId);
      for(const e of real.events)X.replay(v,e);
    }
    assert.equal(v.players[2].stay.rent,mod===1?undefined:mod);
    assert.equal(v.players[2].stay.left,real.players[2].stay.left);
    // 出院後租金恢復正常
    let out=structuredClone(s);out.turn=2;out.ask={i:2,k:'turn'};
    out=X.act(out,'roll');
    if(out.players[2].stay==null)assert.equal(X.toll(out,out.players[3],lotT).fee,fullFee);
  }
  // 媽祖攔截法院住院，不累計次數
  const mazu=runCourt('court:hospital:2:mental',1,0,r=>{r.players[2].god={k:'mazu',big:false,left:3};});
  assert.equal(mazu.players[2].stay,null);
  assert.equal(mazu.players[2].medals,undefined);
  assert.equal(mazu.events.find(e=>e.k==='verdict')?.outcome,'blocked');
});
test('法院：上訴成功分級賠償、全員押注與不押注、平手重審限 1 次、第 2 次平手審判長勝、琪琪平手破冰與 CPU 逆向避坑',()=>{
  const passBets=s=>{while(s.ask.k==='bet')s=X.act(s,'bet:pass');return s;};
  for(const [dest,ch,fee] of [['jail','indecent',200],['jail','order',350],['hospital','nervous',350],['clinic','mental',500]]){
    let s=visit('court');
    s=X.act(s,'court:'+dest+':1:'+ch);
    const fan2=s.players[2].cash,fan3=s.players[3].cash;
    s=X.act(s,'bet:1');s=X.act(s,'bet:pass'); // 2 押被告贏、3 不押注
    const a0=s.players[0].cash,b0=s.players[1].cash,r0=s.players[0].rage;
    s=X.act(s,'rps:0');s=X.act(s,'rps:1'); // 被告出布贏石頭
    assert.equal(s.events.find(e=>e.k==='verdict')?.outcome,'appeal');
    assert.equal(s.players[0].cash,a0-fee);
    assert.equal(s.players[1].cash,b0+fee);
    assert.equal(s.players[2].cash,fan2+X.BET,'法院押中者領獎金');
    assert.equal(s.players[3].cash,fan3,'法院不押注者現金不變');
    assert.equal(s.players[1].stay,null);
    assert.equal(s.players[0].rage,r0+1);
  }
  // 平手限重審 1 次（不重複問押注），第 2 次平手算審判長勝
  let s=visit('court');
  s=passBets(X.act(s,'court:jail:1:indecent'));
  s=X.act(s,'rps:0');s=X.act(s,'rps:0');
  assert.equal(s.events.find(e=>e.k==='rps')?.rehear,true);
  assert.equal(s.duel.ties,1);
  assert.equal(s.ask.k,'rps','平手重審不重複問押注');
  s=X.act(s,'rps:2');s=X.act(s,'rps:2');
  assert.equal(s.events.find(e=>e.k==='rps')?.rehearFail,true);
  assert.equal(s.events.find(e=>e.k==='verdict')?.outcome,'guilty');
  assert.equal(s.players[1].stay.k,'jail');
  // 琪琪單方持有時平手直接勝出
  let q=visit('court',r=>{r.players[1].allies=['qi'];});
  q=passBets(X.act(q,'court:jail:1:indecent'));
  q=X.act(q,'rps:0');q=X.act(q,'rps:0');
  assert.equal(q.events.find(e=>e.k==='rps')?.charm,true);
  assert.equal(q.events.find(e=>e.k==='verdict')?.outcome,'appeal');
  // CPU 逆向心理戰：對手監獄 1 次時避開監獄，三棟都差 1 次升階時判無罪
  const c1=visit('court',r=>{r.players[1].cash=9000;r.players[1].medals={jail:1};});
  for(let k=0;k<20;k++){const id=X.cpu({...c1,rng:k*7919+13});assert(!id.startsWith('court:jail:'),id);}
  const c2=visit('court',r=>{r.players[1].cash=9000;r.players[1].medals={jail:1,hospital:1,clinic:1};});
  assert.equal(X.cpu(c2),'court:acquit:1');
});

test('法庭六案各有一格同框指控、完整角色與遊戲音效',()=>{
  const fs=require('node:fs'),root=require('node:path').dirname(__dirname)+'/';
  assert(X.art(ALL).rest.some(x=>x.includes('court-acts')));
  const ui=fs.readFileSync(root+'js/richman/party-ui.js','utf8');
  const acts=require('node:vm').runInNewContext('('+ui.split('const COURT_ACTS = ')[1].split('\n  };')[0]+'})');
  assert.deepEqual(Object.keys(acts).sort(),Object.values(X.COURT_CASES).flatMap(Object.keys).sort());
  assert.deepEqual(Object.values(acts).map(x=>x.cell).sort(),[0,1,2,3,4,5]);
  for(const {sound} of Object.values(acts))assert(fs.existsSync(root+'bgm/rich/'+sound+'.mp3'),sound);
  const pleas=require('node:vm').runInNewContext('('+ui.split('const COURT_PLEAS = ')[1].split('\n  };')[0]+'})');
  const judges=Object.keys(pleas);
  assert.deepEqual(Object.values(acts).map(x=>x.reaction).sort((a,b)=>a-b),[6,7,8,9,10,11]);
  assert.equal(new Set(Object.values(pleas).flat()).size,ALL.length*Object.keys(acts).length);
  for(const a of Object.values(pleas))assert.equal(a.length,Object.keys(acts).length);
  assert.deepEqual(judges.sort(),[...ALL].sort());
  for(const path of ['art/rich/court-acts',...['sets',...ALL].map(n=>'cine/court-'+n)]){
    const buf=fs.readFileSync(root+path+'.webp');
    assert.equal(buf.toString('ascii',8,12),'WEBP',path);
  }
});

test('聊天室：訊息含送出時間、輸入框置於對話底部、鍵盤浮動追蹤 visualViewport',()=>{
  const fs=require('node:fs'),root=require('node:path').dirname(__dirname)+'/';
  const html=fs.readFileSync(root+'index.html','utf8');
  const chatJs=fs.readFileSync(root+'js/chat.js','utf8');
  const talkJs=fs.readFileSync(root+'js/richman/party-talk.js','utf8');
  assert(html.indexOf('id="chatList"') < html.indexOf('id="chatForm"'),'首頁聊天輸入框要在訊息清單下面');
  assert(talkJs.indexOf('<ol class="pt-online"') < talkJs.indexOf('<form><input'),'大富翁聊天輸入框要在訊息清單下面');
  for(const src of [chatJs,talkJs]){
    assert.match(src,/function fmtAt\(/);
    assert.match(src,/createElement\('time'\)/);
    assert.match(src,/visualViewport/);
    assert.match(src,/--kbH/);
    assert.match(src,/scrollTop\s*=\s*\w+\.scrollHeight/);
  }
  // 確認 party-talk 房主強制蓋章時間、客端保留房主時間而不洗掉
  assert.match(talkJs,/if \(x\.s\) x\.at = Date\.now\(\);/);
  assert.match(talkJs,/if \(x\?\.s && Number\.isFinite\(m\.at\)\) x\.at = m\.at;/);
  // 確認 Android 軟鍵盤修正與首頁大富翁 8 角色（牛牛去紅鼻 niu2）
  const worldJs=fs.readFileSync(root+'js/world3d.js','utf8');
  assert.match(html,/interactive-widget=resizes-visual/);
  assert.match(chatJs,/virtualKeyboard/);
  assert.match(chatJs,/chatTight/);
  assert.match(talkJs,/W\.parent\.visualViewport/);
  assert.match(talkJs,/'tight'/);
  assert.match(worldJs,/id === 'niu' \? 'niu2' : id/);
  assert.match(worldJs,/function stepMenuActors\(/);
  assert.match(worldJs,/deviceorientation/);
  assert.match(worldJs,/orientationchange/);
  assert.match(worldJs,/pointerdown/);
  assert.match(worldJs,/tumble/);
  assert.match(worldJs,/免費幫你包膜！/);
  assert.match(worldJs,/別吵我在打醬油～/);
  assert.match(worldJs,/accelerationIncludingGravity/);
  assert.match(worldJs,/rotationRate/);
  assert.match(worldJs,/deviceorientationabsolute/);
  assert.match(worldJs,/GravitySensor/);
  assert.match(worldJs,/Accelerometer/);
  assert.match(worldJs,/Gyroscope/);
  assert.match(worldJs,/referenceFrame:\s*'screen'/);
  assert.match(worldJs,/Math\.hypot\(ax,\s*ay,\s*az\)\s*>\s*2\.5/);
  assert.match(worldJs,/Q\._sensorDiag/);
  assert.match(worldJs,/fullscreenchange/);
  assert.match(worldJs,/startGravStage/);
  assert.match(worldJs,/piv\.rotation\.set/);
  // 驗證四方向加速度重力投影 (gR, gUp) 座標轉換：任一角度正拿皆 gUp=+9.8、向右傾皆 gR=+9.8、倒拿皆 gUp=-9.8
  const mapSrc = worldJs.match(/const mapMotionG = (\([^}]+\});/)?.[1];
  assert(mapSrc, '找不到 mapMotionG');
  const mapG = require('node:vm').runInNewContext(mapSrc.replace('sgn = gSign', 'sgn = 1'));
  const norm = ([a, b]) => [a || 0, b || 0];
  // 0° 豎屏正拿 (0, 9.8)、右傾 (-9.8, 0)、倒拿 (0, -9.8)
  assert.deepEqual(norm(mapG(0, 9.8, 0, 1)), [0, 9.8]);
  assert.deepEqual(norm(mapG(-9.8, 0, 0, 1)), [9.8, 0]);
  assert.deepEqual(norm(mapG(0, -9.8, 0, 1)), [0, -9.8]);
  // 90° 橫屏（左聽筒）正拿 (+9.8, 0)、右傾 (0, +9.8)、倒拿 (-9.8, 0)
  assert.deepEqual(norm(mapG(9.8, 0, 90, 1)), [0, 9.8]);
  assert.deepEqual(norm(mapG(0, 9.8, 90, 1)), [9.8, 0]);
  assert.deepEqual(norm(mapG(-9.8, 0, 90, 1)), [0, -9.8]);
  // 270° 橫屏（右聽筒）正拿 (-9.8, 0)、右傾 (0, -9.8)、倒拿 (+9.8, 0)
  assert.deepEqual(norm(mapG(-9.8, 0, 270, 1)), [0, 9.8]);
  assert.deepEqual(norm(mapG(0, -9.8, 270, 1)), [9.8, 0]);
  assert.deepEqual(norm(mapG(9.8, 0, 270, 1)), [0, -9.8]);
  // 180° 倒豎屏正拿 (0, -9.8)、右傾 (+9.8, 0)
  assert.deepEqual(norm(mapG(0, -9.8, 180, 1)), [0, 9.8]);
  assert.deepEqual(norm(mapG(9.8, 0, 180, 1)), [9.8, 0]);
  // iOS（sgn = -1）90° 橫屏正拿 raw=(-9.8, 0) → gUp=+9.8
  assert.deepEqual(norm(mapG(-9.8, 0, 90, -1)), [0, 9.8]);
});

test('法院：只有被告可不上訴，三個目的地都要有押送；平手再審不重複入院',()=>{
  for(const dest of ['jail','hospital','clinic'])for(const prev of [0,1,2,3,4,5,6])for(const pass of [true,false]){
    let s=visit('court',r=>{r.players[2].medals={[dest]:prev};r.players[2].pos=11;});
    s=X.act(s,'court:'+dest+':2:'+(dest==='jail'?'indecent':'dizzy'));
    for(const action of ['bet:0','bet:pass','rps:1']){
      assert(!X.options(s).includes('rps:pass'));
      s=X.act(s,action);
    }
    assert(X.options(s).includes('rps:pass'));
    if(!pass){s=X.act(X.act(s,'rps:1'),'rps:1');assert.equal(s.players[2].medals[dest],prev);}
    const copy=structuredClone(s);
    s=X.act(s,pass?'rps:pass':'rps:0');
    const d=s.events.filter(e=>e.k==='detain'), badge=s.events.find(e=>e.k==='badge'&&e.how==='visit');
    assert.equal(d.length,1);
    assert.deepEqual([d[0].from,d[0].t,d[0].escort],[11,at(dest),dest]);
    assert.equal(badge.up,[1,3,5].includes(prev));
    assert.equal(s.events.some(e=>e.k==='rps'),!pass);
    assert.equal(s.players[2].medals[dest],prev+1);
    if(prev%2)assert(X.honor(s.players[2],dest)?.n);
    for(const e of s.events)X.replay(copy,e);
    assert.deepEqual(copy.players[2].medals,s.players[2].medals);
    assert.equal(copy.players[2].pos,at(dest));
  }
});
test('小閑：全載具含工程車和媽祖滑到直路底，只耗一份，停格結算一次',()=>{
  for(const ride of [null,...Object.keys(X.RIDES),'dozer'])for(const target of [11,13,16]){
    const s=base();Object.assign(s.players[0],{pos:10,ride:ride==='dozer'?null:ride,god:god('mazu')});
    s.crush=ride==='dozer';s.drops[11]={k:'bowl',by:1,count:2,n:150};
    const n=ask(s,target),e=n.events.find(x=>x.k==='slide');
    assert.deepEqual([e.path,e.ride,n.players[0].pos],[[12,13,14],ride,14]);
    assert.equal(n.drops[11].count,1);
    assert.equal(n.events.filter(x=>x.why==='bowl').length,1);
    assert.equal(n.events.filter(x=>x.k==='step').length,1);
    const copy=structuredClone(s);for(const x of n.events)X.replay(copy,x);
    assert.equal(copy.players[0].pos,n.players[0].pos);assert.deepEqual(copy.drops,n.drops);
  }
  for(const k of ['cone','pit']){
    const s=base();s.players[0].ride='boar';s.players[0].pos=10;s.drops[11]={k,by:1};
    const n=ask(s,13);assert.deepEqual([n.players[0].pos,n.drops[11],n.players[0].cash],[13,null,2100]);
  }
});
test('全場跟我嗨只拉自由對手，不收路過費；琪琪讓對方緩速並拿免付券',()=>{
  const s=base(['wen','niu','qi','xin']);s.players[0].rage=X.RAGE;
  Object.assign(s.players[1],{pos:at('jail'),stay:{k:'jail',left:1},ride:null});
  s.players[2].pos=9;s.players[3].pos=18;
  s.players[2].allies=['jing'];s.players[2].god=god('wealth');
  const n=X.act(s,'ult:11'),c=n.events.filter(e=>e.k==='crowd');
  assert.equal(n.players[2].pos,10);assert.deepEqual(n.players[2].allies,['jing']);assert.equal(n.players[2].god.k,'wealth');
  assert.deepEqual(c.map(e=>[e.i,e.path.length]),[[2,1],[3,3]]);
  assert.equal(n.players[1].pos,at('jail'));assert(!n.events.some(e=>e.why==='toll'));
  const q=base(['qi','niu','geng','xin']);q.players[0].rage=X.RAGE;
  const b=X.act(q,'ult');assert.equal(b.players[0].free,1);assert(b.players.slice(1).every(p=>p.slow===1));
});
test('小昕：代收期滿才歸還租金，每次換手都與畫面重播一致',()=>{
  for(const duo of [false,true]){
    let s=base(['xin','niu','qi','geng']);
    s.rng=42;s.due=20;s.players[0].rage=X.RAGE;s.players[0].allies=duo?['xin']:[];
    s.lots[21]={owner:1,lv:2,wrap:null};
    s=X.act(s,'ult:21');
    const v=structuredClone(s);
    for(let left=duo?4:3;left>0;left--){
      assert.equal(s.lots[21].wrap.left,left);
      assert.equal(X.toll(s,s.players[2],21).to,0);
      for(let i=0;i<4;i++){
        s.ask={k:'lot',i,fee:300};
        s=X.act(s,'skip');
        for(const e of s.events)X.replay(v,e);
        assert.deepEqual(v.lots[21].wrap,s.lots[21].wrap);
      }
    }
    assert.equal(s.lots[21].wrap,null);
    assert.equal(X.toll(s,s.players[2],21).to,1);
    assert.equal(X.toll(s,s.players[1],21),null);
  }
});
test('小昕：快打優先加蓋、破產模式看租金，避開已代收的房子',()=>{
  const s=base(['xin','niu','qi','geng']);s.players[0].rage=X.RAGE;
  assert.equal(X.cpu(s),'roll');
  s.lots[21]={owner:1,lv:2,wrap:null};
  s.lots[3]={owner:0,lv:1,wrap:null};
  assert.equal(X.cpu(s),'ult:3');
  s.mode='bust';assert.equal(X.cpu(s),'ult:21');
  s.lots[21].wrap={by:0,left:1};assert.equal(X.cpu(s),'ult:3');
  s.lots[3].lv=3;assert.equal(X.cpu(s),'roll');
});
test('小昕：能指定所有有主房；屋主三次扣點，重擲不多扣，售屋不解除，保底一步',()=>{
  const s=base(['xin','ami','qi','niu']);s.players[0].rage=X.RAGE;
  for(const [t,owner,lv] of [[3,0,1],[12,1,1],[21,2,3]])s.lots[t]={owner,lv,wrap:null};
  assert.deepEqual(X.options(s).filter(k=>k.startsWith('ult')),['ult:3','ult:12','ult:21']);
  assert.throws(()=>X.act(s,'ult:4'));
  const self=X.act(s,'ult:3');assert.deepEqual([self.lots[3].lv,self.players[0].film,self.players[0].cash],[3,3,2000]);
  for(const duo of [false,true]){
    s.players[0].allies=duo?['xin']:[];
    let n=X.act(s,'ult:12');assert.equal(n.lots[12].wrap.by,0);assert.equal(n.players[1].film,3);
    n.lots[12]={owner:null,lv:0,wrap:null};
    for(let i=0;i<4;i++){
      n.turn=1;n.ask={k:'turn',i:1};n.rolled=0;n.players[1].pos=9;n.players[1].allies=['ami'];n.players[1].ride=null;n.rng=i===0?1:12345678;
      n=X.act(n,'roll');const e=n.events.find(x=>x.k==='dice');
      assert.equal(e.steps,Math.max(1,e.d[0]-(i<3?1:0)));assert.equal(n.players[1].film,Math.max(0,2-i));
      n=X.act(n,'again');assert.equal(n.players[1].film,Math.max(0,2-i));
      const re=n.events.find(x=>x.k==='dice');assert.equal(re.steps,Math.max(1,re.d[0]-(i<3?1:0)));
    }
  }
});
test('豆花：倒退跨起點滑回只發一份薪水，付不出錢先結算，岔路前煞停',()=>{
  const s=base();s.rng=1;Object.assign(s.players[0],{pos:1,flip:true,ride:null});
  s.drops[M.prev(M.START)]={k:'bowl',by:1};
  const n=X.act(s,'roll');
  assert(n.events.some(e=>e.k==='slide'&&e.path.includes(M.START)));
  assert.equal(n.events.filter(e=>e.why==='salary').length,1);
  const b=base();b.mode='bust';b.players[0].cash=0;b.players[0].pos=9;b.drops[10]={k:'bowl',by:1};
  const out=ask(b,12);assert.equal(out.bust,0);assert.equal(out.ask.k,'crown');
  assert(!out.events.some(e=>e.k==='slide'));
  const f=base();f.players[0].pos=3;f.drops[4]={k:'bowl',by:1};
  assert.equal(ask(f,5).players[0].pos,M.FORK);
});
test('場控不會把兩人的搭檔或神明送上台；病床不拉人，免付券不疊加',()=>{
  const s=base(['wen','niu','geng','kai']);s.players[0].rage=X.RAGE;
  Object.assign(s.players[1],{pos:9,allies:['xian'],god:god('wealth')});
  Object.assign(s.players[2],{pos:13,allies:['jing'],god:god('luck')});
  const n=X.act(s,'ult:11');
  assert.deepEqual(n.players.slice(0,3).map(p=>[p.pos,p.allies,p.god?.k]),[[11,[],undefined],[10,['xian'],'wealth'],[12,['jing'],'luck']]);
  const q=base(['qi','niu','geng','kai']);Object.assign(q.players[0],{rage:X.RAGE,free:1});
  assert.equal(X.act(q,'ult').players[0].free,1);
});
test('法院：九人各九案，原判決與上訴共用指控，彰基和員基不可重複',()=>{
  const fs=require('node:fs'),root=require('node:path').dirname(__dirname)+'/';
  const ui=fs.readFileSync(root+'js/richman/party-ui.js','utf8');
  const cases=ui.slice(ui.indexOf('const COURT_ACTS ='),ui.indexOf('const courtBench ='));
  const frames=ui.slice(ui.indexOf('const sceneFile ='),ui.indexOf('const skid ='));
  const replies=new Set(),clinic=new Set();
  for(const c of ALL){
    const start=visit('court',s=>{s.players[1].c=c;});
    const describe=require('node:vm').runInNewContext(frames+cases+'\ncaseFor',{X,view:start});
    const names=new Set(),pictures=new Set();
    const ids=X.options(start).filter(id=>/^court:(jail|clinic|hospital):1:/.test(id));
    assert.equal(ids.length,9);
    for(const id of ids){
      const s=X.act(start,id),e=s.events.find(e=>e.k==='trial'),act=describe(e);
      assert.deepEqual(act,describe(s.duel.court,s.duel.b),id);
      assert.equal(act.d,X.COURT_CASES[e.cat][e.charge].d);
      assert.ok(act.reply&&act.n&&act.motion,id);
      assert.equal(act.file,'cine/'+(e.dest==='clinic'?'skid':'court')+'-'+c+'.webp');
      assert.equal(act.rows,e.dest==='clinic'?3:4);
      assert.ok(Number.isInteger(act.cell)&&act.cell>=0&&act.cell<act.rows*3,id);
      assert.ok(act.reaction>=6&&act.reaction<12,id);
      assert.ok(fs.existsSync(root+act.file)&&fs.existsSync(root+'bgm/rich/'+act.sound+'.mp3'),id);
      pictures.add(act.file+':'+act.cell);names.add(act.n);replies.add(act.reply);
      if(e.dest==='clinic')clinic.add(act.n);
    }
    assert.equal(names.size,9,c);assert.equal(pictures.size,9,c);
  }
  assert.equal(replies.size,81);assert.equal(clinic.size,27);
});

test('法院：慢押送不擋指控，壞圖可重試，遲到的圖不寫回已離場的畫面',async()=>{
  const ui=require('node:fs').readFileSync(require.resolve('../js/richman/party-ui.js'),'utf8');
  const code=ui.slice(ui.indexOf('const courtBench ='),ui.indexOf('let courtTimer ='));
  const pending=new Map(),nodes=[],player={c:'xian'},urls=[];
  class Image {
    decode(){urls.push(this.src);return new Promise((resolve,reject)=>pending.set(this.src.split('/').pop(),{resolve,reject}));}
  }
  const element=file=>({dataset:{film:file},style:{},isConnected:true,replaceChildren(){},classList:{add(){}}});
  const stage={isConnected:true,style:{setProperty(){}},querySelectorAll:()=>nodes,remove(){this.isConnected=false;for(const el of nodes)el.isConnected=false;}};
  const el={isConnected:true,firstElementChild:stage,classList:{remove(){}}};
  const base='https://game.test/',ctx={Image,URL,document:{baseURI:base},parent:{location:{origin:'https://game.test',href:base}},window:{},
    view:{players:[{c:'ami'},player]},courtFilm:c=>'cine/court-'+c+'.webp',sceneFile:(k,c)=>'cine/'+k+'-'+c+'.webp',
    courtIndex:['ami','xian'],courtCell:()=>'',caseFor:()=>({file:'cine/court-xian.webp',motion:'dizzy'}),$:()=>el,
    wait:async()=>{},hurry:false,judgeArt:()=>'',doll:()=>'',nick:()=>'',sfx(){},POSE:{}};
  const {courtAct,showFilms,loadFilm}=require('node:vm').runInNewContext(code+'\n({courtAct,showFilms,loadFilm})',ctx);
  const turn=courtAct({a:0,b:1,dest:'hospital',charge:'dizzy'});
  await turn;
  assert.match(el.innerHTML,/pt-performance/);assert.match(el.innerHTML,/pt-point/);
  assert.ok(pending.has('escort-xian.webp'));
  const live=element('cine/court-xian.webp'),gone=element('cine/court-xian.webp'),judge=element('art/rich/court-acts.webp');
  nodes.push(live,gone,judge);showFilms(stage);gone.isConnected=false;
  pending.get('court-acts.webp').resolve();pending.get('court-xian.webp').reject();
  await new Promise(setImmediate);
  assert.ok(judge.style.backgroundImage.includes('court-acts'));assert.equal(live.style.backgroundImage,undefined);
  showFilms(stage);pending.get('court-xian.webp').resolve();await new Promise(setImmediate);
  assert.ok(live.style.backgroundImage.includes('court-xian'));assert.equal(gone.style.backgroundImage,undefined);
  assert.equal(urls.filter(x=>x.endsWith('court-xian.webp')).length,2);
  assert.equal(await loadFilm('cine/court-xian.webp'),true);
  ctx.document.baseURI='https://cdn.test/';
  const backup=element('cine/court-ami.webp');
  showFilms({querySelectorAll:()=>[backup]});
  pending.get('court-ami.webp').reject();await new Promise(setImmediate);
  assert.equal(urls.at(-1),base+'cine/court-ami.webp');
  pending.get('court-ami.webp').resolve();await new Promise(setImmediate);
  assert.equal(backup.style.backgroundImage,'url("https://game.test/cine/court-ami.webp")');
});
test('九角一般與組合大招皆保留讀招時間，招式、文字跟著實際搭檔切換',async()=>{
  const ui=require('node:fs').readFileSync(require.resolve('../js/richman/party-ui.js'),'utf8');
  require('../js/kart-powers.js');
  const slice=(a,b)=>ui.slice(ui.indexOf(a),ui.indexOf(b,ui.indexOf(a)));
  const code=slice('const showcase =','let beat =')+slice('async function duo(','const spotOf =')+
    slice('const skillOf =','const powerIcon =')+'({'+slice('async ult(e)','async duel(e)')+'}).ult';
  const noop=()=>'',calls=[],toasts=[],view=X.create(ALL.slice(0,2),5);
  const ult=require('node:vm').runInNewContext(code,{X,Q:window.Q,view,POSE:{},set:noop,hud:noop,body:noop,
    doll:noop,powerIcon:noop,spotlight:noop,sfx:noop,say:noop,rited:()=>true,reel:noop,toast:i=>toasts.push(view.players[i].c),cut:(o,ms)=>calls.push({o,ms})});
  for(const c of ALL)for(const ally of [false,true]){
    const p=view.players[0];p.c=c;p.allies=ally?[c]:[];
    await ult({i:0});assert.equal(calls.length,1);
    const {o,ms}=calls.pop();
    assert.equal(o.text,X.role(p).ult);
    assert.equal(o.title,ally?X.COMBOS[c].n:(X.ROLES[c].power||window.Q.KPOWERS[c]).n);
    assert.ok(ms>=4400&&ms<=5600,c+' '+ms);
  }
  assert.deepEqual(toasts,['niu','niu'],'只有牛牛開大先乾一口，合體時也要');
});

test('選格圖示、座號與提示一致，屋主和代收人分開，零號與空地不混淆',()=>{
  const ui=require('node:fs').readFileSync(require.resolve('../js/richman/party-ui.js'),'utf8');
  const slice=(a,b)=>ui.slice(ui.indexOf(a),ui.indexOf(b,ui.indexOf(a)));
  const view=X.create(ALL.slice(0,4),5),T=M.tiles,aim={at:3,tiles:[3,4]};
  const code=slice('const dropNames =','function stand(')+slice('function landmarks(','function arrangePins(')+
    slice('function brief(','// 選人時')+'({sign,brief,contents})';
  const art=()=>'<img>';
  const {sign,brief,contents}=require('node:vm').runInNewContext(code,{view,aim,T,X,M,ME:0,name:i=>'玩家'+i,flat:a=>a,
    paintOf:()=>'',money:n=>'$'+n,GIFT:'禮',img:art,idol:art,pod:art,folkArt:art,closed:()=> '查封中',reds:()=>[...view.gifts,...view.fakes.map(f=>f.t)]});
  view.roam=[];view.folk=[];view.gods=[];view.gifts=[3,null];view.lots[3]={owner:0,lv:1,wrap:{by:1,left:2}};
  assert.match(sign(3),/<b>1<\/b><span>玩家0/);assert.match(sign(3),/class="gift"/);
  assert.match(brief(3,2),new RegExp('大紅包 .'+X.GIFT+'。玩家0的.+付玩家1 '));
  assert.match(brief(3,1),/玩家0的.+玩家1代收/);
  view.gifts=[4,null];assert.doesNotMatch(sign(3),/class="gift"/);assert.match(sign(4),/class="gift"/);
  view.lots[3]={owner:null,lv:0};assert.doesNotMatch(sign(3),/owned/);
  for(const [k,n] of Object.entries({cone:'路障',mine:'地雷',pit:'坑',bowl:'豆花×2'})){
    view.drops[3]={k,count:k==='bowl'?2:1};assert.equal(contents(3),n);assert.ok(sign(3).includes(n));
  }
  view.drops[3]=null;view.roam=[{t:3,c:'xin'}];assert.match(sign(3),/搭檔球/);
  aim.tiles=[];assert.doesNotMatch(sign(3),/pt-pin/);
});

// ===== 三個景點：甘露泉、雙心池塘、十八層地獄 =====
const site=at, at3=(k,set)=>{const s=base();s.players[0].pos=M.prev(site(k));set?.(s);return ask(s,site(k));};
test('甘露泉：四枚老闆硬幣全部同一面（頭像或名字都算）就抱走獎金池，沒中投 $150 進池',()=>{
  assert.deepEqual(X.COINS,['gordon','eric','mark','daren']);
  const art=JSON.stringify(X.art(ALL));for(const c of X.COINS)assert(art.includes('"coin-'+c+'"')&&art.includes('"coin-'+c+'-b"'),'硬幣圖沒有預載 '+c);
  let wins=0,heads=0,tails=0;const N=4000;
  for(let r=1;r<=N;r++){
    const s=at3('spring',s=>{s.rng=r*7919;s.pot=1230;s.players[0].cash=1000;});assert.deepEqual([s.ask.k,X.options(s)],['spring',['wish']]);
    const n=X.act(s,'wish'),e=n.events.find(x=>x.k==='wish'),same=new Set(e.faces).size===1;
    assert.equal(e.faces.length,4);assert.equal(e.win,same);
    assert.deepEqual([n.pot,n.players[0].cash],same?[0,2230]:[1380,850]);assert.equal(n.ask.k,same?'turn':'spring','中了就換下一個人，沒中先問要不要再擲');
    if(same){wins++;e.faces[0]?heads++:tails++;}
  }
  assert(heads&&tails,'兩種同面都要出現過');assert(Math.abs(wins/N-.125)<.02,'中獎率應該是八分之一，實際 '+wins/N);
  for(let r=1;r<60;r++){const n=X.act(at3('spring',s=>{s.rng=r*7919;s.players[0].cash=40;}),'wish');if(!n.events.find(x=>x.k==='wish').win){assert.deepEqual([n.players[0].cash,n.pot,n.bust],[0,40,null],'錢不夠就捐光，不會破產');return;}}
  assert.fail('六十次都中獎');
});
test('甘露泉加碼：沒中可以再投一次 $150，最多一次，兩次合計約 23.4%',()=>{
  let hits=0,second=0;const N=4000;
  for(let r=1;r<=N;r++){
    let s=X.act(at3('spring',s=>{s.rng=r*7919;s.pot=1230;s.players[0].cash=1000;}),'wish');if(s.ask.k!=='spring'){hits++;continue;}
    assert.deepEqual([s.ask.i,s.ask.again,X.options(s)],[0,true,['wish','enough']]);
    const no=X.act(s,'enough');assert.deepEqual([no.ask.k,no.pot,no.players[0].cash],['turn',1380,850],'不擲就不用再付');
    s=X.act(s,'wish');const e=s.events.find(x=>x.k==='wish');if(e.win){hits++;second++;}
    assert.deepEqual([s.pot,s.players[0].cash,s.ask.k],e.win?[0,2230,'turn']:[1530,700,'turn'],'第二次沒中就結束，不能一直擲');
  }
  assert(second);assert(Math.abs(hits/N-.234)<.025,'兩次合計約 23.4%，實際 '+hits/N);
  const poor=[...Array(60).keys()].map(r=>X.act(at3('spring',s=>{s.rng=(r+1)*7919;s.players[0].cash=299;}),'wish')).find(n=>!n.events.find(x=>x.k==='wish').win);assert(!poor.ask.again,'投完剩不到 $150 就不問');
});
test('八堡圳：前一個人沖到 8+9 把後一個人撞進醫院，水就不再沖他',()=>{
  const s=X.act(visit('canal',s=>{s.players[1].pos=51;s.players[2].pos=46;s.folk=[{k:'punk',t:48}];}),'buy:flood'),q=s.players[2];
  assert(s.events.some(e=>e.k==='race'&&e.to===2),'要真的撞到 2 號');assert.deepEqual([s.players[1].pos,q.stay?.k,M.tiles[q.pos].id],[48,'hospital','clinic']);
});
test('獎金池：罰款會存進去，過路費不會',()=>{
  let s=base();s.players[0].pos=8;s.folk=[{k:'cop',t:11}];s=ask(s,11);const fine=s.events.find(e=>e.k==='pay'&&e.why==='fine');assert.deepEqual([fine.deposit,s.pot],[fine.amt,fine.amt]);
  s=base();s.players[0].pos=8;s.lots[11]={owner:1,lv:1,wrap:null};s=X.act(ask(s,11),'pay');assert(s.events.some(e=>e.why==='toll'));assert.equal(s.pot,0);
});
test('雙心池塘：綁定三回合，租金對半分，一個被炸兩個都送醫',()=>{
  let s=X.act(at3('pond'),'bind:2');assert.deepEqual([s.ask.k,s.turn],['turn',1],'綁完就換下一個人，不會連帶買地或付過路費');
  assert.deepEqual([s.players[0].heart.i,s.players[2].heart.i,s.players[1].heart??null],[2,0,null]);
  const toll=structuredClone(s);toll.turn=1;toll.players[1].pos=8;toll.lots[11]={owner:0,lv:2,wrap:null};
  const before=toll.players.map(p=>p.cash),asked=ask(toll,11),paid=X.act(asked,'pay'),e=paid.events.find(x=>x.why==='shareRent'),rent=paid.events.find(x=>x.why==='toll').amt;
  assert.equal(e.amt,Math.floor(rent/2));assert.deepEqual([paid.players[0].cash-before[0],paid.players[2].cash-before[2]],[rent-e.amt,e.amt]);
  const boom=structuredClone(s);boom.turn=1;Object.assign(boom.players[1],{pos:8,cards:['missile'],ride:null});boom.players[0].pos=30;boom.players[2].pos=45;boom.played=false;boom.ask={i:1,k:'roll'};
  const hurt=X.act(boom,'card:missile:0');assert.deepEqual([0,1,2].map(i=>hurt.players[i].stay?.k??null),['hospital',null,'hospital']);assert(hurt.events.some(x=>x.k==='heartHit'&&x.j===2));
  const later=structuredClone(s);for(let n=0;later.players[0].heart&&n<40;n++)Object.assign(later,X.act(later,X.cpu(later)));
  assert.equal(later.players[2].heart??null,null,'到期兩邊一起解除');assert(later.round<=5,'拖太久才解除');
});
test('十八層地獄：換魂、陰德結算、百鬼夜行三種都轉得到，結果都對',()=>{
  const seen=new Set();
  for(let r=1;r<200&&seen.size<3;r++){
    const s=at3('wheel',s=>{s.rng=r*7919;s.players.forEach((p,i)=>{p.cash=[1000,4000,600,2000][i];p.cards=i?['pit']:[];});});assert.deepEqual(X.options(s),['spin']);
    const was=s.players.map(p=>({c:p.c,cash:p.cash})),n=X.act(s,'spin'),k=n.events.find(e=>e.k==='wheel').result;if(seen.has(k))continue;seen.add(k);
    if(k===0){const j=n.events.find(e=>e.k==='souls').j;assert.deepEqual([n.players[0].c,n.players[0].cash,n.players[j].c,n.players[j].cash],[was[j].c,was[j].cash,was[0].c,was[0].cash]);}
    if(k===1)assert.deepEqual(n.players.map(p=>p.cash),[1000,2000,2600,2000]);
    if(k===2){assert(n.players.every(p=>p.god&&p.god.k!=='poor'),'窮神有自己的行程，不參加');assert.equal(new Set(n.players.map(p=>p.god.k)).size,4);}
    check({...n,roam:n.roam.map((x,i)=>({...x,t:-1-i}))});
  }
  assert.equal(seen.size,3);
});
test('卡片店：一次最多買兩張，手頭不到 $200 每輪可免費挑一件；兩張交換卡都是 $1,000',()=>{
  assert.deepEqual([X.price('exchangeCash'),X.price('exchangeLots')],[1000,1000]);
  let s=base();s.players[0].pos=M.prev(at('cards'));s=ask(s,at('cards'));s.players[0].cash=9000;
  const [a,b,c]=s.ask.goods;s=X.act(s,'buy:'+a);assert.equal(s.ask.k,'spot');s=X.act(s,'buy:'+b);assert.notEqual(s.ask.k,'spot','買完兩張就離開');assert.deepEqual(s.players[0].cards,[a,b]);assert(c);
  s=base();s.players[0].pos=M.prev(at('cards'));s.players[0].cash=100;s=ask(s,at('cards'));assert(s.ask.relief);const g=s.ask.goods[0],n=X.act(s,'buy:'+g);assert.deepEqual([n.players[0].cards,n.players[0].cash],[[g],100]);
});
test('百鬼夜行：八個人都分得到不同的神；纏著人的窮神被嚇跑，回路上繼續找人',()=>{
  for(let r=1;r<200;r++){
    const s=base(ALL.slice(0,8));Object.assign(s,{rng:r*7919,round:4});s.players[0].pos=M.prev(site('wheel'));s.players[3].god=poor();s.players.forEach(p=>{p.medals={hospital:9};});
    const n=X.act(ask(s,site('wheel')),'spin');if(!n.events.some(e=>e.k==='parade'))continue;
    assert.equal(new Set(n.players.map(p=>p.god.k)).size,8);assert(n.players.every(p=>p.god.k!=='poor'));assert(n.hunt,'窮神要回到路上');return;
  }
  assert.fail('沒轉到百鬼夜行');
});

// ===== 積陰德功德箱：芳苑普天宮 =====
const merit=(n,cash=2000)=>s=>{s.players[0].merit=n;s.players[0].cash=cash;};
test('功德箱：路過就停下來問，捐完把剩下的步數走完；停在那格捐完就換下一個人',()=>{
  const t=site('merit');assert.deepEqual([M.tiles[t].kind,X.kind(t+2)],['sight','fate']);const home=M.START;
  let s=base();s.players[0].pos=M.prev(t);s=ask(s,home);
  assert.deepEqual([s.ask.k,s.ask.left,s.players[0].pos,X.options(s)],['merit',M.far(t,home),t,['alms:0','alms:200','alms:400','alms:600']]);
  const paid=X.act(s,'alms:600');assert.deepEqual([paid.players[0].cash,paid.players[0].merit,paid.players[0].pos,paid.pot],[1400+X.SALARY,3,home,0],'香油錢不進獎金池');
  const no=X.act(s,'alms:0');assert.deepEqual([no.players[0].cash,no.players[0].merit,no.players[0].pos],[2000+X.SALARY,0,home]);
  s=at3('merit');assert.deepEqual([s.ask.k,s.ask.left],['merit',undefined]);s=X.act(s,'alms:200');assert.deepEqual([s.ask.k,s.turn,s.players[0].merit],['turn',1,1]);
  assert.deepEqual(X.options(at3('merit',merit(4,450))),['alms:0','alms:200','alms:400'],'只列付得起、裝得下的');
  for(const set of [merit(X.MERITS),merit(0,199)]){const s=base();s.players[0].pos=M.prev(t);set(s);assert.equal(ask(s,home).players[0].pos,home,'滿了或沒錢就直接走過去');}
});
test('神明顯靈：歪神、窮神、野狗、飛彈、送醫、坐牢各花 3 點擋一次，不夠就擋不住',()=>{
  const cases={
    god:(s,p)=>{s.gods=[{k:'jinx',big:true,t:11}];}, poor:(s,p)=>{s.hunt=hunt(11,{to:1,why:'rich'});}, dog:(s,p)=>{s.folk=[{k:'dog',t:11}];p.ride=null;},
    hospital:(s,p)=>{s.drops[11]={k:'mine',by:1};p.ride=null;},
  }, bad=p=>!!(p.stay||p.god);
  for(const [why,set] of Object.entries(cases))for(const n of [3,2]){
    let s=base();s.players[0].pos=8;s.lots[11]={owner:0,lv:3,wrap:null};merit(n)(s);set(s,s.players[0]);s=ask(s,11);
    const e=s.events.filter(x=>x.k==='grace');
    assert.deepEqual([e.map(x=>x.why),s.players[0].merit,bad(s.players[0])],n===3?[[why],0,false]:[[],2,true],why+' '+n+' 點');
    if(why==='poor'&&n===3)assert(s.hunt&&s.hunt.no===0&&s.hunt.to!==0,'窮神改追別人');
    if(why==='god'&&n===3)assert.equal(s.gods.length,0,'被請走的歪神不留在路上');
  }
  const shoot=(c,n,own)=>{const s=base();Object.assign(s.players[1],{pos:11,merit:n,ride:null});s.players[2].pos=11;s.lots[11]={owner:3,lv:2,wrap:null};Object.assign(s.players[0],{pos:own?11:30,cards:[c],merit:own?3:0,ride:null});s.ask={i:0,k:'roll'};s.played=false;return X.act(s,'card:'+c+':1');};
  for(const c of ['missile','nuke']){const s=shoot(c,3);assert.deepEqual([s.events.find(e=>e.k==='grace')?.why,s.events.some(e=>e.k==='blast'),s.players[1].merit,s.players[1].stay,s.players[2].stay,s.lots[11].lv],['blast',false,0,null,null,2],c+' 啞火，旁邊的人和房子也沒事');}
  assert.equal(shoot('missile',2).players[1].stay.k,'hospital');
  const self=shoot('missile',0,true);assert.deepEqual([self.players[0].stay,self.players[0].merit,self.players[1].stay.k],[null,0,'hospital'],'自己的功德只保自己，不會讓自己的飛彈啞火');
  for(const n of [3,2]){let s=base();s.players[1].merit=n;s.players[0].cards=['frame'];s.ask={i:0,k:'roll'};s.played=false;s=X.act(s,'card:frame:1');if(s.ask.k==='nope')s=X.act(s,'take');assert.deepEqual([s.players[1].stay?.k??null,s.players[1].merit],n===3?[null,0]:['jail',2]);}
  let s=base();s.players[1].merit=3;s.players[1].cards=['pardon'];s.players[0].cards=['frame'];s.ask={i:0,k:'roll'};s.played=false;s=X.act(s,'card:frame:1');assert.deepEqual([s.players[1].merit,s.players[1].cards],[3,[]],'免罪卡先擋，功德留著');
});
test('神明顯靈：過路費付不出現金就花 3 點打 1 折，付得出來不動用',()=>{
  const go=(n,cash)=>{let s=base();s.players[0].pos=8;s.lots[11]={owner:1,lv:3,wrap:null};merit(n,cash)(s);s=ask(s,11);assert.equal(s.ask.k,'toll');return [s.ask.fee,X.act(s,'pay')];};
  let [fee,s]=go(3,400);assert(fee>400);const cut=Math.round(fee/100)*10;
  assert.deepEqual([s.players[0].merit,s.players[0].cash,s.players[1].cash],[0,400-cut,2000+cut]);assert.equal(s.events.find(e=>e.k==='grace').full,fee);
  [fee,s]=go(3,9000);assert.deepEqual([s.players[0].merit,s.players[0].cash],[3,9000-fee]);
  [fee,s]=go(2,400);assert.deepEqual([s.players[0].merit,s.players[0].cash],[2,0],'功德不夠就付光');
});
test('雙心池塘連坐：一個住院另一個就跟著去，坐粉紅超跑也一樣，自己炸到自己不算住院次數',()=>{
  const tie=s=>{s.players[0].heart={i:2,anchor:0,until:9};s.players[2].heart={i:0,anchor:0,until:9};s.players[2].pos=40;};
  let s=base();tie(s);s.players[2].ride='pink';s.players[0].ride=null;s.players[0].pos=8;s.drops[11]={k:'mine',by:1};s=ask(s,11);assert.deepEqual([s.players[0].stay?.k,s.players[2].stay?.k],['hospital','hospital']);
  s=base();tie(s);Object.assign(s.players[0],{cards:['missile'],pos:20,ride:null});s.ask={i:0,k:'roll'};s.played=false;s=X.act(s,'card:missile:2');assert.deepEqual([s.players[0].stay?.k,s.players[0].medals?.hospital||0,s.players[2].medals.clinic],['hospital',0,1]);
});
test('神明顯靈的收尾：擋掉死神或定時炸彈照常走這回合，野狗離開地圖，法院費用全免，香油錢一回合只問一次',()=>{
  const mine=(set)=>{const s=base();s.players[3].pos=30;s.turn=3;s.ask={i:3,k:'roll'};set(s,s.players[0]);let n=s;for(let k=0;k<40&&!(n.turn===0&&n.ask);k++)n=X.act(n,X.cpu(n));return n;};
  for(const set of [(s,p)=>{p.god={k:'death',left:0};p.merit=3;},(s,p)=>{p.bomb=1;p.merit=3;p.ride=null;}]){const n=mine(set);assert.deepEqual([n.ask.i,n.ask.k,n.players[0].stay,n.players[0].merit],[0,'turn',null,0]);}
  let s=base();s.players[0].pos=8;s.players[0].merit=3;s.players[0].ride=null;s.folk=[{k:'dog',t:11}];s.lots[11]={owner:0,lv:3,wrap:null};const was=structuredClone(s),n=ask(s,11);
  assert.equal(n.folk.some(x=>x.k==='dog'),false);const v=structuredClone(was);v.events=[];n.events.forEach(e=>X.replay(v,e));assert.equal(v.folk.some(x=>x.k==='dog'),false,'重播時狗也要離開');
  s=base();s.players[0].pos=M.prev(site('merit'));s=ask(s,at('arena'));assert.equal(s.ask.k,'merit');s=X.act(s,'alms:0');s.players[0].pos=site('merit');assert.equal(s.prayed,true);
  // 媽祖把地雷彈回去，炸到埋的人，紅線另一頭也跟著住院
  s=base();s.players[0].pos=8;s.players[0].god={k:'mazu',left:3};s.players[0].ride=null;s.players[1].pos=30;s.players[1].ride=null;s.players[2].pos=40;s.players[2].ride='pink';s.players[1].heart={i:2,anchor:1,until:9};s.players[2].heart={i:1,anchor:1,until:9};s.drops[11]={k:'mine',by:1};s=ask(s,11);
  assert.deepEqual([s.players[1].stay?.k,s.players[2].stay?.k],['hospital','hospital']);
});

// 以後加建築：先在 party-map.js 給它自己的一格和一塊空地，這項過了才算放好
test('地圖：每棟建築一格一塊地，不壓到道路、別棟建築和風景，也不會離別人的格子比較近',()=>{
  const wide={hq:304,buddha:304,lighthouse:216},cell=768,box=(n,p,w,o)=>({n,p,h:w/cell,...o});   // 畫面上寬 768 px 是兩格地，h 是半邊有幾格
  const all=[...M.roads.map(r=>box('路 '+r.at,r.at,.3*cell,{road:true})),
    ...M.tiles.flatMap((x,t)=>x.art?[box(x.name,M.plot[t],(x.kind==='lot'?200:wide[x.art]||272)*.9)]:[]),
    ...M.land.filter(l=>!['bridge','arches','hill'].includes(l[0])).map(([n,p,w])=>box(n+' '+p,p,Math.abs(w)*.95))];
  const deep=(a,b)=>Math.min(...[0,1].map(k=>a.h+b.h-Math.abs(a.p[k]-b.p[k])));
  assert.deepEqual(all.flatMap((a,i)=>all.slice(i+1).filter(b=>!(a.road&&b.road)&&deep(a,b)>.04).map(b=>a.n+' 壓到 '+b.n)),[]);
  M.tiles.forEach((x,t)=>{if(!x.art)return;const d=M.at.map(p=>Math.hypot(p[0]-M.plot[t][0],p[1]-M.plot[t][1]));assert.equal(d.indexOf(Math.min(...d)),t,x.name+' 要離自己那格最近');});
  assert.equal(new Set(M.at.map(String)).size,M.tiles.length,'兩格不能疊在一起');
});
test('大富翁：牛牛大招先自己喝再抓人灌酒，收費不變；搭檔牛牛照樣揮拳',()=>{
  const fs=require('node:fs'),root=require('node:path').join(__dirname,'..')+'/',ui=fs.readFileSync(root+'js/richman/party-ui.js','utf8').replace(/\r/g,''),fn=n=>ui.slice(ui.indexOf('async function '+n+'('),ui.indexOf('\n  }',ui.indexOf('async function '+n+'(')));
  assert.match(fn('crash'),/if \(ult\) return scene\(e\.i, t, ts => pour\(e, ts\)\)/);assert.match(fn('crash'),/slug\(/,'搭檔牛牛照樣揮拳');
  const s=base(['niu','jing','qi','geng']);s.players[0].rage=X.RAGE;s.players[0].pos=9;s.players[1].pos=M.next(M.next(9,0),0);s.players[2].pos=M.next(M.next(M.next(M.FORK,1),1),1);s.players[3].stay={k:'jail',left:2};s.players[3].pos=M.next(9,0);
  // 選北圈或南圈：沿路每個人灌一次，關著的不算，跑完回到原位照常擲骰；路上的東西都不碰
  s.drops[M.next(9,0)]={k:'mine',by:1};const had=s.players[1].cash,mad=s.players[1].rage,here=s.players[0].pos;for(const [w,who] of [[0,[1]],[1,[2]]]){
    const v=X.act(s,'ult:'+w),es=v.events.filter(x=>x.why==='ram');assert.deepEqual(es.map(e=>[e.i,e.to,e.amt]).sort(),who.map(i=>[i,0,350]));assert.deepEqual([v.players[0].pos,v.ask.k,v.ask.i,v.players[who.at(-1)].cash,v.players[who.at(-1)].rage,v.drops[M.next(9,0)].k],[here,'turn',0,had-350,mad+1,'mine']);
    const run=v.events.filter(x=>x.k==='lap').flatMap(x=>x.path);assert(run.every((t,k)=>M.far(k?run[k-1]:here,t)===1),'一格一格跑');assert.equal(run.at(-1),here);}
  assert.match(X.ROLES.niu.ult,/先乾一口.*灌酒.*\$350/);
  const all=X.art(ALL).rest;for(const n of ['fx-bottle','gag-booze-niu',...ALL.filter(c=>c!=='niu').map(c=>'gag-pour-'+c)]){assert(all.includes(n),n);assert(fs.existsSync(root+'art/rich/'+n+'.webp'),'缺圖 '+n);}
  assert(!X.art(['ami','geng','wen','xin']).rest.some(n=>/pour|booze|bottle/.test(n)),'場上沒有牛牛就不用下載');
});

// 載具店、坐騎店、功德箱、紅線（1230d）。echo：照著 events 重播，結果要跟真的一樣
const echo=(was,n)=>{const v=structuredClone(was);v.events=[];n.events.forEach(e=>X.replay(v,e));const f=z=>[z.alms,z.drops,z.players.map(p=>[p.cash,p.pos,p.ride,p.lame,p.merit,p.gave,p.stay,p.god?.k??null])];assert.deepEqual(f(v),f(n));return n;};
const rolled=n=>n.events.find(e=>e.k==='dice').d.length;
const quit=s=>s.ask.k==='spot'?X.act(s,'leave'):s;   // 坐騎和整人的可以各買一樣，買完一樣還在店裡
test('載具店：輪胎放風少一顆骰子，路過載具店就換好；換坐騎或住院也算修好',()=>{
  const shop=visit('garage',s=>{s.players[0].ride=null;}), n=quit(echo(shop,X.act(shop,'buy:flat:1')));
  assert.deepEqual([n.players[1].lame,n.players[0].cash],[true,shop.players[0].cash-X.HIRES.flat.fee]);
  assert.equal(rolled(X.act(n,'roll')),X.RIDES.scooter.dice-1);
  n.players[1].pos=at('hq');const past=echo(n,ask(n,at('xihu')));assert.deepEqual([past.players[1].lame,past.events.filter(e=>e.k==='lame').length],[false,1],'路過就修');
  n.players[1].pos=at('arena');const far=ask(n,at('garage'));assert.equal(far.players[1].lame,false);
  const s=base();s.players[0].lame=true;Object.assign(s.players[0],{pos:M.prev(at('hospital')),ride:'car'});assert.equal(ask(s,at('hospital')).players[0].lame,true,'輪胎不歸醫院管');
});
test('載具店：轎班餐加料只對粉紅超跑，停在彰基或員基打針才好，路過載具店沒用',()=>{
  const shop=visit('garage',s=>{s.players[0].ride=null;s.players[1].ride='pink';}), n=quit(echo(shop,X.act(shop,'buy:spike:1')));assert.equal(n.players[1].lame,true);
  assert.equal(rolled(X.act(n,'roll')),X.RIDES.pink.dice-1);
  n.players[1].pos=at('hq');assert.equal(ask(n,at('xihu')).players[1].lame,true);
  for(const h of ['hospital','clinic']){const v=structuredClone(n);v.players[1].pos=M.prev(at(h));assert.equal(ask(v,at(h)).players[1].lame,false,h);}
});
const lay=(k,ride,from,t,set)=>{const s=base();Object.assign(s.players[0],{ride,pos:from});s.drops[t]={k,by:1};s.ask={i:0,k:'turn'};set?.(s);return s;};
test('坐騎店的肉：騎野豬在前面十二格內擲骰，不管幾點都衝過去；自己放的一樣中招，太遠、騎別的沒事',()=>{
  const t=at('hemei'), near=M.prev(M.prev(M.prev(at('market')))), ride=(k,set,from=near)=>{const s=lay('meat',k,from,t,set);return echo(s,X.act(s,'roll'));};
  let n=ride('boar');assert.deepEqual([n.players[0].pos,n.players[0].ride,n.drops[t]],[t,'boar',null]);assert(n.events.some(e=>e.k==='rush'&&e.t===t)&&n.events.some(e=>e.k==='lure'&&e.what==='meat'));
  n=ride('boar',s=>{s.drops[t].by=0;});assert.deepEqual([n.players[0].pos,n.players[0].rage],[t,0],'自己的肉自己追，不算被整');
  for(const [k,set,from] of [['car'],['boar',s=>{s.players[0].god={k:'mazu',left:3};}],['boar',null,at('hq')]])assert(!ride(k,set,from).events.some(e=>e.k==='rush'),k);
});
test('坐騎店的魚丸：貢丸走到前後六格內就私奔，人用走的走完；農夫：飛碟經過就停，被抓去二林監獄',()=>{
  const t=at('hemei'), from=at('wheel');let s=lay('fish','ball',from,t), n=echo(s,ask(s,at('market')));
  assert.deepEqual([n.players[0].ride,n.drops[t],n.players[0].pos],[null,null,at('market')]);assert.equal(n.events.filter(e=>e.k==='lure').length,1);
  s=lay('fish','car',from,t);assert.equal(ask(s,at('market')).players[0].ride,'car');
  const f=at('card')<0?M.next(from):M.next(from,0);s=lay('farmer','ufo',from,at('market'));n=echo(s,ask(s,t));
  assert.deepEqual([n.players[0].stay?.k,n.players[0].ride,n.drops[at('market')],M.tiles[n.players[0].pos].id],['jail',null,null,'jail']);
  s=lay('farmer','ufo',from,at('market'),s=>{s.players[0].god={k:'mazu',left:3};});n=ask(s,t);assert.deepEqual([n.players[0].stay,n.players[0].ride],[null,'ufo'],'媽祖保佑，飛碟沒看到農夫');
  // 誘餌只能放在沒東西也沒人的空格
  s=visit('stable',s=>{s.players[0].ride=null;});const put=X.options(s).filter(o=>o.startsWith('buy:meat:')).map(o=>+o.split(':')[2]);assert(put.length>20&&put.every(t=>!s.drops[t]&&!s.players.some(p=>p.pos===t)));
  n=echo(s,X.act(s,'buy:meat:'+put[0]));assert.deepEqual(n.drops[put[0]],{k:'meat',by:0});
});
test('功德箱：全場捐滿第一階段捐過的人功德加一，滿第二階段建醮，最多的請到媽祖、沒捐的被歪神纏上',()=>{
  const go=(alms,gave,amt)=>{const s=at3('merit',s=>{s.alms=alms;gave.forEach((g,i)=>{s.players[i].gave=g;});});return [s,echo(s,X.act(s,'alms:'+amt))];};
  let [s,n]=go(800,[0,800,0,0],200);assert.deepEqual([n.alms,X.altar(n),n.players.map(p=>p.merit)],[1000,1,[2,1,0,0]]);assert.equal(n.events.filter(e=>e.k==='temple').length,1);
  [s,n]=go(1400,[200,600,0,0],600);assert.deepEqual([X.altar(n),n.players[0].god?.k],[2,'mazu']);assert.equal(n.players[1].god,null);
  const bad=n.players.slice(2).map(p=>p.god?.k);assert(bad.includes('jinx')&&bad.every(k=>X.GODS[k].bad)&&new Set(bad).size===2,bad.join());
  [s,n]=go(1800,[0,1800,0,0],600);assert.deepEqual(n.events.filter(e=>e.k==='temple').map(e=>e.n),[2],'第一段早就辦過，只辦第二段');
  [s,n]=go(2000,[0,2000,0,0],200);assert(!n.events.some(e=>e.k==='temple'),'只辦一次');
});
test('雙心池塘：要付的過路費另一頭也出一半，出不起就出身上有的，付給另一頭自己不算',()=>{
  const due=(owner,cash)=>{const s=base();s.players[1].heart={i:2,anchor:1,until:9};s.players[2].heart={i:1,anchor:1,until:9};s.players[2].cash=cash;s.turn=1;s.ask={i:1,k:'turn'};s.players[1].pos=8;s.lots[11]={owner,lv:2,wrap:null};const a=ask(s,11);return [a,echo(a,X.act(a,'pay'))];};
  let [a,n]=due(0,2000), rent=n.events.find(e=>e.why==='toll').amt, half=Math.floor(rent/2);
  assert.deepEqual([0,1,2].map(i=>n.players[i].cash-a.players[i].cash),[rent,half-rent,-half]);
  [a,n]=due(0,10);assert.equal(n.events.find(e=>e.why==='shareToll').amt,10);assert.equal(n.players[2].cash,0);
  [a,n]=due(2,2000);assert(!n.events.some(e=>e.why==='shareToll'));
});

test('中途加入：從起點出發、本錢等於最後一名、兩張卡，下一輪才輪到；畫面重播跟規則算的一樣',()=>{
  let s=X.create(ALL.slice(0,4),4242);const to=r=>{while(s.round<r&&!['crown','over'].includes(s.ask.k))s=X.act(s,X.cpu(s));};to(4);
  while(['bet','rps'].includes(s.ask.k))s=X.act(s,X.cpu(s));
  const c=X.guests(s)[0],low=X.stake(s),was=structuredClone(s),v=structuredClone(s),turn=s.turn;
  assert.equal(X.guests(s).length,ALL.length-4);assert(X.can(s,'join:'+c));assert(!X.can(s,'join:'+s.players[0].c),'場上已經有的角色不行');assert(!X.options(s).some(o=>o.startsWith('join:')),'不是任何人的選項');
  s=X.act(s,'join:'+c);const p=s.players[4];
  assert.deepEqual(was.ask,s.ask,'原本等誰還是等誰');assert.equal(p.cash,low);assert(low>=1000);assert.equal(p.cards.length,2);assert.equal(p.c,c);assert.equal(p.pos,X.START??p.pos);
  for(const e of s.events)X.replay(v,e);assert.deepEqual(v.players,s.players,'畫面上的人');
  const played=[];while(s.round===4){s=X.act(s,X.cpu(s));if(!played.includes(s.turn)&&s.round===4)played.push(s.turn);}
  assert(!played.includes(4),'這一輪還沒輪到他：'+played);while(s.round===5&&s.ask.k!=='crown'){if(!played.includes(s.turn))played.push(s.turn);s=X.act(s,X.cpu(s));}assert(played.includes(4),'下一輪輪到他');
  assert(turn<4);
});
test('中途加入：最多八個人，限輪快打最後三輪、猜拳、頒獎時不收新角色；倒帶以後人還在',()=>{
  let s=X.create(ALL.slice(0,4),77);for(let k=0;k<4;k++)s=X.act(s,'join:'+X.guests(s)[0]);assert.equal(s.players.length,8);assert.deepEqual(X.guests(s),[]);
  assert.equal(s.now.players.length,8);
  const q=X.create(ALL.slice(0,4),9);q.round=12;assert(X.guests(q).length);q.round=13;assert.deepEqual(X.guests(q),[]);q.mode='yield';q.last=null;assert(X.guests(q).length,'不限輪數的都能進');
  for(const k of ['bet','rps','crown','over'])assert.deepEqual(X.guests({...q,ask:{k}}),[],k);
  let t=X.create(ALL.slice(0,4),5);while(!t.past)t=X.act(t,X.cpu(t));while(['bet','rps'].includes(t.ask.k))t=X.act(t,X.cpu(t));t=X.act(t,'join:'+X.guests(t)[0]);
  t.ask={i:t.turn,k:'roll'};t.players[t.turn].cards=['rewind'];t.played=false;const n=X.act(t,'card:rewind');assert.equal(n.players.length,5);
  let m=X.open(ALL.slice(0,4),6);m=X.act(m,'join:'+X.guests(m)[0]);assert.equal(m.players[4].late,undefined,'還在挑玩法就來的，第一輪就能玩');
});
test('中途加入：各種玩法從頭打到尾都不會卡住，每個人都有輪到',()=>{
  for(const mode of Object.keys(X.MODES))for(const seed of [3,8,21]){
    let s=X.create(ALL.slice(0,4),seed*7919,mode),n=0;const seen=new Set();
    while(s.ask.k!=='crown'){if(++n%37===0){const g=X.guests(s);if(g.length)s=X.act(s,'join:'+g[n%g.length]);}s=X.act(s,s.round>8&&X.can(s,'bell')?'bell':X.cpu(s));for(const e of s.events)if(e.k==='turn')seen.add(e.i);check(s);assert(n<40000,mode);}
    assert(s.players.every(p=>seen.has(p.i)||p.late>=s.round-1),mode+' 有人沒輪到');assert.equal(X.board(s).length,s.players.length);
  }
});

test('大富翁：自己放的坑、豆花、路障、地雷，自己踩到一樣中招；錢進獎金池，不會越賠越賺，也不加怒氣',()=>{
  for(const [k,set] of [['pit'],['bowl'],['cone'],['mine']]){
    const s=base();Object.assign(s.players[0],{pos:8,ride:null,god:null});s.drops[10]={k,by:0,...(k==='bowl'?{count:1}:{})};s.lots[11]={owner:null,lv:0,wrap:null};const was=s.players[0].cash,n=echo(s,ask(s,11));
    assert.equal(n.events.find(e=>e.k==='trap').by,0,k);assert.equal(n.players[0].rage,s.players[0].rage,k+' 自己害自己不加怒氣');assert(!n.drops[10],k);
    const paid=was-n.players[0].cash;assert.equal(n.pot,s.pot+paid,k+' 賠的錢進獎金池');assert.equal(paid>0,k==='pit'||k==='bowl',k);
    if(k==='cone')assert.equal(n.players[0].pos,10);if(k==='mine')assert.equal(n.players[0].stay?.k,'hospital');
  }
  const s=base();Object.assign(s.players[0],{pos:20,cards:['cone'],ride:null});s.played=false;s.drops.fill(null);const at=X.options(s).filter(id=>id.startsWith('card:cone:')).map(id=>+id.split(':')[2]);
  assert(at.some(t=>M.ahead(20,t)<=6)&&at.some(t=>M.ahead(t,20)<=6),'前後都能放');
});
test('雙心池塘：賺錢、賠錢、坐牢都同步；自己花的錢不算；兩個人之間付錢不會繞圈圈',()=>{
  const tie=()=>{const s=base();s.players[0].heart={i:2,anchor:0,until:9};s.players[2].heart={i:0,anchor:0,until:9};s.players.forEach(p=>{p.cash=5000;p.ride=null;});return s;}, cash=s=>s.players.map(p=>p.cash);
  let s=tie();s.players[0].pos=M.prev(M.START);let n=echo(s,ask(s,M.next(M.START)));const got=n.events.filter(e=>e.k==='gain'&&e.i===0).reduce((a,e)=>a+e.amt,0);assert(got>=X.SALARY);
  assert.equal(n.events.filter(e=>e.why==='shareRent').reduce((a,e)=>a+e.amt,0)>=Math.floor(X.SALARY/2),true,'薪水也分一半');
  s=tie();s.players[0].pos=8;s.drops[10]={k:'pit',by:1};n=echo(s,ask(s,12));assert.equal(n.events.find(e=>e.why==='shareToll').i,2);assert.equal(n.events.find(e=>e.why==='shareToll').amt,150);assert.equal(cash(n)[1],5300);
  s=tie();s.lots[11]={owner:2,lv:2,wrap:null};s.players[0].pos=8;n=X.act(ask(s,11),'pay');assert.equal(n.events.filter(e=>e.why==='shareToll').length,0,'付給另一頭，不用他再幫忙出');assert.equal(n.events.filter(e=>e.why==='shareRent').length,1);
  const shop=visit('garage',s=>{Object.assign(s,{});s.players[0].ride=null;s.players[0].cash=5000;s.players[0].heart={i:2,anchor:0,until:9};s.players[2].heart={i:0,anchor:0,until:9};});n=X.act(shop,'buy:car');assert(!n.events.some(e=>/^share/.test(e.why)),'買車自己付');
  // 坐牢一起去；另一頭有免罪卡就擋得住
  for(const card of [false,true]){s=tie();s.turn=1;s.ask={i:1,k:'roll'};s.players[1].cards=['frame'];s.players[2].cards=card?['pardon']:[];s.players[0].cards=[];s.played=false;const id=X.options(s).find(id=>id==='card:frame:0');assert(id);n=echo(s,X.act(s,id));
    assert.equal(n.players[0].stay?.k,'jail');assert.equal(n.players[2].stay?.k,card?undefined:'jail');assert.equal(n.events.find(e=>e.k==='heartHit').where,'jail');}
});
test('大富翁：每一張機會、命運都抽得出來，用的圖都在，演完畫面跟規則一樣；兩種各二十五張以上',()=>{
  const fs=require('node:fs'),dir=require('node:path').join(__dirname,'../art/rich/');
  for(const type of ['chance','fate']){assert(X.EVENTS[type].length>=25);assert.equal(new Set(X.EVENTS[type].map(e=>e[0])).size,X.EVENTS[type].length);
    X.EVENTS[type].forEach(([n],k)=>{assert(fs.existsSync(dir+X.evArt(type,k)+'.webp'),n+' 沒有圖');
      for(let seed=1;seed<=4;seed++){let s=X.create(['geng','niu','xin','qi'],seed*31);for(let i=0;i<seed*30&&s.ask.k!=='over';i++)s=X.act(s,X.cpu(s));if(s.ask.k==='over')continue;
        const i=s.turn;s.players[i].stay=null;s.ask={i,k:'pick',type,two:[k,(k+1)%X.EVENTS[type].length]};s.browse=null;const r=echo(s,X.act(s,'pick:0'));assert(r.events.some(e=>e.k==='event'&&e.n===n),n);assert(r.players.every(p=>p.cash>=0&&Number.isFinite(p.cash)),n);}});}
});
test('大富翁：靖雯代收的那一輪，猜拳贏她不能拿走別人的房子，請客卡也不能叫地主付自己的地',()=>{
  const j=base(['jing','niu','geng','qi']);j.players[0].rage=X.RAGE;let v=X.act(j,'ult');v.lots[11]={owner:2,lv:2,wrap:null};v.turn=1;v.ask={i:1,k:'roll'};Object.assign(v.players[1],{pos:9,ride:null});
  v=ask(v,11);v.players[1].cards=['treat'];assert.equal(v.ask.to,0);assert.deepEqual(X.options(v).filter(x=>x.startsWith('treat:')),['treat:3']);
  const cash=v.players[1].cash;v=X.act(v,'duel');while(v.ask.k==='bet')v=X.act(v,'bet:pass');v=X.act(X.act(v,'rps:1'),'rps:0');
  assert.equal(v.ask.k,'prank');assert.equal(v.lots[11].owner,2);assert.equal(v.players[1].cash,cash);
});
test('大富翁：大福神擋得住新的壞事卡，導航一定載到有東西的格子',()=>{
  const run=(type,name,set)=>{const s=base();s.events=[];set(s);X.EVENTS[type].find(e=>e[0]===name)[2](s,s.players[0]);return s;}, luck=s=>{Object.assign(s.players[0],{god:{k:'luck',big:true,left:3},ride:'pink'});s.lots[3]={owner:0,lv:3,wrap:null};s.lots[11]={owner:1,lv:3,wrap:null};};
  assert.equal(run('chance','紅線停車',luck).players[0].ride,'pink');assert.equal(run('chance','違建檢舉',luck).lots[3].lv,3);
  const s=run('fate','消防安檢',luck);assert(!(s.lots[3].shut>=s.round));assert(s.lots[11].shut>=s.round);
  const nav=run('chance','導航亂報路',s=>{s.gods=[];s.folk=[];s.roam=[{c:'kai',t:20}];s.players[0].allies=[];});assert.equal(nav.players[0].pos,20);assert(nav.events.some(e=>e.k==='ally'&&e.i===0));
});
test('大富翁：綁紅線的兩個人一起被炸，兩個都算一次住院',()=>{
  const s=base();s.players[0].heart={i:1,anchor:0,until:9};s.players[1].heart={i:0,anchor:0,until:9};s.players.forEach(p=>{p.god=null;p.medals={};p.merit=0;p.cards=[];p.pos=30;});s.players[0].pos=s.players[1].pos=11;s.lots[11]={owner:3,lv:1,wrap:null};s.turn=2;s.players[2].cards=['missile'];s.players[2].pos=9;s.ask={i:2,k:'turn'};
  const v=X.act(s,'card:missile:0');
  assert(v.players[0].stay&&v.players[1].stay);const n=i=>Object.values(v.players[i].medals).filter(Number.isInteger).reduce((a,b)=>a+b,0);assert(n(0)>=1&&n(1)>=1,JSON.stringify(v.players.map(p=>p.medals)));
  // 一個有功德：擋一次就夠，不會被紅線再拖一次
  const w=structuredClone(s);w.turn=0;w.ask={i:0,k:'roll'};w.players[0].pos=9;w.players[1].merit=X.GRACE*2;w.drops[11]={k:'mine',by:3};const z=ask(w,11);assert.deepEqual([!!z.players[0].stay,!!z.players[1].stay,z.players[1].merit],[true,false,X.GRACE]);
});
test('分隊對抗：分隊要平均；隊友不收錢、招式選不到，停在隊友的地可以出錢加蓋',()=>{
  assert(!X.options(X.open(ALL.slice(0,3),5)).some(id=>id.startsWith('mode:team')),'三個人不能分隊');
  const o=X.open(ALL.slice(0,5),5),ids=X.options(o).filter(id=>id.startsWith('mode:team'));assert.equal(ids.length,20);assert(ids.every(id=>[2,3].includes([...id.split(':')[2]].filter(c=>c==='1').length)));assert.throws(()=>X.act(o,'mode:team:00001'));
  const m=X.act(o,'mode:team:01101'),w=structuredClone(o);for(const e of m.events)X.replay(w,e);assert.deepEqual(m.players.map(p=>p.team),[0,1,1,0,1]);assert.deepEqual(w.players.map(p=>p.team),[0,1,1,0,1]);assert.equal(m.last,12);
  const s=base(ALL.slice(0,4));s.mode='team';s.last=15;s.players.forEach((p,k)=>{p.team=k%2;p.cash=2000;p.pos=30+k;p.cards=[];});s.lots[11]={owner:2,lv:1,wrap:null};s.lots[12]={owner:1,lv:2,wrap:null};
  assert.deepEqual(X.foes(s,0).map(p=>p.i),[1,3]);assert.equal(X.toll(s,s.players[0],11),null);assert.equal(X.toll(s,s.players[0],12).to,1);assert.equal(X.toll(s,s.players[1],11).to,2);
  s.stamp=2;assert.equal(X.toll(s,s.players[0],12),null,'靖雯是隊友，全場都不用付');s.stamp=null;
  s.players[0].cards=['steal','wreck','switch','nuke'];s.players[2].cards=['dress'];assert(!X.options(s).some(id=>/^card:(steal|wreck|switch|nuke):2/.test(id)),'選得到隊友');
  s.ask={i:0,k:'lot',t:11,lv:1,fee:X.cost(11,1)};s.players[0].pos=11;const n=X.act(s,'build'),v=structuredClone(s);for(const e of n.events)X.replay(v,e);
  assert.deepEqual([n.lots[11].owner,n.lots[11].lv,n.players[0].cash,n.players[2].cash],[2,2,2000-X.cost(11,1),2000]);assert.deepEqual([v.lots[11].lv,v.players[0].cash,v.players[2].cash],[2,2000-X.cost(11,1),2000]);
});
test('分隊對抗：比平均，贏的那隊全部排前面；中途加入補人少或比較窮的那隊',()=>{
  const s=X.act(X.open(ALL.slice(0,5),5),'mode:team:00011');[9000,100,200,4000,4100].forEach((n,k)=>{s.players[k].cash=n;});
  assert.deepEqual(X.sides(s),[3100,4050]);assert.deepEqual(X.board(s).map(r=>r.i),[4,3,0,2,1],'最有錢的人在輸的那隊，也排後面');assert.equal(X.rank(s)[0].i,0,'遊戲中的首富只看個人');
  let n=X.act(s,'join:'+X.guests(s)[0]);assert.equal(n.players[5].team,1,'補到人少的');const v=structuredClone(s);for(const e of n.events)X.replay(v,e);assert.equal(v.players[5].team,1);
  const poor=X.sides(n);n=X.act(n,'join:'+X.guests(n)[0]);assert.equal(n.players[6].team,+(poor[0]>poor[1]),'一樣多就補比較窮的');
});
test('時光倒流：第 2 輪倒回去，隊伍和開局現金都要在',()=>{
  for(const [id,cash,team] of [['mode:team:0110',2000,[0,1,1,0]],['mode:goal',3000,[null,null,null,null]]]){
    let s=X.act(X.open(ALL.slice(0,4),5),id);while(s.round<2)s=X.act(s,X.cpu(s));
    assert.deepEqual(s.past.players.map(p=>p.team),team);assert(s.past.players.every(p=>p.cash===cash),id);
  }
});
test('分隊對抗：隊友的房子被對手包膜，要付錢，但占不走也搶不走',()=>{
  for(const god of [null,{k:'earth',left:2}]){
    const s=base(ALL.slice(0,4));s.mode='team';s.last=15;s.players.forEach((p,k)=>{p.team=k%2;p.cash=3000;p.cards=[];p.pos=30+k;});s.players[0].pos=11;s.players[0].god=god;s.lots[11]={owner:2,lv:2,wrap:{by:1,left:2}};
    const due=X.toll(s,s.players[0],11);assert.equal(due.to,1);s.ask={i:0,k:'toll',t:11,...due};
    for(let seed=1;seed<60;seed++){let n=structuredClone(s);n.rng=seed;n=X.act(n,'duel');for(let k=0;k<20&&n.duel;k++)n=X.act(n,X.cpu(n));assert.equal(n.lots[11].owner,2);assert.notEqual(n.ask.k,'greed');}
  }
});

test('扇形車庫和高鐵站也賣車，買完還能用原本的功能',()=>{
  let s=visit('depot',s=>{s.players[0].ride=null;s.players[0].cash=5000;s.players[1].pos=at('hemei');});
  assert.deepEqual(X.options(s).filter(o=>!o.startsWith('buy:turn')),['leave','buy:scooter','buy:car']);
  s=X.act(s,'buy:car');assert.equal(s.players[0].ride,'car');assert.equal(s.ask.id,'depot');assert(!X.options(s).includes('buy:scooter'));
  s=X.act(s,'buy:turn:1');assert.equal(s.players[1].pos,M.twin(at('hemei')));assert.equal(s.turn,1,'兩樣都做完就輪下一個人');
  s=visit('hsr',s=>{s.players[0].ride=null;s.players[0].cash=5000;});
  assert.deepEqual(X.options(s).filter(o=>!o.startsWith('buy:ticket')),['leave','buy:boar','buy:ball']);
  s=X.act(X.act(s,'buy:boar'),'buy:ticket:20');assert.deepEqual([s.players[0].ride,s.players[0].pos],['boar',20]);
  for(const id of ['ufo','pink'])assert.equal(X.RIDES[id].at.length,1);
});
// 群魔亂舞：座號 bad 已經露餡（id 是變成哪一種），輪到第一個壞人，其他人站到不同的空格去
const evilGame=(n,bad,ids,seed=5)=>{const s=X.act(X.open(ALL.slice(0,n),seed),'mode:evil');s.gods=[];s.folk=[];s.roam=[];s.gifts=[];s.drops.fill(null);s.wolf.who.forEach((w,i)=>{w.r=bad.includes(i)?'bad':'folk';w.rec=false;});s.players.forEach((p,i)=>{const k=bad.indexOf(i);p.evil=k<0?null:{id:ids[k],gang:[],hold:null,slam:true};p.cash=k<0?2000:0;p.pos=LOTS[i*3];p.god=null;p.merit=0;p.cards=k<0?['cone','mine']:[];});s.turn=bad[0];s.ask={i:bad[0],k:'evil',n:2};s.events=[];return s;};
// 大家都還沒露餡：roles 照座號排，例如 'bad cop folk folk'；round 是第幾輪，輪到 turn
const wolves=(roles,{round=5,turn=0,ask}={})=>{const r=roles.split(' '),s=evilGame(r.length,[0],['imp']);s.players.forEach((p,i)=>{p.evil=null;p.cash=2000;p.cards=['cone','mine'];Object.assign(s.wolf.who[i],{r:r[i],rec:r[i]==='jester',left:r[i]==='cop'?X.checks(r.length):r[i]==='pap'?X.PAYS.tails:0});});s.round=round;s.turn=turn;s.ask=ask?{i:0,k:ask}:{i:turn,k:'turn'};return s;};
// 天黑（或投票）：照座號一個一個選，沒寫的就不動
const night=(s,...picks)=>{s.ask={i:0,k:'dark'};s.wolf.picks={};for(const i of X.pending(s)){assert.equal(s.ask.i,i);s=mirrored(s,X.act(s,'dark:'+(picks[i]||'rest')));}return s;};
const jury=(s,...x)=>{for(const i of X.pending(s))s=mirrored(s,X.act(s,'jury:'+x[i]));return s;};
const court=(s,j,...x)=>{s=mirrored(s,X.act(s,'sue:'+j+':0'));assert.deepEqual([s.ask.k,s.ask.i],['plea',j]);s=mirrored(s,X.act(s,'plea:mum'));return jury(s,...x);};
const facts=(...ks)=>n=>n.events.filter(e=>ks.includes(e.k)).map(({wolf,...e})=>e);
const LOTS=M.tiles.flatMap((x,t)=>x.kind==='lot'?[t]:[]);
const go=(s,t)=>{s.ask={i:s.turn,k:'dir',to:[{t:M.next(t,0),n:1,way:-1}]};const at=M.next(t,0);s.players[s.turn].pos=at;s.ask.to=[{t:M.prev(at),n:1,way:-1}];return X.act(s,'dir:'+M.prev(at));};   // 壞人往回走一步，停在 t
const mirrored=(s,n)=>{const v=structuredClone(s);v.events=[];for(const e of n.events)X.replay(v,e);assert.deepEqual(v.players.map(p=>[p.cash,p.pos,p.cards.length,p.evil]),n.players.map(p=>[p.cash,p.pos,p.cards.length,p.evil]),'畫面跟規則要一樣');assert.deepEqual(v.lots,n.lots);assert.deepEqual([v.gods,v.folk,v.wolf,v.pot,v.players.map(p=>p.fund)],[n.gods,n.folk,n.wolf,n.pot,n.players.map(p=>p.fund)]);return n;};
test('群魔亂舞：四個真人以上才有，身分由系統抽，人數照講好的配；名次和錢看不出誰是壞人',()=>{
  const ids=s=>X.options(s).filter(id=>id.startsWith('mode:evil'));
  assert(!ids(X.open(ALL.slice(0,3),5)).length);assert.deepEqual(ids(X.open(ALL.slice(0,4),5)),['mode:evil'],'房主不能指定誰當壞人');assert.equal(ids(X.open(ALL.slice(0,5),5)).length,6,'最多一個電腦，留四個真人');
  const seats=new Set,CORE={4:'bad cop folk jester',5:'bad cop folk folk jester'},count=(r,k)=>r.filter(x=>x===k).length;
  for(const n of [4,5,6,7,8])for(let seed=1;seed<=12;seed++){
    const o=X.open(ALL.slice(0,n),seed*77),s=mirrored(o,X.act(o,'mode:evil')),r=s.wolf.who.map(w=>w.r).sort();
    if(CORE[n])assert.equal(r.join(' '),CORE[n]);else{assert.deepEqual([count(r,'bad'),count(r,'cop'),count(r,'jester')],[2,1,1]);for(const k of ['pap','guard','chief'])assert(count(r,k)<2);assert(count(r,'folk')<3);}
    assert(s.players.every(p=>p.cash===2000&&!p.evil)&&X.rank(s).every(r=>!r.evil),'名次上看不出來');assert.equal(s.ask.k,'turn');X.moles(s).forEach(p=>seats.add(p.i));
  }
  assert.equal(seats.size,8,'每個座位都當過壞人');
  const b=X.act(X.open(ALL.slice(0,6),9),'mode:evil:010010');assert.deepEqual(b.wolf.who.map(w=>w.bot),[false,true,false,false,true,false]);assert.deepEqual([b.wolf.who[1].r,b.wolf.who[4].r,b.wolf.n],['folk','folk',4],'電腦是公開的老百姓，人數照真人算');assert(!X.pending({...b,ask:{k:'dark'}}).some(i=>[1,4].includes(i)),'電腦不選也不投');
});
test('群魔亂舞：天黑每個人選一個，壞人整整局三次、不能連兩晚同一個；天亮什麼都不公布',()=>{
  let s=wolves('bad cop folk folk');const nights1=i=>X.nights(s,i);
  assert(nights1(0).includes('dark:hit:0')&&!nights1(0).some(x=>x.includes('bet')),'壞人可以整自己裝無辜，不能押注');assert(nights1(1).includes('dark:check:0')&&!nights1(1).includes('dark:check:1'));assert(!nights1(2).some(x=>/hit|check|save|tail/.test(x)));
  let n=night(s,'hit:2','check:0','bet:0','bet:1');
  assert.deepEqual(n.wolf.jinx,[[],[],[[0]],[]]);assert.deepEqual([n.wolf.who[0].acts,n.wolf.who[0].rec,n.wolf.who[0].black],[1,true,X.lurking(4)]);assert.deepEqual(n.wolf.who[1].notes,[{r:5,k:'check',j:0,yes:true}]);assert.deepEqual(n.wolf.who.map(w=>w.bets),[0,0,1,0]);assert.deepEqual([n.round,n.ask.k],[6,'turn']);assert.deepEqual(n.players,night(wolves('bad cop folk folk')).players,'有沒有人動手，天亮看起來都一樣');
  assert(!X.nights(n,0).includes('dark:hit:2')&&X.nights(n,0).includes('dark:hit:3'),'不能連兩晚同一個');n.wolf.who[0].acts=X.PAYS.acts;assert(!X.nights(n,0).some(x=>x.includes('hit')),'整局最多三次');
  n=night(wolves('bad jester cop folk'),'idle','rest','check:1');assert.equal(n.wolf.who[2].notes[0].yes,true,'碰瓷仔本來就有前科');assert.equal(n.wolf.who[0].black,0,'暫離那晚沒有黑錢');
  n=night(wolves('bad bad cop jester pap guard'),'hit:2','hit:3','check:0','rest','tail:0','save:2');
  assert.deepEqual([n.wolf.jinx[2],n.wolf.jinx[3]],[[],[[1]]],'保鑣擋下那一個');assert.equal(n.wolf.who[5].saves,1);assert.deepEqual(n.wolf.who[4].notes,[{r:5,k:'tail',j:0,to:2}]);assert(!X.nights(n,5).includes('dark:save:2')&&!X.nights(n,5).includes('dark:save:5'),'不能保自己，不能連兩晚保同一個');
  n=night(wolves('bad bad cop jester pap guard'),'hit:2','hit:2');assert.deepEqual(n.wolf.jinx[2],[[0,1]],'同一晚找同一個人，兩個一起來');
  n=wolves('bad cop folk folk');n.last=5;n.turn=3;n.players[3].stay={k:'jail',left:1};n.players[3].pos=at('jail');n.ask={i:3,k:'jail',fee:500,left:1};n=X.act(n,'sit');assert.equal(n.ask.k,'final','最後一輪沒有晚上，直接公審');
});
test('群魔亂舞：走路跳出來的壞路人，真的和壞人叫來的演出完全一樣；得手才有黑錢',()=>{
  const seen=n=>n.events.map(({wolf,...e})=>e),kinds=new Set;let same=0;
  for(let rng=1;rng<=400;rng++){
    const s=wolves('bad bad cop jester folk folk',{turn:2});s.rng=rng*7919;const real=mirrored(s,X.act(s,'roll')),hit=real.wolf.log.at(-1);if(!hit)continue;
    const t=structuredClone(s);t.wolf.jinx[2]=[hit.what==='gang'?[0,1]:[0]];const fake=mirrored(t,X.act(t,'roll'));
    assert.deepEqual(seen(fake),seen(real),'看得出是不是壞人叫的');assert.deepEqual(fake.players,real.players);assert.deepEqual([fake.rng,fake.pot],[real.rng,real.pot]);assert.equal(fake.wolf.who[0].black,X.PAYS.act);assert.equal(real.wolf.who[0].black,0);kinds.add(hit.what);same++;
  }
  assert(same>30);assert.deepEqual([...kinds].sort(),[...X.BADS,'gang'].sort(),'五種路人和合體技都會遇到');
  const s=wolves('bad cop folk folk');s.wolf.jinx[0]=[[0]];assert.equal(X.act(s,'roll').wolf.who[0].black,0,'整自己裝無辜沒有錢');
});
test('群魔亂舞：合體技每一組都有名字、都有東西可以演',()=>{
  const all=Object.keys(X.EVILS);assert.equal(Object.keys(X.GANGS).length,all.length*(all.length-1)/2);assert.equal(new Set(Object.values(X.GANGS)).size,28,'名字不重複');
  const names=new Set;for(let rng=1;rng<=600;rng++){const s=wolves('bad bad cop jester folk folk',{turn:2});s.rng=rng*977;s.wolf.jinx[2]=[[0,1]];s.lots[LOTS[20]]={owner:3,lv:2,wrap:null};const n=mirrored(s,X.act(s,'roll')),e=n.events.find(e=>e.k==='gang');assert(e&&e.n===X.gangOf(e.a,e.b));names.add(e.n);assert.deepEqual(n.wolf.who.slice(0,2).map(w=>w.black),[400,400]);}
  assert.equal(names.size,28);
});
test('群魔亂舞：告人的條件；要過半才定罪，平手、沒人投、一個人投都算放過，里長一票算兩票',()=>{
  const sues=(s,i=s.turn)=>X.sueable(s,i);
  assert(!sues(wolves('bad cop folk folk',{round:3}))&&sues(wolves('bad cop folk folk',{round:4})));let s=wolves('bad cop folk folk');s.round=s.last;assert(!sues(s),'最後一輪直接最後公審');
  s=wolves('bad cop folk folk');let n=court(s,1,1,'-',0,0);assert.equal(n.wolf.used,0);assert.equal(n.ask.k,'turn');assert(!sues(n),'每個人整局只能告一次');assert(!sues(n,2),'兩次公審隔三輪');n.round+=X.GAP;assert(sues(n,2)&&!sues(n,0),'沒定罪不算用掉');
  const J=(roles,j,...x)=>{const n=court(wolves(roles),j,...x);return n.wolf.log.at(-1).guilty;};
  assert.equal(J('folk bad cop folk folk',1,1,'-',1,0,0),false,'平手');assert.equal(J('folk bad cop folk folk',1,'x','-','x','x','x'),false);assert.equal(J('folk bad cop folk folk',1,1,'-','x','x','x'),false,'只有一個人投');assert.equal(J('folk bad cop folk folk',1,1,'-',1,'x',0),true);
  assert.equal(J('chief bad bad cop folk folk',1,1,'-',1,0,0,'x'),true,'里長算兩票');
});
test('群魔亂舞：判對抓到壞人分黑錢；判到碰瓷仔反過來賠他；冤枉好人一起罰，只說他是好人',()=>{
  let s=wolves('folk bad cop folk folk jester');s.wolf.who[1].black=900;s.players[1].cash=1300;s.lots[LOTS[20]]={owner:1,lv:2,wrap:null};const pot=s.pot;let n=court(s,1,1,0,1,1,0,0);
  const p=n.players[1];assert.deepEqual([X.EVILS[p.evil.id]!=null,p.cash,p.cards.length,n.lots[LOTS[20]].owner,n.wolf.who[1].black],[true,X.PAYS.restart,0,null,0]);assert.equal(n.pot,pot+1300);assert.deepEqual([0,2,3,4].map(i=>n.players[i].cash),[2600,2600,2600,2000],'投對的人各拿 300，再平分黑錢');assert.equal(n.past,null);assert.equal(X.live(n).length,5);
  n=court(wolves('folk bad cop folk folk jester'),5,1,0,1,1,0,0);assert.equal(n.players[5].cash,2900);assert.deepEqual([0,2,3,1].map(i=>n.players[i].cash),[1700,1700,1700,2000]);assert.deepEqual([n.wolf.who[5].r,n.wolf.who[5].outed,n.players[5].evil],['folk',true,null],'拿過一次就變成老百姓');
  n=court(wolves('folk bad cop folk folk jester'),2,1,1,0,0,'x','x');assert.deepEqual([0,1,2,3].map(i=>n.players[i].cash),[1700,1700,1700,2000]);const e=n.events.find(e=>e.k==='wronged');assert(!('r' in e)&&!('role' in e));assert.equal(n.wolf.who[2].r,'cop','警察還是警察');
  // 次數用完：四五個人中途只有一次，六個人以上兩次
  n.round+=X.GAP;assert(X.sueable(n,3));n.wolf.used=2;assert(!X.sueable(n,3));
  s=wolves('folk bad cop folk folk jester');s.past=structuredClone(s.now);n=court(s,2,1,1,0,0,'x','x');assert.equal(n.past,null,'判決的錢不能倒流');
  n=court(wolves('chief bad bad cop folk folk'),1,1,'-',1,0,0,'x');assert.deepEqual(n.wolf.log.at(-1).n,[3,2],'開票寫里長算兩票以後的票數');
});
test('群魔亂舞：最後公審完才翻牌；冠軍是壞人，壞人全部算贏；四個人整局只有一次定罪',()=>{
  const end=(s,...x)=>{s.round=s.last;s.ask={i:0,k:'final'};s.wolf.picks={};for(const i of X.pending(s))s=mirrored(s,X.act(s,'final:'+(x[i]??'x')));return s;};
  const base=()=>{const s=wolves('bad bad cop jester folk guard');Object.assign(s.wolf.who[0],{black:1900});s.wolf.who[4].bets=3;s.wolf.who[5].saves=2;return s;};
  let n=end(base());assert.deepEqual(n.players.map(p=>p.cash),[3900,2000,2000,2000,2300,3000]);assert.equal(n.why,'last');assert.deepEqual(X.board(n).slice(0,2).map(r=>[r.i,r.evil]),[[0,true],[1,true]]);
  n=end(base(),2,2,0,0,0,'x');assert(n.players[0].evil,'票最多的定罪');assert(!X.board(n)[0].evil);assert.deepEqual([2,3,4].map(i=>n.players[i].cash),[2000+300+630,2000+300+630,2000+300+630+300]);
  n=end(base(),2,2,0,0);assert(n.players.every(p=>!p.evil),'平手就沒有人有罪');
  for(const used of [0,1]){const s=wolves('bad cop folk folk',{turn:3});s.round=s.last;s.wolf.used=used;s.players[3].stay={k:'jail',left:1};s.players[3].pos=at('jail');s.ask={i:3,k:'jail',fee:500,left:1};assert.equal(X.act(s,'sit').ask.k==='final',!used);}
});
test('群魔亂舞：自己現身黑錢歸零；壞人抓光了還剩四輪四個人就重新發身分；警察離開有人暗中接手，壞人離開就是露餡',()=>{
  let s=wolves('bad cop folk folk folk jester');s.wolf.who[0].black=900;let n=mirrored(s,X.act(s,'reveal'));assert.deepEqual([n.players[0].cash,n.wolf.who[0].black,n.ask.k],[X.PAYS.restart,0,'evil']);assert(X.can(n,'prowl'));
  const close=(last,round)=>{const s=wolves('bad cop folk folk folk',{turn:4,round});s.last=last;s.players[0].evil={id:'imp',gang:[],hold:null,slam:true};s.players[4].stay={k:'jail',left:1};s.players[4].pos=at('jail');s.ask={i:4,k:'jail',fee:500,left:1};return mirrored(s,X.act(s,'sit'));};
  n=close(12,8);assert.equal(n.ask.k,'dark');assert.equal(X.moles(n).length,1);assert(!X.moles(n).some(p=>p.i===0));assert.equal(n.wolf.n,4);n=close(12,9);assert.equal(X.moles(n).length,0,'剩不到四輪就平靜收尾');assert.notEqual(n.ask.k,'dark');
  n=night(wolves('bad cop folk folk'),'rest','gone');assert.equal(n.wolf.who.filter(w=>w.r==='cop').length,1);assert.notEqual(n.wolf.who[1].r,'cop');assert(n.events.every(e=>e.k!=='expose'));
  n=night(wolves('bad cop folk folk'),'gone');assert(n.players[0].evil);assert.equal(n.events.find(e=>e.k==='expose').how,'quit');
  for(let r=1;r<=40;r++){const s=wolves('bad cop folk folk folk folk',{turn:5,round:5});s.rng=r*97;s.last=12;s.players[0].evil={id:'imp',gang:[],hold:null,slam:true};s.wolf.who[3].gone=true;s.players[5].stay={k:'jail',left:1};s.players[5].pos=at('jail');s.ask={i:5,k:'jail',fee:500,left:1};const n=X.act(s,'sit');assert.equal(n.ask.k,'dark');assert.equal(n.wolf.who[3].r,'folk','離開的人不發身分');assert.equal(X.moles(n).length,1);}
  n=night(wolves('bad bad cop jester pap guard'),'rest','rest','gone');assert.equal(n.wolf.who.filter(w=>w.r==='cop').length,1,'沒有老百姓也有人接手');assert(['folk'].includes(n.wolf.who[2].r));
  {let s=wolves('bad cop folk folk');s.round=s.last;s.ask={i:0,k:'final'};s.wolf.picks={};s.wolf.who[0].black=900;for(const x of ['final:gone','final:x','final:x','final:x'])s=mirrored(s,X.act(s,x));assert(s.players[0].evil,'最後一輪才跑掉也算露餡');assert.equal(s.players[0].cash,X.PAYS.restart);}
});
test('群魔亂舞：時光倒流不會倒掉秘密；中途加入的是老百姓，電腦座位換真人接手就能投票',()=>{
  const s=wolves('bad cop folk folk',{turn:2});s.past=structuredClone(s.now);assert(!('wolf' in s.past),'照片裡不能有秘密');s.wolf.who[0].black=800;s.wolf.jinx[3]=[[0]];s.players[2].cards=['rewind'];const n=X.act(s,'card:rewind');assert.equal(n.wolf.who[0].black,800);assert.deepEqual(n.wolf.jinx[3],[[0]]);
  const j=mirrored(s,X.act(s,'join:'+X.guests(s)[0]));assert.deepEqual([j.wolf.who[4].r,j.wolf.who[4].bot,j.wolf.jinx.length],['folk',false,5]);assert.equal(X.moles(j).length,1);
  const b=X.act(X.open(ALL.slice(0,5),9),'mode:evil:00001');assert(!X.veiled(b).some(p=>p.i===4));const m=mirrored(b,X.act(b,'man:4'));assert(X.veiled(m).some(p=>p.i===4));assert(!X.can(m,'man:4')&&!X.can(m,'man:0'));
});
test('群魔亂舞：公開的事件不能寫出是誰、是什麼身分（秘密只放在 wolf 裡）',()=>{
  const open=new Set(['i','j','at','line','again','yes','no','guilty','box','id','how','pot','k','round','a','b','n','wolf']);
  for(let seed=1;seed<=12;seed++){let s=X.create(ALL.slice(0,[4,6,8][seed%3]),seed*4441,'evil');for(let k=0;k<4000&&s.ask.k!=='crown';k++){s=X.act(s,X.cpu(s));for(const e of s.events.filter(e=>['roles','night','dawn','gang','sue','plea','poll','assize','ballot','expose','jester','wronged','wolf'].includes(e.k))){for(const key of Object.keys(e))assert(open.has(key),e.k+' 多了 '+key);if(e.k==='night')assert(!('i' in e));if(e.k==='gang')assert(!('by' in e)&&!('i' in e));}}assert.equal(s.ask.k,'crown');}
});
test('群魔亂舞：露餡後往前往後都一格一格走，不會跳格',()=>{
  for(let seed=1;seed<=30;seed++){const s=evilGame(4,[3],['imp']);s.rng=seed*131;let n=mirrored(s,X.act(s,'prowl'));assert.equal(n.ask.k,'dir');for(const o of n.ask.to){const m=mirrored(n,X.act(n,'dir:'+o.t)),steps=m.events.filter(e=>e.k==='step'&&e.i===3);let at=s.players[3].pos;assert.equal(steps.length,o.n);for(const e of steps){assert(o.way<0?e.t===M.prev(at):[0,1].some(w=>e.t===M.next(at,w)),'每一步都要是隔壁那格');at=e.t;}assert.equal(at,o.t);}}
});
test('詐騙集團首腦：投資群組會漲也會捲款，第三次一定捲；假紅包跟真的一樣，經過就被騙',()=>{
  let s=base();s.players[0].pos=9;s.players[0].cash=2000;s.folk=[{k:'scam',t:11}];let n=step(s,11);assert.equal(n.ask.k,'scam');assert(!X.act(n,'nah').players[0].fund);n=mirrored(n,X.act(n,'invest'));assert.deepEqual([n.players[0].fund,n.players[0].cash],[{n:X.INVEST,age:0},2000-X.INVEST]);
  const ends=new Set;for(let seed=1;seed<=30;seed++){let z=structuredClone(n);z.rng=seed*77;let max=0;for(let k=0;k<60&&z.players[0].fund&&z.ask.k!=='crown';k++){max=Math.max(max,z.players[0].fund.age);const id=X.cpu(z);z=mirrored(z,X.act(z,id==='cashout'?X.options(z).find(o=>o==='roll')||id:id));}assert(max<=2);ends.add(max);}assert(ends.size>1,'有時漲、有時捲');
});
test('群魔亂舞：停在玩家那格發動身分的招，搶到的就是贓款；媽祖擋得住',()=>{
  const hit=(id,change)=>{const s=evilGame(4,[3],[id]),q=s.players[0];q.cash=2000;change?.(s,q);return mirrored(s,go(s,q.pos));};
  let n=hit('punk');assert.deepEqual([n.players[3].cash,n.players[0].cash],[500,1500]);assert(n.events.some(e=>e.k==='fly'&&e.how==='punk'));
  n=hit('poor');assert.equal(n.players[3].cash,500);
  n=hit('thief');assert.equal(n.players[3].cash,500);assert.equal(n.players[0].cards.length,0);
  n=hit('dog');assert.equal(n.players[3].cash,400);assert(n.events.some(e=>e.k==='detain'&&e.i===0&&e.where==='hospital'),'咬進醫院：'+n.events.map(e=>e.k));
  n=hit('devil',(s,q)=>{s.lots[LOTS[20]]={owner:0,lv:2,wrap:null};});assert.equal(n.lots[LOTS[20]].lv,1);assert.equal(n.players[0].cash,2000);assert(n.players[3].cash>0);
  n=hit('poor',(s,q)=>{q.god={k:'mazu',left:3};});assert.equal(n.players[3].cash,0);assert(n.events.find(e=>e.k==='maul').safe);
  n=hit('punk',s=>{s.players[3].evil.gang=['beggar','god-imp'];});assert.equal(n.players[3].cash,500+2*X.HEAD);assert.deepEqual(n.players[3].evil.gang,[],'小弟用一次就走');
  n=hit('poor',s=>{s.players[3].evil.hold='wealth';});assert.equal(n.players[3].cash,1000);assert.equal(n.players[3].evil.hold,null);
});
test('群魔亂舞：玩家停到壞人那格搶回一半；封條讓過路費加倍歸壞人，屋主自己停上去才撕掉',()=>{
  let s=evilGame(4,[3],['poor']);s.players[3].cash=1000;s.turn=0;const t=s.players[3].pos;s.players[0].pos=M.prev(t);s.ask={i:0,k:'turn'};s.players[0].cash=500;
  const spread=structuredClone(s);let n;for(let r=0;r<400&&!n;r++){spread.rng=r;const m=X.act(spread,'roll');if(m.players[0].pos===t&&m.events.some(e=>e.k==='justice'))n=m;}
  assert(n,'一步就會碰到壞人');assert.equal(n.players[3].cash,500);
  s=evilGame(4,[3],['poor']);const h=LOTS[20];s.lots[h]={owner:0,lv:2,wrap:null};const fee=X.rent(s,h);n=mirrored(s,go(s,h));assert.deepEqual([n.ask.k,X.options(n)],['raid',['smash','tape']]);
  const a=mirrored(n,X.act(n,'smash'));assert.equal(a.lots[h].lv,1);assert.equal(a.players[3].cash,X.rubble(n,h,1));
  const b=mirrored(n,X.act(n,'tape'));assert.equal(X.rent(b,h),fee*2);assert.deepEqual([X.toll(b,b.players[1],h).to,X.toll(b,b.players[0],h)],[3,null]);
});
test('群魔亂舞：好神要擲骰子比大小，贏了綁走、輸了吐三成；媽祖綁不走，直接被教訓',()=>{
  const s=evilGame(4,[3],['imp']),t=LOTS[20];s.players[3].cash=1000;s.gods=[{k:'wealth',big:false,t}];const n=mirrored(s,go(s,t));assert.equal(n.ask.k,'fist');
  const all=Array.from({length:60},(_,r)=>mirrored({...n,rng:r},X.act({...n,rng:r},'fist'))),by=w=>all.filter(m=>m.events[0].win===w);
  assert(by(true).length&&by(false).length&&by(null).length);assert(by(true).every(m=>m.players[3].evil.hold==='wealth'));assert(by(false).every(m=>m.players[3].cash===700));assert(by(null).every(m=>m.ask.k==='fist'));
  const z=evilGame(4,[3],['imp']);z.players[3].cash=1000;z.gods=[{k:'mazu',big:false,t}];const m=mirrored(z,go(z,t));assert(m.events.some(e=>e.k==='scold'));assert.equal(m.players[3].cash,700);assert.equal(m.players[3].evil.hold,null);
});
test('群魔亂舞：合體技功德擋得住；猜贏壞人封條還在',()=>{
  const s=evilGame(6,[4,5],['punk','poor']);s.players.slice(0,4).forEach(p=>p.merit=X.GRACE);const n=mirrored(s,go(s,s.players[5].pos));assert.equal(n.players[4].cash,0);assert(n.players.slice(0,4).every(p=>p.cash===2000&&p.merit===0));
  const z=evilGame(4,[3],['imp']),h=LOTS[20];z.lots[h]={owner:1,lv:2,wrap:{by:3,left:0,seal:true}};z.players[0].pos=h;z.turn=0;z.ask={i:0,k:'toll',t:h,fee:X.toll(z,z.players[0],h).fee,to:3};
  let w=X.act(z,'duel');while(w.ask.k==='bet')w=X.act(w,X.options(w)[0]);w=X.act(X.act(w,'rps:1'),'rps:0');assert.equal(w.players[0].cash,2000);assert(w.lots[h].wrap.seal);
});
test('群魔亂舞：花贓款加一顆骰子，一回合一次；擲完任選幾顆加起來，都能往前往後',()=>{
  const s=evilGame(4,[3],['imp']);s.players[3].cash=1000;let n=mirrored(s,X.act(s,'die'));assert.deepEqual([n.ask.k,n.ask.n,n.players[3].cash],['evil',3,1000-X.MORE]);assert(!X.can(n,'die'));
  n=mirrored(n,X.act(n,'prowl'));assert.equal(n.dice.length,3);const p=n.players[3].pos,to=n.ask.to;assert(to.some(o=>o.way<0)&&to.some(o=>o.way>=0));const sums=n.dice.reduce((a,d)=>[...a,...a.map(x=>x+d)],[0]);assert(to.every(o=>sums.includes(o.n)),'走一顆，或任選幾顆加起來');assert(to.every(o=>o.t!==p));
});
test('群魔亂舞：兩個壞人同一格放合體技；大招一局一次',()=>{
  const s=evilGame(6,[4,5],['punk','poor']),n=mirrored(s,go(s,s.players[5].pos));assert.equal(n.events.find(e=>e.k==='gangup').n,'討債集團');assert.deepEqual([n.players[4].cash,n.players[5].cash],[400,800],'兩個人各做各的那一招');
  const z=evilGame(4,[3],['poor']);z.players[3].cash=X.SLAM;z.players[1].cash=4000;const m=mirrored(z,X.act(z,'slam:1'));assert.equal(m.players[3].cash,2000);assert.equal(m.players[3].evil.slam,false);assert.equal(m.players[3].pos,m.players[1].pos);
});
// 逃院：成功馬上走、穿病患服三回合、直接付打 8 折；猜拳和擲骰照原價；沒逃掉就跟躺著一樣
test('大富翁：住院可以逃，逃出來穿病患服，直接付過路費打 8 折',()=>{
  const sick=seed=>{const s=base();s.rng=seed;s.players[1].stay={k:'hospital',left:1};s.players[1].ride=null;s.players[1].pos=at('hospital');s.players[0].pos=9;return step(s,11);};
  let win,lose;for(let n=1;n<60&&!(win&&lose);n++){const s=sick(n);assert.deepEqual([s.ask.k,s.ask.i,X.options(s)],['ward',1,['sit','flee']]);const r=X.act(s,'flee');if(r.players[1].gown)win??=r;else lose??=r;}
  assert.deepEqual([win.ask.k,win.turn,win.players[1].stay,win.players[1].gown],['turn',1,null,X.GOWN],'逃掉就換他擲骰子');
  assert.deepEqual([lose.players[1].stay,lose.players[1].gown,lose.turn],[null,0,2],'沒逃掉，這回合躺掉就出院');
  let ok=0;const all=2000;for(let n=1;n<=all;n++){const s=structuredClone(win);s.ask={i:1,k:'ward',left:1};s.players[1].stay={k:'hospital',left:1};s.rng=n*2654435;if(X.act(s,'flee').players[1].stay===null&&X.act(s,'flee').ask.k==='turn'&&X.act(s,'flee').turn===1)ok++;}
  assert(Math.abs(ok/all-X.FLEE)<.04,'成功率 '+ok/all);
  const pays=(gown,id)=>{const s=structuredClone(win);s.players[1].gown=gown;s.players[1].cash=5000;s.lots[11]={owner:0,lv:3,wrap:null};s.ask={i:1,k:'toll',t:11,to:0,fee:1000};const r=X.act(s,id);return id==='pay'?5000-r.players[1].cash:r.duel.fee;};
  assert.deepEqual([pays(3,'pay'),pays(0,'pay'),pays(3,'duel'),pays(3,'duel:dice')],[800,1000,1000,1000]);
  // 功德打 1 折看原價付不付得起，病患服不能害他付更多
  {const t=structuredClone(win);Object.assign(t.players[1],{cash:1260,merit:9});t.lots[11]={owner:0,lv:3,wrap:null};t.ask={i:1,k:'toll',t:11,to:0,fee:1400};const r=X.act(t,'pay');assert.deepEqual([1260-r.players[1].cash,r.players[1].merit,X.mercy(t.players[1],1400)],[140,9-X.TITHE,140]);}
  // 換上病患服，變裝和惡搞髮型就沒了；逃出來那回合照樣要結算身上的炸彈
  let odd=0;for(let n=1;n<60&&odd<2;n++){const t=structuredClone(sick(n));Object.assign(t.players[1],{dress:{k:0,left:3},hair:{k:0,left:3},bomb:1});const r=X.act(t,'flee'),v=structuredClone(t);for(const e of r.events)X.replay(v,e);if(!r.events.find(e=>e.k==='flee').ok)continue;odd++;assert.deepEqual([r.players[1].dress,r.players[1].hair,r.players[1].bomb,v.players[1].dress,v.players[1].hair],[null,null,null,null,null]);assert(r.events.some(e=>e.k==='boom'));}
  assert.equal(odd,2);
  let s=structuredClone(win),turns=0;for(let r=s.round,n=0;s.players[1].gown&&n<400;n++){const was=s.turn;s=X.act(s,X.cpu(s));if(s.turn===1&&was!==1&&s.players[1].gown)turns++;}
  assert(turns<=X.GOWN-1,'病患服只穿 '+X.GOWN+' 回合，含逃出來那回合');
});