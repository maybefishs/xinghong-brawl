const test=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
for(const f of ['data','town-map','world/items','world/rules','richman/game'])require('../js/'+f+'.js');
const R=Q.Rich, B=R.blank;
function setup(chars=['ami','niu','wen']){
  const s=R.create(chars,16,702);
  s.hotNow=[];s.hot=[];s.market=-1;s.lots=s.lots.map(()=>[]);s.priority=0;
  s.lots[1]=[1,1,1];R.update(s);
  R.move(s,chars.map(()=>'go'));
  for(const p of s.players)p.pos=1;
  return s;
}
test('棋盤與既有角色同源，不重複，凱哥不在預設名單',()=>{
  assert.equal(new Set(R.towns.map(t=>t.id)).size,26);
  assert(R.towns.every(t=>t.name && t.zone>=0));
  assert.deepEqual(new Set(Q.CHARS.map(c=>c.id)),new Set(Object.keys(R.roles)));
  assert(!Q.CAST.includes(Q.KAI));
  assert.throws(()=>R.create(['niu','niu'],8,1));
});
test('攻防依同一份盤面，強攻優先，至多一戶，不能重送',()=>{
  const s=setup();
  const picks=[B('raid1'),B('cash'),{...B('raid1'),card:'boost'}];
  R.settle(s,picks);
  assert.deepEqual(s.lots[1],[2,1,1]);
  assert.equal(s.signs[1],1);
  assert.equal(s.players[2].cards,1);
  assert.equal(s.players[0].delta,500);
  assert.throws(()=>R.settle(s,picks));
});
test('有人守就不失去地盤，多人來搶防守獎勵只算一次',()=>{
  const s=setup();
  R.settle(s,[B('raid1'),{...B('cash'),card:'guard1'},B('raid1')]);
  assert.deepEqual(s.lots[1],[1,1,1]);
  assert.equal(s.players[1].delta,3500);
  assert.equal(s.players[1].cards,2);
});
test('防守撲空仍扣牌，合作接龍兩方可直達，背叛後停止',()=>{
  const s=setup(['ami','niu']);
  R.settle(s,[B('help1'),{...B('cash'),card:'guard1'}]);
  assert.equal(s.players[0].delta,1200);
  assert.equal(s.players[1].delta,3500);
  assert.equal(s.players[1].cards,2);
  R.next(s);s.hotNow=[];
  R.move(s,['pair0','pair0']);R.settle(s,[B('take'),B('share')]);
  assert.equal(s.players[0].delta,2500);
  assert.equal(s.players[1].delta,2000);
  R.next(s);assert.equal(s.pairs.length,0);
});
test('三站接龍上限、同時搶、未赴約及最後一輪',()=>{
  for(const [a,b,cash] of [['share','share',1500],['take','take',300],['solo','cash',1500]]){
    const s=setup(['ami','niu']);
    s.pairs=[{t:1,ids:[0,1],depth:3,when:1}];
    s.players[0].route={pair:0};
    if(a!=='solo')s.players[1].route={pair:0};
    R.settle(s,[B(a),B(b)]);assert.equal(s.players[0].delta,cash);
    R.next(s);assert.equal(s.pairs.length,0);
  }
  const s=setup(['ami','niu']);s.round=16;
  R.settle(s,[B('help1'),B('cash')]);assert.equal(s.phase,'end');assert.equal(s.pairs.length,0);
});
test('拒絕假指令、守別人、同時兩張人脈、空手強攻、超出地圖的直達',()=>{
  const s=setup(),p=s.players[0];
  for(const c of [B('raid2'),B('raid1abc'),B('build'),{...B('cash'),skill:'niu'},{...B('cash'),card:'guard1'}])
    assert(!R.valid(s,p,c));
  p.cards=0;assert(!R.valid(s,p,{...B('raid1'),card:'boost'}));
  const r=R.create(['xin','niu'],8,15);
  assert(!R.valid(r,r.players[0],B('to26')));
  R.move(r,['to1','go']);assert.equal(r.players[0].tickets,1);
});
test('同格插旗同時爭最後一戶，優先序可輪替，平手保留原招牌',()=>{
  const s=setup();s.lots[1]=[1,0];s.priority=2;
  R.settle(s,[B('build'),B('build'),B('build')]);
  assert.deepEqual(s.lots[1],[1,0,2]);assert.equal(s.signs[1],1);
  R.next(s);
  assert.equal(R.rent(7),3300);
});
test('社宅包租須持有兩輪、消息與延後收益如期揭曉',()=>{
  const s=setup(['jing','xian']);s.round=4;s.hotNow=[1];s.lots[1]=[0];
  s.offers[1]={person:2,type:1,good:true,wait:4};
  R.settle(s,[B('deal'),{...B('cash'),skill:'xian'}]);
  assert.equal(s.pending.length,2);
  for(let i=0;i<2;i++){
    R.next(s);R.move(s,['go','go']);R.settle(s,[B('cash'),B('cash')]);
  }
  assert.equal(s.pending.length,0);
  assert(s.log.some(line=>line.includes('同事整批入住')));
  assert(s.log.some(line=>line.includes('慢半拍回款')));
});
test('同種子與相同輸入完整重播，所有人都可完成最後一輪',()=>{
  function run(){
    const s=R.create(Q.CAST.map(i=>Q.CHARS[i].id),24,4);
    for(;;){
      R.move(s,s.players.map(p=>R.bot(s,p).id));
      R.settle(s,s.players.map(p=>R.bot(s,p)));
      if(s.phase==='end')return s;
      R.next(s);
    }
  }
  const s=run();
  assert.deepEqual(s,run());assert.equal(s.history.length,24);assert.deepEqual(s.pending,[]);
});

test('每個區域的持有加成、合作雙方金額與選項一致',()=>{
  const s=setup(['ami','wen']);
  s.lots[20]=[0];s.lots[18]=[0];s.lots[22]=[0];s.lots[23]=[0];
  s.market=5;
  R.update(s);
  const [p,q]=s.players;
  assert.equal(R.income(s,p),2200);
  assert.equal(R.actions(s,p).find(a=>a.id==='help1').detail,'你 +$2000 · 對方 +$1600');
  R.settle(s,[B('help1'),B('cash')]);
  assert.equal(p.delta,4200);assert.equal(q.delta,4600);
});
test('牛牛第一次踩雷可退還本金，不會賺到成功報酬。滿區不得憑空接包租',()=>{
  const s=setup(['niu','ami']);s.round=16;s.hotNow=[1];
  s.offers[1]={person:0,type:2,good:false,wait:2};
  R.settle(s,[B('deal'),B('cash')]);
  assert.equal(s.players[0].delta,400);
  assert.equal(s.players[0].immune,false);
  assert.deepEqual(s.lots[1],[1,1,1]);
  const a=setup();a.round=5;a.hotNow=[1];a.offers[1].type=1;
  assert(!R.valid(a,a.players[0],B('deal')));
});
test('電腦發起活動可邀請每位對手，沒有固定鎖定第一席',()=>{
  const s=setup(['ami','niu','wen']);
  const targets=new Set(Array.from({length:64},()=>R.bot(s,s.players[2]).skill));
  assert.deepEqual(targets,new Set(['wen0','wen1']));
});
test('房主只送可公開的盤面，鎖定不接受改單，斷線先保留再代打，逾期舊封包不改局',()=>{
  const vm=require('node:vm');
  const fs=require('node:fs');
  let host,view,tick,raw;
  const packets=[];
  const net={
    host(h){host=h;h.ready('9999','host-token');},
    sendTo(i,m){packets.push(structuredClone(m));},close(){},broadcast(){}
  };
  const env={window:{Q:{...Q,net,kaiOpen:()=>false}},crypto:require('node:crypto').webcrypto,
    sessionStorage:{setItem(k,x){raw=x;},removeItem(){},getItem(){return null;}},
    setTimeout(fn){tick=fn;},clearTimeout(){}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/richman/room.js'),'utf8'),env);
  const room=env.window.Q.RichRoom;
  room.init(v=>view=v);room.open('ami',2,8,true);
  assert.equal(host.join(null,{game:'richman-1'}),1);
  const key=host.key(1);
  room.start();
  const v=packets.at(-1).v;
  assert.equal(v.s.rng,undefined);assert.equal(v.s.schedule,undefined);
  assert(v.s.offers.every(o=>!('good' in o) && !('wait' in o)));
  assert(v.seats.every(q=>!q.key));assert(!v.choices);
  const lock=(seq,id)=>host.data(1,{t:'lock',seq,choice:B(id)});
  lock(view.seq,'back');lock(view.seq,'go');
  assert.equal(JSON.parse(raw).table.choices[1].id,'back');
  room.send('lock',{choice:B('go')});
  assert.equal(view.s.players[1].route.id,'back');
  lock(v.seq,'cash');assert.equal(view.count,0);
  host.leave(1);assert.equal(host.join(null,{game:'richman-1',slot:1,key:'fake'}),-1);
  room.send('lock',{choice:B('cash')});
  assert.equal(view.s.phase,'act');tick();assert.equal(view.s.phase,'report');
  assert.equal(host.join(null,{game:'richman-1',slot:1,key}),1);
  host.data(1,{t:'lock',seq:view.seq,choice:{id:'next',card:'bogus',skill:{}}});
  assert.deepEqual(JSON.parse(raw).table.choices[1],B('next'));
  room.send('lock',{choice:B('next')});assert.equal(view.s.round,2);
  tick();assert.equal(view.s.phase,'act');tick();assert.equal(view.s.phase,'report');
});
