// 星鴻天下規則：單一事實來源，無 DOM。act(s,id) 回傳新狀態。
(function(Q){
  'use strict';
  const T=Q.Rich.towns, SIZE=T.length, ROUNDS=10;
  const temples=['lukang','ershui','fangyuan'], offices=['office','xihu'];
  // 角色固定 6 點：[親和, 細心, 福氣]，開局隨機多 1 點。
  const traits={ami:[2,2,2],xin:[3,1,2],niu:[4,1,1],geng:[1,4,1],jing:[2,3,1],xian:[1,1,4],wen:[3,2,1],qi:[2,1,3],kai:[1,3,2]};
  const traitNames=['親和','細心','福氣'];
  const names=['王阿嬤','陳阿伯','林太太','黃大哥','張小姐','李阿公','吳媽媽','劉老師','蔡老闆','楊阿姨','許叔叔','鄭師傅','謝小姐','洪阿嬤','郭先生','曾太太','廖阿伯','賴大姐','徐醫師','周里民','蘇阿公','葉老闆'];
  // sign：簽約門檻加減。poach：別人來搶時的加減。
  const personas={
    tea:{name:'泡茶型',tip:'拉人聊天很花時間',sign:0,poach:-1,says:['先坐啦，喝杯茶再說。','不急不急，你吃飽沒？','我考慮看看啦。']},
    loyal:{name:'鐵桿型',tip:'認定一家就不換',sign:1,poach:0,says:['我要問我兒子。','之前那家做得很差，我怕了。','我考慮看看啦。']},
    compare:{name:'比價型',tip:'誰條件好跟誰',sign:0,poach:1,says:['隔壁那家說的比你好喔。','你們跟別人差在哪？','不急不急，我多問幾家。']},
    complain:{name:'抱怨型',tip:'苦水多，顧不好就跑',sign:0,poach:0,says:['上次那個房客喔，氣死我。','之前那家做得很差，我怕了。','現在什麼都貴。']},
    warm:{name:'熱心型',tip:'愛幫忙介紹',sign:-1,poach:0,says:['我隔壁也有房子喔。','先坐啦，喝杯茶再說。','年輕人肯跑很好。']},
    shrewd:{name:'精明型',tip:'好簽但事情多',sign:-1,poach:1,says:['稅的部分我比你熟。','條件好，我今天就簽。','你們跟別人差在哪？']}
  };
  // 台詞不分個性：外表跟講的話不代表怎麼做，個性要遇過才知道。
  const quotes=['先坐啦，喝杯茶再說。','不急不急，我再想想。','我考慮看看啦。','我要問我兒子。','之前那家做得很差，我怕了。','你們跟別人差在哪？','隔壁那家說的比你好喔。','上次那個房客喔，氣死我。','現在什麼都貴。','我隔壁也有房子喔。','年輕人肯跑很好。','稅的部分我比你熟。','條件好，我今天就簽。','你吃飽沒？'];
  const problems=['漏水要修','房客欠租','房客想解約','房東想反悔'];
  const fee={social:3,general_mgmt:2,general_lease:6,whole:5};
  const monthly={social:2,general_mgmt:1,general_lease:0,whole:5};
  const WHOLE_COST=4;

  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function rand(s,n){
    s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;
    return Math.floor(s.rng/4294967296*n);
  }
  const die=s=>1+rand(s,6);
  const me=s=>s.players[s.turn];
  const who=p=>Q.CHARS.find(c=>c.id===p.c).def;
  const land=(s,t)=>s.lots[t].type==='land';
  const mine=(s,p)=>s.lots.map((l,t)=>({l,t})).filter(x=>x.l.owner===p.i);
  const place=t=>T[t].name;
  const say=(s,text,tone)=>{s.log.push({text,tone:tone||''});};

  function create(chars,seed){
    if(chars.length<2||chars.length>4||new Set(chars).size!==chars.length||!chars.every(c=>traits[c]))throw Error('角色配置錯誤');
    const s={rng:seed>>>0,round:1,turn:0,phase:'roll',time:0,log:[],dice:[],retry:null,undo:null};
    const pool=names.slice(), keys=Object.keys(personas);
    let bag=[];
    s.lots=T.map(town=>{
      if(temples.includes(town.id))return {type:'temple'};
      if(offices.includes(town.id))return {type:'office'};
      if(!bag.length)bag=keys.slice();
      const persona=bag.splice(rand(s,bag.length),1)[0];
      return {type:'land',name:pool.splice(rand(s,pool.length),1)[0],persona,
        quote:quotes[rand(s,quotes.length)],kind:rand(s,5)<2?'direct':'seek',
        owner:null,status:null,mode:null,trust:chars.map(()=>0),known:chars.map(()=>false),problem:null,chase:0};
    });
    const start=rand(s,SIZE);
    s.players=chars.map((c,i)=>{
      const t=traits[c].slice();t[rand(s,3)]++;
      return {i,c,pos:(start+i*Math.floor(SIZE/chars.length))%SIZE,score:0,traits:t,peek:t[1],luck:t[2],
        debt:0,bonus:0,fails:0,holy:0,refs:[],asked:false,prayed:false,fallback:null};
    });
    begin(s);
    return s;
  }

  function release(s,t){
    const l=s.lots[t];
    Object.assign(l,{owner:null,status:null,mode:null,problem:null,chase:0});
  }
  function refer(s,p,trust){
    const free=s.lots.map((l,t)=>t).filter(t=>land(s,t)&&s.lots[t].owner==null&&!p.refs.includes(t));
    if(!free.length)return null;
    const t=free[rand(s,free.length)], l=s.lots[t];
    l.trust[p.i]=Math.max(l.trust[p.i],trust);p.refs.push(t);
    return t;
  }

  // 回合開始：收代管費、擲突發狀況、同事偶爾報消息。
  function begin(s){
    const p=me(s);
    s.log=[];s.dice=[];s.retry=null;s.undo=null;s.phase='roll';
    s.time=clamp(3-p.debt+p.bonus,1,4);
    if(p.debt)say(s,'昨天加班，今天少 '+p.debt+' 格時間','bad');
    if(p.bonus)say(s,'房東幫你留客人，今天多 '+p.bonus+' 格時間','good');
    p.debt=0;p.bonus=0;p.asked=false;p.prayed=false;p.fallback=null;
    for(const {l,t} of mine(s,p))if(l.problem&&++l.problem.age>=2){
      say(s,place(t)+l.name+'的「'+problems[l.problem.type]+'」拖太久，解約了','bad');
      l.trust[p.i]=0;release(s,t);
    }
    let pay=0;
    for(const {l} of mine(s,p))if(l.status==='done'&&!l.problem)pay+=monthly[l.mode]+(l.persona==='shrewd'&&monthly[l.mode]?1:0);
    if(pay){p.score+=pay;say(s,'代管費入帳，業績 +'+pay,'good');}
    const done=mine(s,p).filter(x=>x.l.status==='done'&&monthly[x.l.mode]);
    for(let n=done.length?1+Math.floor((done.length-1)/3):0;n>0;n--){
      const open=done.filter(x=>!x.l.problem);
      if(!open.length)break;
      const x=open[rand(s,open.length)];
      if(die(s)<=(x.l.persona==='shrewd'?3:2)){
        x.l.problem={type:rand(s,problems.length),age:0};
        say(s,'突發：'+place(x.t)+x.l.name+'「'+problems[x.l.problem.type]+'」','bad');
      }
    }
    if(die(s)===6){
      const hidden=s.lots.map((l,t)=>t).filter(t=>land(s,t)&&!s.lots[t].known[p.i]&&s.lots[t].owner!==p.i);
      if(hidden.length){
        const t=hidden[rand(s,hidden.length)], l=s.lots[t];
        l.known[p.i]=true;
        say(s,'同事傳訊：「欸，'+place(t)+l.name+'是'+personas[l.persona].name+'喔」');
      }
    }
  }

  function arrive(s){
    const p=me(s), l=s.lots[p.pos];
    s.phase='act';
    if(l.type!=='land'||l.owner==null||l.owner===p.i)return;
    const owner=s.players[l.owner], here=place(p.pos)+l.name;
    l.known[p.i]=true;
    if(l.persona==='tea'){
      s.time=Math.max(0,s.time-1);owner.bonus=1;
      say(s,here+'拉你泡茶：你少一格時間，'+who(owner)+'多一格','bad');
    }else if(l.persona==='loyal')say(s,here+'：「我有人顧了啦。」直接關門');
    else if(l.persona==='warm'){
      const t=refer(s,p,1);
      say(s,here+'不換人，但介紹你去找'+(t==null?'別人（沒有空房了）':place(t)+s.lots[t].name),'good');
    }else if(l.persona==='complain')say(s,here+'開始倒苦水'+(l.problem?'：'+who(owner)+'還沒處理他的事！':''));
    else say(s,here+'打量你：「你們能給什麼條件？」');
  }

  // 花時間談事情：信任夠高固定一格，否則擲時間骰。超出的部分算加班。
  function spend(s,cost){
    const p=me(s);
    if(cost>s.time){p.debt=1;s.time=0;say(s,'談太久，算加班','bad');}
    else s.time-=cost;
  }
  function talkTime(s,trust){
    if(trust>=2){spend(s,1);return 1;}
    const cost=die(s)<=3?1:2;spend(s,cost);return cost;
  }
  const passes=(d,need)=>d===6||(d!==1&&d>=need);
  const signNeed=(s,p,t,whole)=>clamp(4-s.lots[t].trust[p.i]+personas[s.lots[t].persona].sign+(whole?2:0)-(p.traits[0]>=3?1:0),2,6);
  const leaseNeed=l=>clamp(4+personas[l.persona].sign-(l.mode==='whole'?0:1),2,5);

  function signed(s,p,t,mode,status){
    const l=s.lots[t];
    Object.assign(l,{owner:p.i,mode,status,chase:0,problem:null});
    l.trust[p.i]=Math.max(1,l.trust[p.i]);
    for(const q of s.players)q.refs=q.refs.filter(x=>x!==t);
    if(status==='done'){p.score+=fee[mode];say(s,'成件！媒合費，業績 +'+fee[mode],'good');}
  }
  function fail(s,p){
    if(++p.fails>=3){p.fails=0;p.luck++;say(s,'連續槓龜，土地公可憐你：福氣 +1','good');}
  }

  const rolled={
    visit(s,p,t,whole){
      const l=s.lots[t], need=signNeed(s,p,t,whole), trust=l.trust[p.i];
      const cost=talkTime(s,trust), d=die(s);
      s.dice=[d];l.known[p.i]=true;
      p.refs=p.refs.filter(x=>x!==t);
      if(!passes(d,need)){
        l.trust[p.i]=Math.min(3,trust+1);
        if(!whole)p.fallback=t;
        say(s,'談了 '+cost+' 格，擲 '+d+'（要 '+need+'）：'+l.name+'沒答應。交情加一顆心','bad');
        fail(s,p);return false;
      }
      p.fails=0;
      say(s,'談了 '+cost+' 格，擲 '+d+'（要 '+need+'）：'+l.name+'點頭了！','good');
      if(whole){
        p.score-=WHOLE_COST;signed(s,p,t,'whole','seek');
        say(s,'整租到手，整修投入業績 '+WHOLE_COST+'，接著要帶看出租');
      }else if(l.kind==='seek'){signed(s,p,t,'social','seek');say(s,'房東簽了，接著要帶看找房客');}
      else{
        const need2=p.traits[1]>=3?2:4, d2=die(s);
        s.dice.push(d2);
        if(d2>=need2)signed(s,p,t,'social','done');
        else{signed(s,p,t,'social','docs');say(s,'房客缺件不太配合（補件骰 '+d2+'），要再追','bad');}
      }
      return true;
    },
    general(s,p,t){
      const l=s.lots[t];
      spend(s,1);
      const d=die(s);s.dice=[d];p.fallback=null;
      if(!passes(d,5)){say(s,'一般代管也沒談成（擲 '+d+'，要 5）','bad');return false;}
      signed(s,p,t,'general_mgmt','done');say(s,l.name+'改走一般代管');return true;
    },
    lease(s,p,t){
      const l=s.lots[t], need=leaseNeed(l);
      spend(s,1);
      const d=die(s);s.dice=[d];
      if(!passes(d,need)){say(s,'帶看擲 '+d+'（要 '+need+'）：'+['嘴上說喜歡，回去就沒消息','放你鴿子','房東臨時說不方便看'][rand(s,3)],'bad');fail(s,p);return false;}
      l.status='done';p.fails=0;p.score+=fee[l.mode];
      say(s,'帶看擲 '+d+'：租出去了！媒合費，業績 +'+fee[l.mode],'good');return true;
    },
    chase(s,p,t){
      const l=s.lots[t], need=p.traits[1]>=3?3:4;
      spend(s,1);
      const d=die(s);s.dice=[d];
      if(passes(d,need)){l.status='done';p.score+=fee.social;say(s,'補件擲 '+d+'：資料齊了，業績 +'+fee.social,'good');return true;}
      if(++l.chase<2){say(s,'補件擲 '+d+'（要 '+need+'）：房客已讀不回','bad');return false;}
      if(die(s)>=3){signed(s,p,t,'general_lease','done');say(s,'房客資格不符，改走一般代租收雙方服務費');}
      else{say(s,'房客不辦了，整件泡湯','bad');release(s,t);}
      return false;
    },
    fix(s,p,t){
      const l=s.lots[t], need=p.traits[1]>=3?2:3;
      spend(s,1);
      const d=die(s);s.dice=[d];
      if(!passes(d,need)){say(s,'處理擲 '+d+'（要 '+need+'）：喬不攏，還得再跑一趟','bad');return false;}
      say(s,'處理擲 '+d+'：'+place(t)+'「'+problems[l.problem.type]+'」解決了','good');
      l.problem=null;cheer(s,p,t);return true;
    },
    care(s,p,t){
      const l=s.lots[t];
      spend(s,1);
      say(s,'去'+place(t)+'關心'+l.name,'good');
      cheer(s,p,t);return true;
    },
    poach(s,p,t){
      const l=s.lots[t], owner=s.players[l.owner], kind=personas[l.persona];
      talkTime(s,l.trust[p.i]);
      const a=die(s), b=die(s), neglect=l.problem?2:0;
      const atk=a+(p.traits[0]>=3?1:0)+kind.poach+neglect, def=b+l.trust[owner.i];
      s.dice=[a,b];
      if(atk<=def){
        l.trust[p.i]=Math.min(3,l.trust[p.i]+1);
        say(s,'搶件 '+atk+' 對 '+def+'：'+who(owner)+'守住了'+place(t)+l.name,'bad');return false;
      }
      say(s,'搶件 '+atk+' 對 '+def+'：'+place(t)+l.name+'從'+who(owner)+'跳槽到'+who(p)+'！','good');
      l.owner=p.i;l.problem=null;l.trust[p.i]=1;l.trust[owner.i]=0;return true;
    },
    pray(s,p){
      spend(s,1);p.prayed=true;
      const d=die(s);s.dice=[d];
      if(d===1){
        p.holy=0;
        const x=mine(s,p)[0];
        if(x)x.l.trust[p.i]=Math.min(3,x.l.trust[p.i]+1);
        say(s,'陰筊：土地公提醒你顧舊客人'+(x?'，'+x.l.name+'加一顆心':''),'bad');return false;
      }
      if(d===2){p.holy=0;say(s,'笑筊：土地公笑而不答');return false;}
      p.luck++;p.holy++;
      say(s,'聖筊！福氣 +1','good');
      if(p.holy>=3){
        p.holy=0;
        const got=[refer(s,p,2),refer(s,p,2)].filter(t=>t!=null);
        say(s,'連三聖筊，貴人出現：'+got.map(t=>place(t)+s.lots[t].name).join('、')+'上門委託','good');
      }
      return true;
    },
    office(s,p){
      spend(s,1);p.prayed=true;
      const d=die(s);s.dice=[d];
      const t=d>=3?refer(s,p,1):null;
      if(t==null){say(s,'里長聊了一下午選情，沒有下文','bad');return false;}
      say(s,'里長幫你牽線：'+place(t)+s.lots[t].name,'good');return true;
    },
    ask(s,p,t){
      const l=s.lots[t], d=die(s);
      p.asked=true;s.dice=[d];
      if(d===1){say(s,'學姐已讀不回','bad');return false;}
      if(d<=3){say(s,'主管：「你自己想想看。」','bad');return false;}
      l.known[p.i]=true;
      if(d===6){l.trust[p.i]=Math.min(3,l.trust[p.i]+1);say(s,'學長直接幫你打電話！'+l.name+'加一顆心，是'+personas[l.persona].name,'good');}
      else say(s,'學長姐提示：'+l.name+'是'+personas[l.persona].name+'，'+personas[l.persona].tip,'good');
      return true;
    }
  };
  function cheer(s,p,t){
    const l=s.lots[t];
    if(l.trust[p.i]<3){l.trust[p.i]++;return;}
    if(die(s)>=4){
      const r=refer(s,p,2);
      if(r!=null)say(s,l.name+'很滿意，介紹'+place(r)+s.lots[r].name+'給你！','good');
    }
  }

  // 目前玩家能按的事。id 格式：動作 或 動作:地點
  function actions(s){
    if(s.phase==='roll')return [{id:'roll'}];
    if(s.phase!=='act')return [];
    const p=me(s), list=[], t=p.pos, l=s.lots[t], time=s.time>0;
    const add=(id,at)=>list.push(at==null?{id}:{id:id+':'+at,t:at,kind:id});
    // 看重擲前的福氣：這次槓龜剛送的那點不能拿來重擲自己
    if(s.retry&&s.undo.players[s.turn].luck>0)add('reroll');
    if(time){
      if(l.type==='temple'&&!p.prayed)add('pray');
      if(l.type==='office'&&!p.prayed)add('office');
      if(l.type==='land'){
        if(l.owner==null){
          add('visit',t);
          if(l.kind==='seek'&&p.score>=WHOLE_COST)add('whole',t);
        }else if(l.owner===p.i){if(!l.problem&&l.status==='done')add('care',t);}
        else if(l.persona!=='loyal')add('poach',t);
      }
      if(p.fallback!=null&&s.lots[p.fallback].owner==null)add('general',p.fallback);
      for(const x of mine(s,p)){
        if(x.l.problem)add('fix',x.t);
        else if(x.l.status==='seek')add('lease',x.t);
        else if(x.l.status==='docs')add('chase',x.t);
      }
      for(const r of p.refs)if(r!==t&&s.lots[r].owner==null)add('visit',r);
    }
    if(l.type==='land'&&l.owner!==p.i&&!l.known[p.i]){
      if(!p.asked)add('ask',t);
      if(p.peek>0)add('peek',t);
    }
    add('end');
    return list;
  }

  function apply(s,id){
    const p=me(s), [kind,arg]=id.split(':'), t=arg==null?null:+arg;
    if(kind==='roll'){
      const d=die(s);
      s.dice=[d];p.pos=(p.pos+d)%SIZE;
      say(s,'擲出 '+d+'，來到'+place(p.pos));
      arrive(s);return true;
    }
    if(kind==='peek'){
      p.peek--;const l=s.lots[t];l.known[p.i]=true;
      say(s,'你看穿了：'+l.name+'是'+personas[l.persona].name+'，'+personas[l.persona].tip,'good');return true;
    }
    return kind==='whole'?rolled.visit(s,p,t,true):rolled[kind](s,p,t,false);
  }

  function act(state,id){
    if(!actions(state).some(a=>a.id===id))throw Error('不能這樣做：'+id);
    if(id==='reroll'){
      const back=structuredClone(state.undo);
      back.rng=state.rng;me(back).luck--;
      const next=act(back,state.retry);
      next.log.splice(back.log.length,0,{text:'花一點福氣重擲',tone:''});
      return next;
    }
    const s=structuredClone(state);
    s.undo=null;s.retry=null;
    if(id==='end'){
      if(++s.turn>=s.players.length){s.turn=0;if(++s.round>ROUNDS){s.round=ROUNDS;s.phase='over';s.log=[];return s;}}
      begin(s);return s;
    }
    const before=structuredClone(s);
    const ok=apply(s,id);
    // 走路可以重擲；其他只有沒談成才給重擲。看穿沒有骰子。
    if(id==='roll'||(!ok&&id.split(':')[0]!=='peek')){s.retry=id;s.undo=before;}
    return s;
  }

  // 電腦玩家：先救火，再收案，有空拜拜。
  function cpu(s){
    const p=me(s), list=actions(s);
    const pick=k=>list.find(a=>a.id===k||a.kind===k);
    if(s.phase==='roll')return 'roll';
    if(s.retry&&s.retry!=='roll'&&p.luck>0&&(s.round+p.i)%2===0&&pick('reroll'))return 'reroll';
    const poach=(s.round+p.i)%3===0?pick('poach'):null;
    const found=pick('fix')||pick('chase')||pick('visit')||pick('lease')||poach||
      pick('general')||pick('pray')||pick('office')||pick('care');
    return found?found.id:'end';
  }

  const rank=s=>s.players.slice().sort((a,b)=>b.score-a.score);
  Q.Tianxia={ROUNDS,WHOLE_COST,create,act,actions,cpu,rank,mine,personas,problems,traits,traitNames,monthly,fee,signNeed,leaseNeed};
})(window.Q);
