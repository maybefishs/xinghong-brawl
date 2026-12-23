const test=require('node:test'), assert=require('node:assert/strict');
global.window=global;
for(const f of ['data','town-map','world/items','world/rules','richman/game','richman/tianxia'])require('../js/'+f+'.js');
const X=window.Q.Tianxia;
const CHARS=Object.keys(X.traits);

function game(seed,n=4){
  let s=X.create(CHARS.slice(seed%5,seed%5+n),seed*7919+1), steps=0;
  const seen={};
  while(s.phase!=='over'){
    const id=X.cpu(s);
    s=X.act(s,id);
    seen[id.split(':')[0]]=(seen[id.split(':')[0]]||0)+1;
    for(const p of s.players){
      assert(p.luck>=0&&p.peek>=0,'福氣或看穿變負數');
      assert(s.time>=0&&s.time<=4);
    }
    for(const l of s.lots)if(l.type==='land'){
      assert(l.trust.every(v=>v>=0&&v<=3),'信任超出範圍');
      assert.equal(l.owner==null,l.status==null,'有主沒狀態');
    }
    assert(++steps<4000,'對局沒有結束');
  }
  return {s,seen};
}

test('天下：二到四人模擬都會結束且數值合法',()=>{
  for(let seed=1;seed<=300;seed++)game(seed,2+seed%3);
});

test('天下：非法動作被拒，重擲花福氣且回到擲骰前',()=>{
  let s=X.create(['ami','niu'],5);
  assert.throws(()=>X.act(s,'end'));
  assert.throws(()=>X.act(s,'visit:0'));
  s=X.act(s,'roll');
  const luck=s.players[0].luck, from=X.create(['ami','niu'],5).players[0].pos;
  const again=X.act(s,'reroll');
  assert.equal(again.players[0].luck,luck-1);
  assert.equal(again.players[0].pos,(from+again.dice[0])%again.lots.length);
});

test('天下：突發狀況兩回合沒處理就解約',()=>{
  let s=X.create(['ami','niu'],9);
  const t=s.lots.findIndex(l=>l.type==='land');
  Object.assign(s.lots[t],{owner:0,status:'done',mode:'social',problem:{type:0,age:0}});
  for(let turn=0;turn<4;turn++){s.phase='act';s.players[s.turn].pos=t===0?1:0;s=X.act(s,'end');}
  assert.equal(s.lots[t].owner,null);
});

test('天下：鐵桿型不能搶',()=>{
  const s=X.create(['ami','niu'],11);
  const t=s.lots.findIndex(l=>l.type==='land');
  Object.assign(s.lots[t],{owner:1,status:'done',mode:'social',persona:'loyal'});
  s.phase='act';s.time=3;s.players[0].pos=t;
  assert(!X.actions(s).some(a=>a.kind==='poach'));
  s.lots[t].persona='compare';
  assert(X.actions(s).some(a=>a.kind==='poach'));
});
