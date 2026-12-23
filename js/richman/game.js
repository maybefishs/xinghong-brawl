// Authoritative rules for the Changhua board. No DOM, clock, storage or network.
(function (Q) {
  'use strict';
  const districts = [
    ['北彰化', '每四輪多一張人脈', 'office hemei shengang xianxi'],
    ['鹿港生活圈', '合作多賺 $300', 'lukang fuxing xiushui puyan'],
    ['八卦山沿線', '整租成交多賺 $500', 'huatan fenyuan dacun yuanlin'],
    ['中彰化', '每輪多收 $200', 'xihu puxin yongjing tianwei'],
    ['南彰化', '每四輪免費直達', 'shetou tianzhong ershui beidou xizhou'],
    ['西南海線', '每四輪開發兩戶', 'fangyuan erlin dacheng zhutang pitou'],
  ];
  const order = 'shengang hemei office fenyuan huatan dacun yuanlin shetou tianzhong ershui xizhou zhutang dacheng fangyuan erlin pitou beidou yongjing tianwei puxin xihu puyan xiushui fuxing lukang xianxi'.split(' ');
  const towns = order.map(id => {
    const t = Q.WR.PLACES.find(x => x.township && x.id === id);
    return { id, name: t.sub || t.n, zone: districts.findIndex(d => d[2].split(' ').includes(id)) };
  });
  const roles = {
    ami: ['AI 拖鞋', '轉介紹多一條路', '指定目的地，不花直達券'],
    niu: ['聽不到', '擋掉第一次人物損失', '免費守一區'],
    geng: ['紫微斗數', '提早一輪掌握下一場變局', '看兩條路的隱藏情報'],
    jing: ['退件重送', '社宅案件多賺 $300', '換一個特殊案，免人物損失'],
    xin: ['補一槍', '搶輸多拿 $300', '搶輸可在下一輪直達反攻'],
    xian: ['慢半拍', '連守四輪每區獎 $50', '最多 $400 收入延兩輪，領 1.5 倍'],
    wen: ['發起活動', '合作時多賺 $600', '指定一人下輪一起接龍'],
    qi: ['網紅帶看', '獨自抵達熱區多賺 $200', '把目的地變成熱門區'],
    kai: ['給你選擇', '每四輪多一條路', '下輪開兩件公開特案'],
  };
  const markets = [
    ['園區徵才潮', '和美一帶開發獎勵 $800', 0],
    ['鹿港廟會', '鹿港生活圈合作加 $1,000', 1],
    ['田尾花季', '中彰化代租多 $800', 3],
    ['颱風預報', '接修繕轉介賺 $2,000，略過無損失'],
    ['新社區交屋', '直達新案，最多開發三戶'],
    ['畢業搬家潮', '合作雙方多 $500，開啟接龍'],
    ['房東聚餐', '有人脈可換 $2,400'],
    ['月底衝刺', '最高管理戶數增幅獎 $1,500，並列均分'],
  ];
  // Each encounter has two delayed outcomes. Only the host sees the hidden trait.
  const people = [
    ['先給你試一間。','大房東再委託兩戶', '屋主改成自己租'],
    ['女兒那邊我處理。','家人介紹另一案', '家人反悔，白跑一趟'],
    ['同事也在找房子。','同事整批入住', '同事都改住公司宿舍'],
    ['我已經出門了。','臨時帶朋友來簽約', '等到打烊，對方沒來'],
    ['冷氣應該還能用。','房東主動換新機', '冷氣壞了，得處理修繕'],
    ['整棟都能管理嗎？','投資客追加委託', '投資客臨時收手'],
    ['我只住一學期。','同學接手租約', '房客提早退租'],
    ['可以帶貓嗎？','貓友介紹新客', '房東沒同意養貓'],
    ['我還有幾間老屋。','老屋整理好了', '漏水，暫停招租'],
    ['我在附近開店。','店家轉介員工', '店面搬遷，取消看房'],
    ['週末可以搬嗎？','提前完成點交', '搬家公司改期'],
    ['隔壁也想找你。','鄰居追加兩戶', '隔壁已經租掉了'],
  ];
  const labels = ['社宅代管','社宅包租','商業整租'];
  const startCash=3000;
  const durations = {route:20, act:30, report:12};
  const at = t => towns[t].name;
  const name = p => Q.CHARS.find(c => c.id === p.c).def;
  const rand = (s,n) => {
    s.rng = (Math.imul(s.rng,1664525) + 1013904223) >>> 0;
    return Math.floor(s.rng / 4294967296 * n);
  };
  function draw(s, list, n) {
    const bag = list.slice();
    return Array.from({length:Math.min(n,bag.length)}, () => bag.splice(rand(s,bag.length),1)[0]);
  }
  const all = towns.map((_,i) => i);
  const units = (s,i) => s.lots.reduce((n,l)=>n+l.filter(v=>v===i).length,0);
  const rent = n => Math.min(n,6)*500 + Math.max(0,n-6)*300;
  const sign = (s,t) => s.signs[t];
  const flags = (s,i) => s.signs.filter(x=>x===i).length;
  const rank = s => s.players.slice().sort((a,b)=>compare(s,a,b));
  function compare(s,a,b) {
    return b.cash-a.cash || units(s,b.i)-units(s,a.i) || flags(s,b.i)-flags(s,a.i);
  }
  const zone = (p,z) => p.zones.find(x=>x.z===z)?.count || 0;
  const bonus = (p,z) => zone(p,z)>=3 ? 2 : zone(p,z) ? 1 : 0;
  function update(s) {
    s.signs = s.lots.map((l,t)=>{
      const live = [...new Set(l)];
      const count = i=>l.filter(v=>v===i).length;
      const top = live.filter(i=>live.every(j=>count(i)>=count(j)));
      return top.length===1 ? top[0] : top.includes(s.signs[t]) ? s.signs[t] : null;
    });
    for(const p of s.players) {
      const z = districts.map((_,z)=>({z,count:s.signs.filter((v,t)=>v===p.i && towns[t].zone===z).length}));
      p.zones = z.filter(x=>x.count>=2).sort((a,b)=>b.count-a.count||a.z-b.z).slice(0,2);
    }
  }
  function create(chars, rounds, seed) {
    if(![8,16,24].includes(rounds) || chars.length<2 || chars.length>8 ||
      new Set(chars).size!==chars.length || !chars.every(c=>Object.hasOwn(roles,c))) throw Error('無效的對局配置');
    const s = {rng:seed>>>0, rounds, round:0, lots:all.map(()=>[]), signs:[], recent:all.map(()=>[]),
      pairs:[], pending:[], log:[], history:[], schedule:{}, special:[], hot:[], news:null};
    const start = rand(s,26);
    const spawn = draw(s,chars.map((_,i)=>i),chars.length);
    s.first=rand(s,chars.length);
    s.players = chars.map((c,i)=>{
      const pos=(start+Math.floor(spawn[i]*26/chars.length))%26;
      s.lots[pos].push(i);
      return {i,c,pos,cash:startCash,cards:2,tickets:2,ready:1,extra:[],hold:{},zones:[],immune:c==='niu',
        stats:{raid:0,help:0,betray:0,come:0,deal:0}, foes:chars.map(()=>0)};
    });
    s.hot = draw(s,all,3);
    const events = draw(s,markets.map((_,i)=>i),3);
    [0.31,0.63,0.88].forEach((f,i)=>s.schedule[Math.round(rounds*f)] = events[i]);
    update(s);
    next(s);
    return s;
  }
  function next(s) {
    s.round++;
    s.phase='route';
    s.dice=[rand(s,6)+1,rand(s,6)+1];
    s.market=s.schedule[s.round] ?? -1;
    s.warning=s.schedule[s.round+1] ?? -1;
    s.special=s.publicNext||[];
    s.publicNext=[];
    s.pairs=s.pairs.filter(a=>a.when===s.round);
    s.hotNow=s.hot.slice();
    s.site=rand(s,26);
    s.priority=(s.first+s.round-1)%s.players.length;
    s.offers=all.map(()=>({person:rand(s,people.length),type:rand(s,3),good:rand(s,100)<60,wait:rand(s,3)+2}));
    for(const p of s.players){
      p.route=null;
      p.extra=p.extra.filter(x=>x.when===s.round);
      if(s.round%4===0){
        p.cards=Math.min(3,p.cards+bonus(p,0));
        if(p.c==='kai') extra(s,p,s.round,1);
      }
    }
  }
  function extra(s,p,when,n){
    if(when<=s.rounds) for(const t of draw(s,all,n)) p.extra.push({t,when});
  }
  function routes(s,p) {
    const a=[{id:'go',t:(p.pos+s.dice[0])%26,label:'前進 '+s.dice[0]},
      {id:'back',t:(p.pos+26-s.dice[1])%26,label:'後退 '+s.dice[1]}];
    if(s.round===2 && s.players.length===2){
      const t=s.lots.findIndex(l=>l.some(i=>i!==p.i));
      if(t>=0) a.push({id:'visit',t,label:'拜訪對手'});
    }
    for(const {t} of p.extra) a.push({id:'ref'+t,t,label:'轉介紹'});
    s.pairs.forEach((x,k)=>{
      if(x.ids.includes(p.i)) a.push({id:'pair'+k,t:x.t,label:'搬家接龍',pair:k});
    });
    for(const t of s.special) a.push({id:'open'+t,t,label:'公開特案'});
    if(s.market===4) a.push({id:'estate',t:s.site,label:'新社區'});
    const free = zone(p,4) && s.round%(bonus(p,4)===2?3:4)===0;
    if(free || p.tickets || (p.c==='ami' && p.ready<=s.round)){
      for(const t of all) a.push({id:'to'+t,t,label:free?'南彰化快線':p.c==='ami' && p.ready<=s.round?'AI 拖鞋':'直達券',
        cost:free?'free':p.c==='ami' && p.ready<=s.round?'skill':'ticket'});
    }
    return a;
  }
  function move(s,choices) {
    if(s.phase!=='route') throw Error('已移動');
    const picked=s.players.map(p=>routes(s,p).find(x=>x.id===choices[p.i]));
    if(picked.some(x=>!x)) throw Error('無效路線');
    for(const p of s.players){
      const r=picked[p.i];
      p.from=p.pos; p.pos=r.t; p.route=r;
      if(r.cost==='skill') p.ready=s.round+4;
      if(r.cost==='ticket') p.tickets--;
    }
    s.phase='act';
  }
  function partners(s,p) {
    return [...new Set(s.lots[p.pos])].filter(i=>i!==p.i);
  }
  const income=(s,p)=>rent(units(s,p.i))+bonus(p,3)*200;
  const helpPay=(s,p,q)=>[
    1200+bonus(p,1)*300+(p.c==='wen'?600:0)+(s.market===1 && towns[p.pos].zone===1?1000:s.market===5?500:0),
    (s.market===5?1000:500)+(q.c==='wen'?600:0)
  ];
  const riskPay=[900,1300], loss=[300,500];
  function actions(s,p,retry=false) {
    const a=[], t=p.pos, lot=s.lots[t], left=s.rounds-s.round;
    const add=(id,label,detail)=>a.push({id,label,detail});
    if(p.route?.pair!=null){
      const x=s.pairs[p.route.pair], other=s.players[x.ids.find(i=>i!==p.i)];
      if(other.route?.pair!==p.route.pair) add('solo','獨自成交','對方沒來，領 $1,500');
      else {
        add('share','跟'+name(other)+'分','同意各 $1,500，被搶剩 $500');
        add('take','偷偷獨拿','獨拿 $2,500，都搶只剩 $300');
      }
      return a;
    }
    if(lot.length<3) add('build',lot.includes(p.i)?'加開分店':'插旗開發','每輪收租 · 剩 '+(left+1)+' 次');
    add('cash','一般代租','+$'+(s.market===2 && towns[t].zone===3?2300:1500)+' · 人脈 +1');
    if(lot.includes(p.i) && left) add('ref','轉介紹','人脈 +1 · 下輪多一條路');
    for(const i of partners(s,p)){
      add('raid'+i,'搶'+name(s.players[i])+'一戶','沒守就搶到，失敗拿補貼');
      const pay=helpPay(s,p,s.players[i]);
      add('help'+i,'找'+name(s.players[i])+'合作','你 +$'+pay[0]+' · 對方 +$'+pay[1]);
    }
    if(s.market===3) add('repair','修繕轉介','+$2,000');
    if(s.market===6 && p.cards) add('party','參加聚餐','人脈 −1 · +$2,400');
    if(s.round>=3 && (s.hotNow.includes(t) || s.special.includes(t) || s.market===4 || (t+s.round)%3===0)) {
      const type=(s.offers[t].type+Number(retry))%3;
      const fee=riskPay[type]+(p.c==='jing'?300:0);
      if((type!==1 || (left>=2 && (lot.includes(p.i)||lot.length<3))) && (type!==2 || p.cash>=1200))
        add('deal',labels[type],['+$'+fee+(left?' · 轉介紹':''),'+$'+fee+' · 持有兩輪成功再領 $2,000','投入 $1,200 · 成功淨賺 $'+(2800+bonus(p,2)*500)][type]);
    }
    return a;
  }
  function skills(s,p,id) {
    if(p.ready>s.round) return [];
    const other = s.players.filter(q=>q!==p);
    switch(p.c){
      case 'niu': return s.lots.flatMap((l,t)=>l.includes(p.i)?['guard'+t]:[]);
      case 'jing': return id==='deal' && actions(s,p,true).some(a=>a.id==='deal')?['jing']:[];
      case 'xin': return id.startsWith('raid') && s.round<s.rounds?['xin']:[];
      case 'xian': return s.round+2<=s.rounds?['xian']:[];
      case 'wen': return s.round<s.rounds?other.map(q=>'wen'+q.i):[];
      case 'qi': return !s.hotNow.includes(p.pos)?['qi']:[];
      case 'kai': return s.round<s.rounds?['kai']:[];
      default: return [];
    }
  }
  function valid(s,p,c){
    if(!c || typeof c.id!=='string' || typeof c.card!=='string' || typeof c.skill!=='string') return false;
    if(s.phase==='route') return !c.card && routes(s,p).some(r=>r.id===c.id) &&
      (!c.skill || (p.c==='geng' && c.skill==='geng' && p.ready<=s.round));
    if(s.phase!=='act' || !actions(s,p,c.skill==='jing').some(a=>a.id===c.id)) return false;
    if(c.skill && !skills(s,p,c.id).includes(c.skill)) return false;
    if(c.id==='deal' && (s.offers[p.pos].type+Number(c.skill==='jing'))%3===2 && p.cash<1200) return false;
    if(!c.card) return true;
    if(p.cards<1+Number(c.id==='party') || c.skill.startsWith('guard')) return false;
    return c.card==='boost'?c.id.startsWith('raid'):s.lots.some((l,t)=>c.card==='guard'+t && l.includes(p.i));
  }
  const blank = id => ({id,card:'',skill:''});
  function settle(s,choices) {
    if(s.phase!=='act'||s.players.some(p=>!valid(s,p,choices[p.i]))) throw Error('無效行動');
    const ps=s.players, turn=s.round, last=turn===s.rounds, log=s.log=[];
    const before=ps.map(p=>({u:units(s,p.i),cash:p.cash,rank:ps.filter(q=>compare(s,q,p)<0).length}));
    const order=ps.slice(s.priority).concat(ps.slice(0,s.priority));
    const logAt=(t,msg)=>{
      log.push(at(t)+' · '+msg);
      s.recent[t]=['第'+turn+'輪 '+msg,...s.recent[t]].slice(0,3);
    };
    const give=(p,amount,msg,t=p.pos)=>{
      p.cash+=amount;
      logAt(t,name(p)+' '+msg+' '+(amount<0?'−':'+')+'$'+Math.abs(amount));
    };
    const cards=p=>p.cards=Math.min(3,p.cards+1);
    const chain=(i,j,depth=1)=>{
      if(last || depth>3 || s.pairs.some(x=>x.when===turn+1 && x.ids.includes(i) && x.ids.includes(j))) return;
      const t=draw(s,all.filter(t=>t!==ps[i].pos && t!==ps[j].pos),1)[0];
      s.pairs.push({ids:[i,j],depth,t,when:turn+1});
      logAt(t,name(ps[i])+'、'+name(ps[j])+' 下輪可接龍');
    };
    const gated=new Set(), raids=[], builds=[];
    for(const p of order){
      const c=choices[p.i];
      if(c.card) p.cards--;
      if(c.skill) p.ready=turn+4;
      const guard=[c.card,c.skill].find(x=>x.startsWith('guard'));
      if(guard) gated.add(p.i+'/'+guard.slice(5));
      if(c.skill==='qi') s.hotNow.push(p.pos);
      if(c.skill==='kai') s.publicNext=draw(s,all,2);
      if(c.skill.startsWith('wen')) chain(p.i,+c.skill.slice(3));
      if(c.id.startsWith('raid')) raids.push(p);
    }
    const taken=new Set(), blocked=new Set();
    for(const p of raids.sort((a,b)=>Number(choices[b.i].card==='boost')-Number(choices[a.i].card==='boost'))){
      const t=p.pos,c=choices[p.i],j=+c.id.slice(4), defender=ps[j], key=j+'/'+t;
      if(taken.has(t) || gated.has(key)){
        if(!taken.has(t) && !blocked.has(t)){
          blocked.add(t);
          if(!c.card) give(defender,500,'守住地盤',t);
          else logAt(t,name(defender)+' 抵銷強攻');
        }
        give(p,p.c==='xin'?800:500,(taken.has(t)?'別人先得手':'被守住')+'，補貼');
        if(c.skill==='xin') p.extra.push({t,when:turn+1});
      }else{
        const l=s.lots[t];
        l[l.indexOf(j)]=p.i;
        taken.add(t);
        p.stats.raid++; defender.foes[p.i]++;
        logAt(t,name(p)+' 搶走 '+name(defender)+' 一戶');
        if(!l.includes(j) && !last) defender.extra.push({t,when:turn+1});
      }
    }
    for(const key of gated){
      const [i,t]=key.split('/').map(Number);
      if(!raids.some(p=>p.pos===t && choices[p.i].id==='raid'+i)) logAt(t,name(ps[i])+' 撲空，沒人來搶');
    }
    for(const p of order){
      const i=p.i,t=p.pos,c=choices[i],id=c.id,z=towns[t].zone, event=s.market;
      const add=amount=>builds.push({p,t,amount});
      if(id==='build'){
        const multi=zone(p,5) && turn%(bonus(p,5)===2?3:4)===0;
        add(event===4 && t===s.site ? 3 : multi ? 2 : 1);
      }else if(id==='cash'){
        give(p,event===2 && z===3?2300:1500,'代租'); cards(p);
      }else if(id==='ref'){
        cards(p); extra(s,p,turn+1,p.c==='ami'?2:1);
        logAt(t,name(p)+' 取得轉介紹');
      }else if(id.startsWith('help')){
        const j=+id.slice(4), q=ps[j];
        const [a,b]=helpPay(s,p,q);
        give(p,a,'合作帶看');
        give(q,b,'與'+name(p)+'分潤',t);
        p.stats.help++; q.stats.help++;
        chain(i,j);
      }else if(p.route.pair!=null){
        const x=s.pairs[p.route.pair], j=x.ids.find(n=>n!==i), other=choices[j].id;
        const profit=id==='solo'?1500:id==='share'?(other==='share'?1500:500):(other==='take'?300:2500);
        if(id==='take') p.stats.betray++;
        if(id==='share' && other==='share' && i<j) chain(i,j,x.depth+1);
        give(p,profit,id==='solo'?'獨自成交':id==='take'?'獨拿':'分案');
      }else if(id==='party'){
        p.cards--; give(p,2400,'聚餐簽約');
      }else if(id==='repair') give(p,2000,'轉介修繕');
      else if(id==='deal'){
        const o=s.offers[t], k=(o.type+Number(c.skill==='jing'))%3;
        const due=turn+Math.min(s.rounds-turn,o.wait);
        const win=o.good || c.skill==='jing', safe=!win && p.immune;
        if(safe) p.immune=false;
        if(k===2) give(p,-1200,'整租投入');
        else give(p,riskPay[k]+(p.c==='jing'?300:0),labels[k]);
        if(k===0) extra(s,p,turn+1,p.c==='ami'?2:1);
        if(k===1 && s.lots[t].length<3) add(1);
        s.pending.push({i,t,due:k===1?turn+2:due,from:turn,hold:k===1,
          msg:safe?'聽不到，免除損失':people[o.person][win?1:2], more:win && [0,5,11].includes(o.person),
          amount:win?[800,2000,4000+bonus(p,2)*500][k]:safe?(k===2?1200:0):k===2?0:-loss[k]});
      }
      if(s.hotNow.includes(t)){
        const alone=ps.filter(q=>q.pos===t).length===1;
        give(p,400+(p.c==='qi'&&alone?200:0),'熱門區');
      }
    }
    for(const {p,t,amount} of builds){
      const n=Math.min(3-s.lots[t].length,amount);
      if(!n){ give(p,500,'額滿補貼'); continue; }
      for(let a=0;a<n;a++) s.lots[t].push(p.i);
      logAt(t,name(p)+' 掛牌 +'+n+' 戶');
      if(s.market===0 && towns[t].zone===0) give(p,800,'徵才潮');
    }
    for(const e of s.pending){
      if(e.hold && !s.lots[e.t].includes(e.i)) e.broken=true;
      if(e.due!==turn) continue;
      const p=ps[e.i];
      const money=e.broken?0:Math.max(-p.cash,e.amount);
      give(p,money,'第'+e.from+'輪・'+(e.broken?'未守滿兩輪':e.msg),e.t);
      if(e.more && !e.broken) for(let n=0;n<2 && s.lots[e.t].length<3;n++) s.lots[e.t].push(p.i);
      p.stats.deal=Math.max(p.stats.deal,money);
    }
    s.pending=s.pending.filter(e=>e.due>turn);
    update(s);
    const growth=ps.map(p=>units(s,p.i)-before[p.i].u);
    const winners=ps.filter(p=>growth[p.i]===Math.max(...growth) && growth[p.i]>0);
    if(s.market===7) for(const p of winners) give(p,Math.floor(1500/winners.length),'月底衝刺');
    for(const p of ps){
      const i=p.i;
      for(const t of all){
        p.hold[t]=s.lots[t].includes(i)?(p.hold[t]||0)+1:0;
        if(p.c==='xian' && p.hold[t] && p.hold[t]%4===0) give(p,50,'長期持有',t);
      }
      p.income=income(s,p);
      p.cash+=p.income;
      if(choices[i].skill==='xian'){
        const n=Math.min(400,Math.max(0,p.cash-before[i].cash));
        give(p,-n,'保留收益');
        s.pending.push({i,t:p.pos,due:turn+2,amount:Math.floor(n*1.5),from:turn,msg:'慢半拍回款'});
      }
      p.delta=p.cash-before[i].cash;

    }
    for(const p of ps) p.line=log.filter(m=>m.includes(name(p)));
    for(const p of ps) p.stats.come=Math.max(p.stats.come,before[p.i].rank-ps.filter(q=>compare(s,q,p)<0).length);
    s.history.push(ps.map(p=>p.cash));
    s.phase=last?'end':'report';
  }
  // Decisions use only visible information. The seed is advanced by the host.
  function bot(s,p,style=0) {
    if(s.phase==='route'){
      const options=routes(s,p), basic=options.filter(r=>!r.cost);
      if(basic.some(r=>r.id==='visit') && rand(s,3)) return blank('visit');
      const special=basic.find(r=>r.pair!=null || r.id==='estate');
      if(special && (special.id==='estate'||rand(s,4)===0)) return blank(special.id);
      const list=rand(s,6) ? basic : options;
      const weight=r=>(s.hot.includes(r.t)?3:0)+(s.lots[r.t].length<3?2:0)+
        (s.lots[r.t].some(i=>i!==p.i)?(style===1?6:2):0)+rand(s,6);
      return blank(list.map(r=>[r,weight(r)]).sort((a,b)=>b[1]-a[1])[0][0].id);
    }
    const weights={build:s.rounds-s.round>2?9:2,cash:p.cards?4:7,deal:7,help:style===2?8:5,
      raid:style===1?12:7,ref:style===3?7:1,share:7,take:6,repair:7,party:6,solo:1};
    const list=actions(s,p).filter(a=>valid(s,p,blank(a.id)));
    const rate=a=>weights[a.id.replace(/\d+$/,'')]+rand(s,9);
    const c=blank(list.map(a=>[a,rate(a)]).sort((a,b)=>b[1]-a[1])[0][0].id);
    const endangered=psThreats(s,p);
    if(endangered.length && rand(s,4)){
      const key='guard'+endangered[rand(s,endangered.length)];
      if(!p.cards && skills(s,p,c.id).includes(key)) c.skill=key;
      else if(p.cards>Number(c.id==='party')) c.card=key;
    }else if(p.cards && c.id.startsWith('raid') && s.players.some(q=>q!==p && q.pos===p.pos)) c.card='boost';
    const uses=skills(s,p,c.id).filter(k=>!k.startsWith('guard'));
    const skill=uses.length>1?uses[rand(s,uses.length)]:uses[0];
    if(skill && (p.c!=='qi' || rand(s,3)===0) && valid(s,p,{...c,skill})) c.skill=skill;
    return c;
  }
  function psThreats(s,p){
    return all.filter(t=>s.lots[t].includes(p.i) && s.players.some(q=>q!==p && q.pos===t));
  }
  Q.Rich={startCash,create,move,settle,next,bot,valid,blank,actions,routes,skills,rank,compare,at,name,units,rent,income,flags,sign,
    update,psThreats,roles,districts,towns,markets,people,labels,durations};
})(window.Q);
