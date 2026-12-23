const assert=require('node:assert/strict');
global.window=global;
for(const f of ['data','town-map','world/items','world/rules','richman/game']) require('../../js/'+f+'.js');
const R=Q.Rich;
const turns=Number(process.argv[2]||2500);
for(const size of [2,4,6,8]){
  const wins={}, bySeat=Array(size).fill(0), byStart=Array(26).fill(0), samples=byStart.slice();
  let mid=0, clash=0;
  for(let j=0;j<turns;j++){
    const keys=Object.keys(R.roles);
    let seed=j*34211+size;
    const ids=Array.from({length:size},()=>keys.splice(Math.floor(((seed=(Math.imul(seed,22695477)+1)>>>0)/4294967296)*keys.length),1)[0]);
    const s=R.create(ids,[8,16,24][j%3],seed);
    const starts=s.players.map(p=>p.pos);
    starts.forEach(t=>samples[t]++);
    const style=Math.floor(j/3)%4;
    let leader, met=false;
    while(s.phase!=='end'){
      R.move(s,s.players.map(p=>R.bot(s,p,style).id));
      if(s.round<=3 && s.players.some(p=>s.lots[p.pos].some(i=>i!==p.i) || s.players.some(q=>q!==p && p.pos===q.pos)))met=true;
      R.settle(s,s.players.map(p=>R.bot(s,p,style)));
      assert(s.lots.every(l=>l.length<=3 && l.every(i=>s.players[i])));
      assert(s.players.every(p=>p.cash>=0 && p.cards>=0 && p.cards<=3 && Number.isSafeInteger(p.cash)));
      if(s.round===s.rounds/2) leader=R.rank(s)[0].i;
      if(s.phase==='report')R.next(s);
    }
    assert.equal(s.pending.length,0);
    const p=R.rank(s)[0];
    mid+=Number(leader===p.i);clash+=Number(met);
    bySeat[p.i]++;byStart[starts[p.i]]++;
    for(const q of s.players){
      const v=wins[q.c]||={w:0,n:0};v.n++;v.w+=Number(q===p);
    }
  }
  const pct=n=>(n*100/turns).toFixed(1);
  const spawn=byStart.map((w,t)=>100*w/samples[t]);
  console.log(JSON.stringify({size,games:turns,mid:pct(mid),clash:pct(clash),seat:bySeat.map(pct),
    spawnSpread:+(Math.max(...spawn)-Math.min(...spawn)).toFixed(1),win:Object.fromEntries(Object.entries(wins).map(([k,v])=>[k,(100*v.w/v.n).toFixed(1)]))}));
}
