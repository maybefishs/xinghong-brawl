(function(Q){
  'use strict';
  const X=Q.Tianxia, T=Q.Rich.towns;
  const root=document.querySelector('main'), modal=document.querySelector('dialog');
  const cells=[0,1,2,7,8,3,4,9,14,19,24,29,28,23,22,27,26,25,20,21,16,15,10,11,6,5];
  const colors=['#0966cc','#c33532','#087247','#8051b9'];
  const landmarks={shengang:'shengang_fuan',hemei:'daodong',office:'buddha',fenyuan:'baozang_temple',huatan:'jasmine_hall',
    dacun:'tra_dacun',yuanlin:'tra_yuanlin',shetou:'taiwan_socks_museum',tianzhong:'tra_tianzhong',ershui:'steam_loco',
    xizhou:'xizhou_park',zhutang:'zhutang_banyan',dacheng:'xigang_harbor',fangyuan:'lighthouse',erlin:'erlin_cane_hall',
    pitou:'rice_castle',beidou:'beidou_redbrick_mkt',yongjing:'chengmei_garden',tianwei:'flower-garden',
    puxin:'luocuo_church',xihu:'sugar-factory',puyan:'shunze_temple',xiushui:'yiyuan_mansion',fuxing:'fuxing_granary',
    lukang:'lukang-street',xianxi:'clam_barracks'};
  const KEY='qsj.tianxia.1';
  let s=null, pick='ami', shownAt=0;

  const who=c=>Q.CHARS.find(x=>x.id===c).def;
  const head=c=>'<img class="head" alt="" src="art/select/'+c+'-head.webp">';
  const button=(key,text,cls='')=>'<button data-key="'+key+'" class="'+cls+'">'+text+'</button>';
  const paint=i=>'style="--player:'+colors[i]+'"';
  const hearts=n=>'<span class="tx-hearts" aria-label="信任 '+n+'">'+'♥'.repeat(n)+'<i>'+'♥'.repeat(3-n)+'</i></span>';
  const die=n=>'<b class="die tx-die">'+Array.from({length:9},(_,i)=>
    '<i class="'+([[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]][n-1].includes(i)?'dot':'')+'"></i>').join('')+'</b>';
  function save(){try{sessionStorage.setItem(KEY,JSON.stringify(s));}catch{/* 無痕模式存不了就算了 */}}
  function popup(title,body){
    modal.innerHTML='<header><h2>'+title+'</h2>'+button('close','關閉')+'</header>'+body;
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;shownAt=Date.now();
  }
  function help(){
    popup('怎麼玩',`<article>
      <h3>10 輪後業績最高的人贏</h3>
      <p>每回合有早、中、晚三格時間。擲骰走彰化，停下來就做事。</p>
      <h3>收房東</h3>
      <p>拜訪房東要擲骰，可能一格就談成，也可能花兩格還是沒成。沒成會多一顆心，下次比較好談。</p>
      <p>招租：簽下房東後，還要帶看找到房客。直媒：房東自帶房客，資料收齊就成件。整租：要投入業績整修，租出去賺最多。</p>
      <h3>顧房客</h3>
      <p>成件後每回合收代管費。手上越多，突發狀況越多；兩回合沒處理就解約。</p>
      <h3>別人的地盤</h3>
      <p>每位房東個性不同：拉你泡茶、直接關門、介紹鄰居，有些還能搶過來。個性遇過才知道，每局不一樣。</p>
      <h3>福氣與幫手</h3>
      <p>結果不好可以花福氣重擲。土地公擲筊能加福氣。問學長姐不一定教你。</p>
    </article>`+(s&&s.phase!=='over'?button('again','放棄這局，重新開始','big'):''));
  }

  function setup(){
    root.innerHTML=`<section class="setup tx-setup">
      <small>彰化 26 鄉鎮　／　包租代管爭霸</small><h2>星鴻天下</h2>
      <p>收房東、找房客、顧好他們。10 輪後業績最高的人贏。</p>
      <h3>選一位角色</h3>
      <div class="cast">${Object.keys(X.traits).filter(c=>c!=='kai'||Q.kaiOpen()).map(c=>{
        const t=X.traits[c], best=X.traitNames[t.indexOf(Math.max(...t))];
        const spec=Math.max(...t)===2?'均衡':best+'派';
        return button('char:'+c,head(c)+'<span>'+who(c)+'<small>'+spec+'</small></span>',pick===c?'on':'');
      }).join('')}</div>
      <p class="tx-trait">${who(pick)}　${X.traits[pick].map((v,i)=>X.traitNames[i]+' '+v).join('　')}<small>開局再隨機多 1 點。親和：房東好談。細心：能看穿個性。福氣：能重擲。</small></p>
      ${button('start','開始（對手是三位同事）','primary big')}
    </section>`;
  }

  function board(){
    const p=s.players[0];
    return '<div class="board">'+cells.map((cell,t)=>{
      const l=s.lots[t], town=T[t], owner=l.owner==null?null:s.players[l.owner];
      const here=s.players.filter(q=>q.pos===t);
      let mark='', art='';
      if(l.type==='temple')mark='土地公';
      else if(l.type==='office')mark='里長';
      else if(owner){
        mark=l.problem?'出狀況':l.status==='seek'?'帶看中':l.status==='docs'?'補件':l.mode==='whole'?'整租':who(owner.c);
      }else{
        mark=p.refs.includes(t)?'轉介紹':l.known[0]?X.personas[l.persona].name:'';
        art=landmarks[town.id]?'<img class="tx-art" alt="" src="art/town/'+landmarks[town.id]+'.png">':'';
      }
      const cls=['tile',owner?'tx-owned':l.type!=='land'?'tx-'+l.type:'',p.refs.includes(t)?'tx-ref':'',l.problem&&owner?'tx-bad':'',t===p.pos?'here':''].join(' ');
      return '<button data-key="town:'+t+'" class="'+cls+'" style="grid-area:'+(Math.floor(cell/5)+1)+'/'+(cell%5+1)+';--player:'+(owner?colors[owner.i]:'#596e68')+'" aria-label="'+town.name+(mark?'，'+mark:'')+'">'+
        art+'<span class="place">'+town.name+'</span><span class="tx-mark">'+mark+'</span>'+
        '<span class="tx-crowd">'+here.map(q=>'<img alt="'+who(q.c)+'" src="art/select/'+q.c+'-head.webp" '+paint(q.i)+'>').join('')+'</span></button>';
    }).join('')+
    '<div class="center"><strong>第 '+s.round+' / '+X.ROUNDS+' 輪</strong><div class="dice">'+(s.dice.length?s.dice.map(die).join(''):'')+'</div></div></div>';
  }

  // 只用玩家已知的資訊估計，不把沒揭曉的個性洩漏出來。
  function odds(t,whole){
    const l=s.lots[t], p=s.players[0];
    const need=l.known[0]?X.signNeed(s,p,t,whole):Math.max(2,Math.min(6,4-l.trust[0]+(whole?2:0)-(p.traits[0]>=3?1:0)));
    return need<=2?'很有譜':need<=4?'有機會':'沒把握';
  }
  function card(t){
    const l=s.lots[t];
    if(l.type==='temple')return '<div class="tx-card"><b class="tx-face">土</b><div><strong>'+T[t].name+'土地公廟</strong><small>擲筊求福氣，也可能笑而不答。</small></div></div>';
    if(l.type==='office')return '<div class="tx-card"><b class="tx-face">里</b><div><strong>'+T[t].name+'里長辦公室</strong><small>聊聊看，也許幫你牽線。</small></div></div>';
    const owner=l.owner==null?null:s.players[l.owner];
    const persona=l.known[0]?X.personas[l.persona].name+'・'+X.personas[l.persona].tip:'個性還不知道';
    return '<div class="tx-card"><b class="tx-face" '+(owner?paint(owner.i):'')+'>'+l.name[0]+'</b><div>'+
      '<strong>'+l.name+'　'+hearts(l.trust[0])+'</strong>'+
      '<small>'+T[t].name+'　'+(owner?who(owner.c)+'的物件':l.kind==='seek'?'招租案（要自己找房客）':'直媒案（房東自帶房客）')+'　'+persona+'</small>'+
      (owner&&owner.i===0?'':'<q>'+l.quote+'</q>')+'</div></div>';
  }

  function label(a){
    const t=a.t, l=t==null?null:s.lots[t], p=s.players[0];
    const where=t==null?'':T[t].name+l.name;
    switch(a.kind||a.id){
      case 'roll':return '擲骰子';
      case 'visit':return t===p.pos?'拜訪房東<small>'+odds(t,false)+'　花 '+(l.trust[0]>=2?'1':'1～2')+' 格</small>':'拜訪轉介紹 · '+where;
      case 'whole':return '談整租<small>'+odds(t,true)+'　成了要投入業績 '+X.WHOLE_COST+'</small>';
      case 'care':return '關心房東<small>加一顆心　花 1 格</small>';
      case 'poach':return '上門搶件<small>花 '+(l.trust[0]>=2?'1':'1～2')+' 格</small>';
      case 'pray':return '拜土地公擲筊<small>花 1 格</small>';
      case 'office':return '找里長聊<small>花 1 格</small>';
      case 'general':return '改走一般代管'+(t===p.pos?'':' · '+where)+'<small>比較難談　花 1 格</small>';
      case 'fix':return '處理「'+X.problems[l.problem.type]+'」 · '+where+(l.problem.age?'（最後一回合！）':'');
      case 'lease':return '帶看找房客 · '+where;
      case 'chase':return '追房客補件 · '+where;
      case 'ask':return '問學長姐<small>免費，不一定教</small>';
      case 'peek':return '看穿個性<small>剩 '+p.peek+' 次</small>';
      case 'reroll':return '花 1 福氣重擲';
      case 'end':return '今天收工';
    }
  }
  function panel(){
    const p=s.players[0], list=X.actions(s);
    const slots=['早','中','晚','加'].slice(0,Math.max(3,s.time)).map((n,i)=>'<i class="'+(i<s.time?'on':'')+'">'+n+'</i>').join('');
    const messages=s.log.map(m=>'<p class="'+m.tone+'">'+m.text+'</p>').join('');
    if(s.phase==='roll')return '<div class="tx-time">'+slots+'<b>福氣 '+p.luck+'</b></div>'+messages+button('do:roll','擲骰子','primary big');
    const local=list.filter(a=>['visit','whole','care','poach','pray','office','general'].includes(a.kind||a.id)&&(a.t==null||a.t===p.pos||a.kind==='general'));
    const remote=list.filter(a=>['fix','lease','chase'].includes(a.kind)||(a.kind==='visit'&&a.t!==p.pos));
    const help=list.filter(a=>['ask','peek','reroll'].includes(a.kind||a.id));
    const item=(a,cls)=>button('do:'+a.id,label(a),cls);
    return '<div class="tx-time">'+slots+'<b>福氣 '+p.luck+'</b></div>'+
      '<div class="tx-log" aria-live="polite">'+messages+'</div>'+card(p.pos)+
      local.map((a,i)=>item(a,i?'big':'primary big')).join('')+
      (help.length?'<div class="row">'+help.map(a=>item(a,'')).join('')+'</div>':'')+
      (remote.length?'<h3>手上的事</h3>'+remote.map(a=>item(a,'big'+(a.kind==='fix'?' tx-urgent':''))).join(''):'')+
      (s.time?'':'<p>今天的時間用完了。</p>')+
      button('do:end','今天收工',local.length||remote.length?'big':'primary big');
  }
  const scores=()=>'<div class="tx-hud">'+s.players.map(p=>'<div '+paint(p.i)+' class="'+(p.i===s.turn?'on':'')+'">'+head(p.c)+
    '<b>'+p.score+'</b><small>'+(p.i?who(p.c):'你')+' · '+X.mine(s,p).length+'件</small></div>').join('')+'</div>';

  function over(){
    const order=X.rank(s), best=order[0].score, win=order.filter(p=>p.score===best);
    return '<section class="setup finish"><small>10 輪結束</small><h2>'+win.map(p=>who(p.c)).join('、')+(win.length>1?' 並列':'')+'奪冠！</h2>'+
      '<div class="ranks">'+order.map((p,i)=>'<div class="rank" '+paint(p.i)+'><b>'+(i+1)+'</b>'+head(p.c)+'<span>'+(p.i?who(p.c):'你（'+who(p.c)+'）')+'</span><small>'+X.mine(s,p).length+' 件</small><b>業績 '+p.score+'</b></div>').join('')+'</div>'+
      button('again','再玩一局','primary big')+'</section>';
  }
  function draw(){
    shownAt=Date.now();
    if(!s)return setup();
    if(s.phase==='over'){root.innerHTML=over();return;}
    root.innerHTML='<section class="game tx">'+'<div class="map">'+scores()+board()+'</div><div class="console">'+panel()+'</div></section>';
  }

  // 電腦回合一次跑完，只把值得知道的事列給玩家。
  function others(){
    const lines=[];
    // 訊息屬於「現在輪到的人」：按收工後的紀錄是下一位的回合開頭。
    const note=()=>{
      if(s.turn===0)return;
      for(const m of s.log){
        const text=who(s.players[s.turn].c)+'：'+m.text;
        const tone=/跳槽/.test(m.text)?(m.text.includes('從'+who(s.players[0].c))?'bad':''):m.tone;
        if(/跳槽|搶件|，解約了|突發|連三聖筊|整租到手/.test(m.text)&&!lines.some(x=>x.text===text))lines.push({text,tone});
      }
    };
    note();
    while(s.phase!=='over'&&s.turn!==0){
      const p=s.players[s.turn], name=who(p.c);
      const had=X.mine(s,p).length, score=p.score;
      let guard=0;
      while(s.phase!=='over'&&s.turn===p.i&&guard++<40){
        s=X.act(s,X.cpu(s));
        note();
      }
      const now=s.players[p.i], n=X.mine(s,now).length;
      lines.push({text:name+'　'+n+' 件（'+(n>had?'+'+(n-had):n<had?'−'+(had-n):'±0')+'）業績 '+now.score+(now.score>score?' ↑':''),tone:''});
    }
    return lines;
  }
  function run(id){
    s=X.act(s,id);
    const news=id==='end'&&s.phase!=='over'?others():[];
    save();draw();
    if(news.length&&s.phase!=='over'){
      popup('同事動態',news.map(m=>'<p class="'+m.tone+'">'+m.text+'</p>').join('')+button('close','換我了','primary big'));
    }else if(id!=='end'){
      const box=root.querySelector('.tx-log p:last-child')||root.querySelector('.console');
      box?.scrollIntoView({block:'nearest',behavior:'smooth'});
    }else scrollTo(0,0);
  }
  function town(t){
    const l=s.lots[t], here=s.players.filter(p=>p.pos===t).map(p=>who(p.c)).join('、');
    popup(T[t].name,card(t)+(here?'<p>在這裡：'+here+'</p>':'')+(l.type==='land'&&l.problem&&l.owner!=null?'<p class="bad">'+X.problems[l.problem.type]+'</p>':''));
  }

  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-key]');
    if(!el)return;
    const [key,...rest]=el.dataset.key.split(':'), arg=rest.join(':');
    if(key==='help')return help();
    // 畫面剛換掉的瞬間不收點擊，避免連點誤按到下一個按鈕。
    if(Date.now()-shownAt<400)return;
    if(key==='close'){shownAt=Date.now();return modal.close();}
    if(key==='char'){pick=arg;return draw();}
    if(key==='start'){
      const pool=Object.keys(X.traits).filter(c=>c!==pick&&c!=='kai');
      const foes=[];
      while(foes.length<3)foes.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
      s=X.create([pick,...foes],Math.random()*4294967296>>>0);save();draw();scrollTo(0,0);return;
    }
    if(key==='again'){s=null;sessionStorage.removeItem(KEY);if(modal.open)modal.close();return draw();}
    if(key==='town')return town(+arg);
    if(key==='do'&&s&&s.turn===0&&X.actions(s).some(a=>a.id===arg))return run(arg);
  });

  try{s=JSON.parse(sessionStorage.getItem(KEY));}catch{s=null;}
  if(s&&!(s.players&&s.lots&&s.lots.length===T.length))s=null;
  draw();
})(window.Q);
