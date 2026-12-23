// 同步擲骰。房主先依落地前的地契一次轉帳，再處理買地、升級和翻牌。
(function(Q){
  'use strict';
  const R=Q.Rich, size=R.towns.length;
  const prices=[1000,800,1200], tolls=[0,600,1400,2600], startCash=5000, salary=1600;
  const sites={1:'機會',5:'命運',9:'機會',14:'命運',18:'機會',22:'命運'};
  const cards={
    機會:[
      ['鹿港老街包場','劇組租下場地拍戲',1600],
      ['彰化肉圓團購','幫全公司訂午餐，拿到回饋金',800],
      ['老闆多給一天假','下次踩到別人的地，免付一次過路費','shield'],
      ['木工師傅來幫忙','免費幫一塊地蓋一層樓','build'],
      ['田尾花季','遊客搶著訂房，收到一筆訂金',1200],
      ['驗屋抓漏','提前發現漏水，先付檢測費',-400]
    ],
    命運:[
      ['颱風掀屋頂','緊急叫師傅來補屋頂',-1200],
      ['鑰匙掉進水溝','半夜請鎖匠來開門',-400],
      ['冷氣罷工','房客熱到打來，連夜換冷氣',-800],
      ['員林夜市抽中頭獎','摸彩券中了現金大獎',2000],
      ['高鐵站撿到皮夾','失主回來了，送你答謝金',600],
      ['房東請客','送你一張免付過路費的招待券','shield']
    ]
  };
  const rand=(s,n)=>{s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;return Math.floor(s.rng/4294967296*n);};
  const level=(s,t)=>s.lots[t].length;
  const owner=(s,t)=>s.lots[t][0];
  const toll=(s,t)=>tolls[level(s,t)];
  const worth=(s,p)=>s.lots.reduce((n,l)=>l[0]===p.i?prices.slice(0,l.length).reduce((v,c)=>v+c,n):n,p.cash);
  const compare=(s,a,b)=>worth(s,b)-worth(s,a);
  const rank=s=>s.players.slice().sort((a,b)=>compare(s,a,b));
  function create(chars,rounds,seed){
    if(![8,16,24].includes(rounds)||chars.length<2||chars.length>8||new Set(chars).size!==chars.length||
      !chars.every(c=>Object.hasOwn(R.roles,c)))throw Error('無效的對局配置');
    const s={classic:true,rng:seed>>>0,rounds,round:0,phase:'setup',lots:Array.from({length:size},()=>[]),
      history:[],log:[],recent:Array.from({length:size},()=>[]),players:[]};
    const homes=[0,3,6,10,13,16,19,23], offset=rand(s,homes.length);
    const n=chars.length;
    s.first=rand(s,n);
    for(const [i,c] of chars.entries()){
      const j=(i+s.first)%n, pos=homes[(offset+Math.floor(j*homes.length/n))%homes.length];
      s.players.push({i,c,pos,cash:startCash,shield:false,received:0,paid:0});
      s.lots[pos].push(i);
      if(n<=4)s.lots[homes[(homes.indexOf(pos)+1)%homes.length]].push(i);
    }
    next(s);
    return s;
  }
  function next(s){
    if(!['report','setup'].includes(s.phase)||s.round>=s.rounds)throw Error('無法推進');
    s.round++;s.phase='route';s.priority=(s.first+s.round-1)%s.players.length;
    for(const p of s.players){p.roll=0;p.card=null;p.before=p.cash;p.line=[];p.fee=null;}
    s.log=[];
  }
  function record(s,t,text,...players){
    const msg=R.at(t)+' · '+text;
    s.log.push(msg);s.recent[t]=['第'+s.round+'輪 '+text,...s.recent[t]].slice(0,3);
    for(const p of players)p.line.push(msg);
  }
  function actions(s,p){
    if(s.phase==='route')return ['roll'];
    if(s.phase!=='act')return [];
    if(sites[p.pos])return ['flip'];
    const who=owner(s,p.pos);
    const lv=level(s,p.pos);
    if((who!=null && who!==p.i) || lv>=prices.length || p.cash<prices[lv])return ['pass'];
    return [who==null?'buy':'upgrade','pass'];
  }
  const valid=(s,p,c)=>!!c && c.card==='' && c.skill==='' && actions(s,p).includes(c.id);
  const auto=(s,p)=>R.blank(actions(s,p).at(-1));
  const bot=(s,p)=>R.blank(actions(s,p)[0]);
  function move(s,ids){
    if(s.phase!=='route'||s.players.some(p=>ids[p.i]!=='roll'))throw Error('無效擲骰');
    const credits=s.players.map(()=>0);
    for(const p of s.players){
      p.from=p.pos;p.roll=1+rand(s,6);
      const step=p.pos+p.roll;
      p.pos=step%size;
      if(step>=size){p.cash+=salary;record(s,0,R.name(p)+' 繞完一圈 +$'+salary,p);}
      const j=owner(s,p.pos);
      if(j==null||j===p.i)continue;
      const q=s.players[j],due=toll(s,p.pos),paid=p.shield?0:Math.min(p.cash,due);
      p.fee={j,due,paid,free:p.shield};p.shield=false;
      p.cash-=paid;p.paid+=paid;credits[j]+=paid;
      const note=p.fee.free?'（免付券）':paid<due?'（現金不足）':'';
      record(s,p.pos,R.name(p)+' 付給 '+R.name(q)+' 過路費 $'+paid+note,p,q);
    }
    // 同輪收到的過路費不影響其他人付款上限。
    for(const p of s.players){p.cash+=credits[p.i];p.received+=credits[p.i];}
    s.phase='act';
  }
  function draw(s,p){
    const deck=sites[p.pos], bag=cards[deck];
    const [title,desc,effect]=bag[rand(s,bag.length)];
    let amount=effect, outcome='';
    if(effect==='shield'&&!p.shield){
      p.shield=true;amount=0;outcome='獲得免付券';
    }else if(effect==='build'){
      const places=s.lots.flatMap((l,t)=>l[0]===p.i&&l.length<prices.length?[t]:[]);
      if(places.length){
        const t=places[rand(s,places.length)];
        s.lots[t].push(p.i);amount=0;outcome=R.at(t)+' 升到 '+level(s,t)+' 級';
      }else amount=800;
    }else if(effect==='shield')amount=800;
    if(!outcome){
      amount=Math.max(-p.cash,amount)||0;p.cash+=amount;
      outcome=amount===0?'現金不足，免扣款':(typeof effect==='string'?'改領現金 ':'')+(amount<0?'−':'+')+'$'+Math.abs(amount);
    }
    p.card={deck,title,desc,outcome,amount};
    record(s,p.pos,R.name(p)+' 抽到「'+title+'」'+outcome,p);
  }
  function settle(s,choices){
    if(s.phase!=='act'||s.players.some(p=>!valid(s,p,choices[p.i])))throw Error('無效行動');
    const order=s.players.slice(s.priority).concat(s.players.slice(0,s.priority));
    for(const p of order){
      const t=p.pos,id=choices[p.i].id;
      if(id==='flip')draw(s,p);
      else if(id!=='pass'){
        if(id==='buy' && owner(s,t)!=null){
          record(s,t,R.name(s.players[owner(s,t)])+' 先買到，'+R.name(p)+' 不扣款',p);continue;
        }
        const price=prices[level(s,t)];
        p.cash-=price;s.lots[t].push(p.i);
        record(s,t,R.name(p)+(id==='buy'?' 買地':' 蓋房')+' −$'+price+'，過路費 $'+toll(s,t),p);
      }
    }
    for(const p of s.players)p.delta=p.cash-p.before;
    s.history.push(s.players.map(p=>worth(s,p)));
    s.phase=s.round===s.rounds?'end':'report';
  }
  Q.Classic={create,next,move,settle,valid,auto,bot,actions,sites,prices,tolls,level,owner,toll,worth,rank,compare,salary};
})(window.Q);
