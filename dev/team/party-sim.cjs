// 星鴻大富翁平衡模擬：node dev/team/party-sim.cjs [局數] [從第幾局開始]
global.window=global;
for(const f of ['data','richman/party-map','richman/party']) require('../../js/'+f+'.js');
const X=window.Q.Party, M=window.Q.PartyMap, games=+process.argv[2]||1000, from=+process.argv[3]||0;
const win={}, seen={}, count={}, totals=[], stand=Array(M.tiles.length).fill(0); let lead=0, change=0, acts=0, first=0, owned=0, fees=0, max=0;
for(let g=from;g<from+games;g++){
  let r=(g*2654435761)>>>0; const pool=[...X.COLLEAGUES], chars=[];
  while(chars.length<4){r=(Math.imul(r,1664525)+1013904223)>>>0;chars.push(pool.splice(Math.floor(r/4294967296*pool.length),1)[0]);}
  let s=X.create(chars,g*48271+11), half=null, top=null, paid=0;
  while(s.ask.k!=='over'){
    const id=X.cpu(s);
    s=X.act(s,id);acts++;
    if(id.startsWith('way'))count['走'+M.WAYS[id.slice(4)]]=(count['走'+M.WAYS[id.slice(4)]]||0)+1;
    for(const e of s.events){
      const k=e.k==='event'?'event:'+e.n:e.k==='ult'?'ult:'+s.players[e.i].c:e.k==='card'?'card:'+e.c:e.k==='spot'?'spot:'+e.id:e.k==='god'?'神明:'+X.god({k:e.g,big:e.big}).n:e.k==='npc'?'路人:'+X.FOLKS[e.what].n:e.k==='hire'?'請'+X.HIRES[e.who].n:e.k==='perk'?'效果:'+(e.c||e.g):e.k==='gain'&&e.why==='salary'?'經過公司':e.k;
      count[k]=(count[k]||0)+1;
      if(e.k==='pay'&&e.why==='toll'){count.toll=(count.toll||0)+1;paid||=s.round;fees+=e.amt;max=Math.max(max,e.amt);}
      if(e.k==='turn'){const q='騎著:'+(X.RIDES[s.players[e.i].ride]?.n||'走路');count[q]=(count[q]||0)+1;stand[s.players[e.i].pos]++;if(e.i===0){const now=X.rank(s)[0].i;if(top!=null&&now!==top)change++;top=now;if(e.round===6)half=now;}}
    }
  }
  const order=X.rank(s);
  if(order[0].i===half)lead++;
  first+=paid||X.ROUNDS;owned+=s.lots.filter(l=>l.owner!=null).length;
  order.forEach((p,k)=>{seen[p.c]=(seen[p.c]||0)+1;if(!k)win[p.c]=(win[p.c]||0)+1;totals.push([k,p.total]);});
}
const avg=a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length), pct=n=>(n*100).toFixed(0)+'%', per=k=>(count[k]||0)/count.turn;
console.log('每局決定數',(acts/games).toFixed(0),' 第一名換人',(change/games).toFixed(1),' 第六輪領先者奪冠',pct(lead/games),' 首次過路費第',(first/games).toFixed(1),'輪  終局有主',pct(owned/games/26));
console.log('每回合　踩到別人',pct(per('toll')+per('duel')),' 搶夥伴',pct(per('steal')),' 紅包',pct(per('open')),' 地標',pct(Object.keys(count).filter(k=>k.startsWith('spot')).reduce((n,k)=>n+per(k),0)),' 平均過路費',Math.round(fees/count.toll),'最高',max);
console.log('各名次總資產',[0,1,2,3].map(k=>avg(totals.filter(t=>t[0]===k).map(t=>t[1]))).join(' / '));
console.log('角色勝率',Object.keys(seen).sort().map(c=>c+' '+pct((win[c]||0)/seen[c])).join('  '));
console.log('每局次數',Object.entries(count).sort((a,b)=>b[1]-a[1]).map(([k,n])=>k+' '+(n/games).toFixed(1)).join('  '));
