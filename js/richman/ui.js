(function(Q){
  'use strict';
  const R=Q.Rich, room=Q.RichRoom, root=document.querySelector('main'), modal=document.querySelector('dialog');
  const $=s=>document.querySelector(s);
  const cells=[0,1,2,7,8,3,4,9,14,19,24,29,28,23,22,27,26,25,20,21,16,15,10,11,6,5];
  const colors=['#0966cc','#c33532','#087247','#8051b9','#a34808','#b42071','#006976','#495028'];
  const landmarks={
    shengang:'shengang_fuan',hemei:'daodong',office:'buddha',fenyuan:'baozang_temple',huatan:'jasmine_hall',
    dacun:'tra_dacun',yuanlin:'tra_yuanlin',shetou:'taiwan_socks_museum',tianzhong:'tra_tianzhong',ershui:'steam_loco',
    xizhou:'xizhou_park',zhutang:'zhutang_banyan',dacheng:'xigang_harbor',fangyuan:'lighthouse',erlin:'erlin_cane_hall',
    pitou:'rice_castle',beidou:'beidou_redbrick_mkt',yongjing:'chengmei_garden',tianwei:'flower-garden',
    puxin:'luocuo_church',xihu:'sugar-factory',puyan:'shunze_temple',xiushui:'yiyuan_mansion',fuxing:'fuxing_granary',
    lukang:'lukang-street',xianxi:'clam_barracks'
  };
  const fmt=n=>'$'+n.toLocaleString('en-US');
  const plus=n=>(n>=0?'+':'−')+fmt(Math.abs(n));
  const head=c=>'<img class="head" alt="" src="art/select/'+c+'-head.webp">';
  const paint=i=>'style="--player:'+colors[i]+'"';
  const tag=p=>'<b class="tag" '+paint(p.i)+'>'+ (p.i+1)+' '+R.name(p)+'</b>';
  const button=(key,txt,cl='',off=false)=>'<button data-key="'+key+'" class="'+cl+'" '+(off?'disabled':'')+'>'+txt+'</button>';
  const info=(h,b)=>'<strong>'+h+'</strong><small>'+b+'</small>';
  const dice=(n,cl='')=>'<b class="die '+cl+'">'+Array.from({length:9},(_,i)=>
    '<i class="'+([[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]][n-1].includes(i)?'dot':'')+'"></i>').join('')+'</b>';
  let v=null, s, p, choice, last, deadline, character='ami', count=4, rounds=16, noticeId;
  const key='qsj.richman.muted';
  let muted=Q.store.get(key)==='1', track='', ctx;
  const music=new Audio();music.loop=true;
  const level=(id,def)=>Math.max(0,Math.min(1,Number(Q.store.get('vol.'+id)??def)/100));
  function sound(){
    $('#sound').textContent=muted?'開聲音':'靜音';
    const next=!s?'':s.phase==='end'?'end':s.round>s.rounds-3?'kart-final':s.round<=s.rounds/3?'retrogamecenter3':'bgm-000040';
    if(track!==next){music.pause();track=next;if(next)music.src='bgm/'+next+'.mp3';}
    music.volume=level('music',Q.store.get('musicOn')==='0'?0:100)*0.24;
    if(!track||muted||document.hidden||!music.volume) music.pause();
    else if(music.paused) music.play().catch(()=>{});
  }
  function tone(freq){
    if(muted || !window.AudioContext || !level('sfx',100))return;
    ctx ||= new AudioContext();
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.frequency.value=freq;
    osc.connect(g).connect(ctx.destination);
    g.gain.setValueAtTime(.07*level('sfx',100),ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.15);
    osc.start();osc.stop(ctx.currentTime+.16);
  }
  document.addEventListener('visibilitychange',sound);
  Q.richNotice=text=>{
    clearTimeout(noticeId);$('#notice').textContent=text;
    noticeId=setTimeout(()=>$('#notice').textContent='',4000);
  };
  const popup=(title,html)=>{
    modal.innerHTML='<header><h2>'+title+'</h2>'+button('close','關閉')+'</header>'+html;
    if(!modal.open) modal.showModal();
    modal.scrollTop=0;
  };
  function help(){
    popup('怎麼玩',`<article>
      <h3>最後現金最多的人贏</h3>
      <p>每輪一起擲兩顆骰子。金骰向前，綠骰往回。選一條路後鎖定，大家一起走。兩張直達券能指定任何鄉鎮。</p>
      <h3>頭像是人，招牌是地盤</h3>
      <p>點鄉鎮看每戶歸誰。插旗從當輪開始每戶收 $500，第七戶起每戶 $300。代租立即拿 $1,500 和一張人脈，最多三張。熱區到訪加 $400。</p>
      <h3>猜他有沒有守</h3>
      <p>搶案可拿走一戶。同區只能搶走一戶，強攻優先，再從本輪先手依序比。守對就能擋下，擋普通搶案另賺 $500。強攻和守地各花一張人脈，每輪只能選一種。一般搶案免費。猜錯也會消耗。</p>
      <h3>先合作，下一輪呢？</h3>
      <p>合作雙方都賺錢，下輪可直達同一案。都分各拿 $1,500，都搶各 $300，只有一人搶就拿 $2,500、另一人 $500。只去一個人領 $1,500。連鎖最多三站。</p>
      <h3>經營與結算</h3>
      <p>同區有兩面招牌可啟動能力，三面升級，最多兩區。現金相同依戶數、招牌數排序，再同則並列。線上逾時自動選前進、代租或分案，離線由電腦代打。房主需保持畫面開啟。</p>
      ${R.districts.map(([n,d])=>'<p><b>'+n+'</b>　'+d+'</p>').join('')}</article>`);
  }
  function cast(current,seats=[]){
    return '<div class="cast">'+Object.keys(R.roles).map(c=>{
      const locked=c==='kai'&&!Q.kaiOpen(), taken=seats.some((q,i)=>!q.cpu && i!==v?.i && q.c===c);
      return button('char:'+c,(locked?'<b class="mystery">?</b>':head(c))+
        '<span>'+(locked?'劇情解鎖':R.name({c}))+'</span>',current===c?'on':'',locked||taken);
    }).join('')+'</div><div class="skilltext">'+info(R.roles[current][0],R.roles[current].slice(1).join(' ・ '))+'</div>';
  }
  function home(error=''){
    const group=(key,values,cur,labels)=>'<div class="options">'+values.map((n,i)=>button(key+':'+n,labels?labels[i]:n,n===cur?'on':'')).join('')+'</div>';
    root.innerHTML=`<section class="start">
      <div class="cover">
        <div class="coverTitle"><b>彰化爭霸篇</b><h1>星鴻<br>大富翁</h1><p>彰化 26 鄉鎮，搶下一戶。<br>這次，你相信誰？</p></div>
        <img class="actor" src="art/select/${character}-still.webp" alt="${R.name({c:character})}">
        <div class="strap">插旗收租　／　暗中攻防　／　搬家接龍</div>
      </div>
      <section class="setup">
        <h2>選擇你的角色</h2>${cast(character)}
        <label>參賽人數 <small>空位由電腦補上</small></label>${group('count',[2,3,4,5,6,7,8],count)}
        <label>對局長度</label>${group('rounds',[8,16,24],rounds,['快速 8 輪','標準 16 輪','爭霸 24 輪'])}
        ${button('solo','開始單人對戰','primary big')}
        <div class="row">${button('host','建立房間')}${button('join','輸入房號')}</div>
        <strong id="error"></strong>
      </section></section>`;
    $('#error').textContent=error;
  }
  function lobby(){
    const c=v.seats[v.i].c;
    root.innerHTML=`<section class="setup lobby"><h2>房號 <em id="code">${v.code}</em>　${v.rounds} 輪</h2>
      <p>朋友從大富翁輸入房號加入，開局時空位由電腦補上。</p>
      <div class="seats">${v.seats.map((q,i)=>'<div '+paint(i)+'>'+head(q.c)+
        info((i+1)+' '+R.name(q),q.cpu?'電腦候補':q.away?'離線':i===0?'房主':i===v.i?'你':'已加入')+'</div>').join('')}</div>
      ${cast(c,v.seats)}
      ${v.i===0?button('start','全員出發','primary big'):'<p>等房主開局…</p>'}
      <div class="row">${button('copy','複製邀請連結')}${button('exit','離開房間')}</div></section>`;
  }
  function board(){
    const allowed=s.phase==='route'?R.routes(s,p).filter(r=>!r.cost):[];
    return '<div class="board">'+cells.map((cell,t)=>{
      const l=s.lots[t], who=s.signs[t], q=s.players[who], crowd=s.players.filter(x=>x.pos===t);
      const to=cells[(t+1)%26]-cell;
      const ids=[...new Set(l)];
      const mark=q?R.name(q)+' ×'+l.filter(i=>i===who).length:l.length?'共同經營':'空地';
      const desc=ids.map(i=>R.name(s.players[i])+l.filter(k=>k===i).length+'戶').join('、')||'空地';
      const hint=allowed.find(r=>r.t===t);
      const art=landmarks[R.towns[t].id];
      return `<button aria-label="${R.at(t)}，${desc}" data-key="town:${t}" class="tile ${hint?'possible':''} ${t===p.pos?'here':''}"
        style="grid-area:${Math.floor(cell/5)+1}/${cell%5+1};--player:${colors[who]||'#596e68'}">
        <span class="skyline">${l.length?l.map((i,n)=>'<img alt="" src="art/town/'+(n===2?art:'house')+'.png">').join(''):'<img class="landmark" alt="" src="art/town/'+art+'.png">'}</span>
        <span class="place">${R.at(t)}</span>
        <span class="land">${mark}</span>
        <span class="owners">${l.map(i=>'<i '+paint(i)+'>'+(i+1)+'</i>').join('')}</span>
        <span class="crowd">${crowd.length?head((crowd.includes(p)?p:crowd[0]).c)+(crowd.length>1?'<b>'+crowd.length+'</b>':''):''}</span>
        <span class="arrow">${({1:'›','-1':'‹',5:'⌄','-5':'⌃'})[to]}</span>
        ${s.hotNow.includes(t)?'<span class="hot">★</span>':''}</button>`;
    }).join('')+`<div class="center"><strong>第 ${s.round} / ${s.rounds} 輪</strong>
      <div class="dice">${dice(s.dice[0])}${dice(s.dice[1],'green')}</div>
      <small>先手　${R.name(s.players[s.priority])}</small></div></div>`;
  }
  function town(t){
    const z=R.towns[t].zone, list=s.players.filter(q=>q.pos===t);
    const option=s.phase==='route'&&!v.locked?R.routes(s,p).filter(r=>r.t===t):[];
    popup(R.at(t),`<p>${R.districts[z].slice(0,2).join('　')}${s.hotNow.includes(t)?' · ★ 熱門':''}</p>
      <h3>地盤歸屬</h3>${s.lots[t].map(i=>'<p>'+tag(s.players[i])+'　管理 1 戶</p>').join('')||'尚未開發'}
      <h3>角色位置</h3>${list.map(tag).join(' ')||'目前無人'}
      <h3>最近紀錄</h3>${s.recent[t].map(m=>'<p>'+m+'</p>').join('')||'還沒有成交紀錄'}
      ${option.map(r=>button('route:'+r.id,r.label+'到'+R.at(t),'primary big')).join('')}`);
  }
  function rankings(){
    const sorted=R.rank(s);
    return '<div class="ranks">'+sorted.map(q=>{
      const n=sorted.findIndex(a=>!R.compare(s,a,q))+1;
      return '<div class="rank '+(q.i===v.i?'me':'')+'"><b>'+n+'</b>'+tag(q)+
        '<small>'+R.units(s,q.i)+' 戶 · '+R.flags(s,q.i)+' 招牌'+(v.seats[q.i].away?' · 代打':'')+'</small><b>'+fmt(q.cash)+'</b></div>';
    }).join('')+'</div>';
  }
  function awards(){
    const ps=s.players;
    const titles=[['最大地主',q=>R.units(s,q.i)],['搶案王',q=>q.stats.raid],['合作之星',q=>q.stats.help],
      ['最愛獨拿',q=>q.stats.betray],['逆轉王',q=>q.stats.come],['投資眼光',q=>q.stats.deal]];
    const foe=Math.max(...p.foes);
    return titles.map(([label,f])=>{
      const max=Math.max(...ps.map(f));
      return max?'<p><b>'+label+'</b>　'+ps.filter(q=>f(q)===max).map(R.name).join('、')+'</p>':'';
    }).join('')+(foe?'<p>你的冤家　'+R.name(ps[p.foes.indexOf(foe)])+' 搶了你 '+foe+' 戶</p>':'');
  }
  function recap(){
    const last=s.history.at(-1), prior=s.history.at(-2);
    const scores=s.history.map(row=>row[p.i]);
    const gains=scores.map((value,i)=>value-(scores[i-1]??R.startCash));
    const best=gains.indexOf(Math.max(...gains));
    const leader=R.rank(s)[0];
    const overtake=prior[leader.i]<Math.max(...prior);
    const gap=last[leader.i]-last[p.i];
    return '<div class="skilltext"><b>'+(overtake?R.name(leader)+'最後一輪逆轉！':'你的最佳回合')+'</b>'+
      '<p>第 '+(best+1)+' 輪賺進 '+fmt(gains[best])+'，最後一輪 '+plus(p.delta)+'。</p>'+
      (gap?'<p>和冠軍差 '+fmt(gap)+'。</p>':'')+
      '<small>搶到 '+p.stats.raid+' 戶　合作 '+p.stats.help+' 次　獨拿 '+p.stats.betray+' 次</small></div>';
  }
  function end(){
    const sorted=R.rank(s);
    const win=sorted.filter(q=>R.compare(s,q,sorted[0])===0);
    return `<section class="setup finish"><small>彰化爭霸篇　/　${s.rounds} 輪完賽</small>
      <h2>${win.map(R.name).join('、')}${win.length>1?' 並列':''}奪冠！</h2>
      ${recap()}${rankings()}${button('log','查看最後一輪戰報','big')}${awards()}
      ${!v.i?button('again','原班人馬再來一局','primary big')+button('swap','交換角色再戰','big')+(v.code?button('lobby','返回房間','big'):''):'<p>等房主決定下一局</p>'}
      ${button('exit','回選角','big')}</section>`;
  }
  function routeOptions(){
    const list=R.routes(s,p);
    const ticket=list.find(r=>r.cost);
    const choices=list.filter(r=>!r.cost).map((r,k)=>{
      const l=s.lots[r.t],who=s.signs[r.t], mood=v.peek?.[k];
      const owner=who!=null?R.name(s.players[who])+' ×'+l.filter(i=>i===who).length:l.length?'共同經營':'可插旗';
      const desc=mood!=null?(mood?'順利':'小心變卦'):r.pair!=null?'和'+R.name(s.players[s.pairs[r.pair].ids.find(i=>i!==p.i)])+'同行':(s.hotNow.includes(r.t)?'★ ':'')+owner;
      return button('route:'+r.id,info(R.at(r.t),r.label+' · '+desc),choice.id===r.id?'on':'');
    }).join('');
    const direct=list.find(r=>r.cost && choice.id===r.id);
    return '<h3>選一條路</h3><div class="choices">'+choices+'</div>'+
      (ticket?button('direct',direct?'直達 '+R.at(direct.t):ticket.label+' · 點地圖指定位置',direct?'on big':'big'):'')+
      (p.c==='geng' && p.ready<=s.round?button('peek','紫微斗數 · 預知兩案','big'):'');
  }
  function actOptions(){
    const threats=R.psThreats(s,p), t=p.pos;
    const opts=R.actions(s,p,choice.skill==='jing');
    const offer=s.offers[t];
    const skills=R.skills(s,p,choice.id);
    const skillLabel=key=>R.roles[p.c][0]+(key.startsWith('wen')?' · '+R.name(s.players[+key.slice(3)]):key.startsWith('guard')?' · 守'+R.at(+key.slice(5)):'');
    const attacks=threats.map(t=>s.players.filter(q=>q!==p && q.pos===t).map(R.name).join('、')+'進了'+R.at(t));
    const guardable=s.lots.flatMap((l,t)=>l.includes(p.i)?[t]:[]);
    const guard=choice.card.startsWith('guard')?'守 '+R.at(+choice.card.slice(5)):'暗中守地';
    return `<h3>${R.at(t)} · 你要怎麼做？</h3>
      ${threats.length?'<p class="warn">'+attacks.join('，')+'。要守嗎？</p>':''}
      ${opts.some(a=>a.id==='deal')?'<p class="quote">「'+R.people[offer.person][0]+'」<small>特案有變數，最晚決賽揭曉</small></p>':''}
      <div class="choices">${opts.map(a=>button('action:'+a.id,info(a.label,a.detail),choice.id===a.id?'on':'')).join('')}</div>
      <div class="row">${p.cards>Number(choice.id==='party') && guardable.length?button('guard',guard+' · 1 人脈',choice.card.startsWith('guard')?'on':''):''}
      ${p.cards && choice.id.startsWith('raid')?button('boost','強攻優先 · 1 人脈',choice.card==='boost'?'on':''):''}</div>
      ${skills.length?button('skill',choice.skill?skillLabel(choice.skill):'發動 '+R.roles[p.c][0],choice.skill?'on big':'big'):''}`;
  }
  function updatePanel(){
    const panel=$('#panel');
    if(!panel)return;
    const c=choice;
    const report=s.phase==='report';
    panel.innerHTML=v.locked?'<div class="wait"><h3>已鎖定，等大家揭曉</h3><p>可以先點棋盤，看看別人的布局。</p></div>':
      (report?`<h3>本輪 ${plus(p.delta)}　<small>含租金 ${fmt(p.income)}</small></h3>
       <div class="summary">${p.line.map(m=>'<p>'+m+'</p>').join('')}</div>${button('log','看全部戰報','big')}`:
      s.phase==='route'?routeOptions():actOptions())+
      button('lock',report?'進入下一輪':s.phase==='route'?'鎖定路線':'鎖定行動','primary big lock',!report&&!R.valid(s,p,c));
  }
  function play(){
    const sorted=R.rank(s), r=sorted.findIndex(q=>!R.compare(s,q,p))+1;
    const market=R.markets[s.market], news=R.markets[s.warning];
    const address=(s.round===s.rounds?'決勝輪 · ':'')+(s.phase==='route'?'選路':s.phase==='act'?'攻防':'結算');
    const gap=sorted[0].cash-p.cash;
    const hint=gap?'差 '+fmt(gap):'榜首 '+R.name(sorted[0]);
    const extra=p.zones.map(x=>R.districts[x.z][0]+(x.count>=3?'Ⅱ':'Ⅰ')).join('、');
    return `<section class="game">
      <div class="map">
        <div class="hud" ${paint(p.i)}>${head(p.c)}
          <div>${tag(p)} <b>${fmt(p.cash)}</b><small>${R.at(p.pos)}　${R.units(s,p.i)} 戶 · 租金 ${fmt(R.income(s,p))}</small></div>
          ${button('rank',info('第 '+r+' 名',hint))}
        </div>
        ${board()}
        <div class="ticker">${market?'<b>'+market[0]+'　</b>'+market[1]:news?'下輪 '+news.slice(0,2).join(' · '):'★ 熱門　'+s.hot.map(R.at).join('、')+' · 到訪 +$400'}</div>
      </div>
      <div class="console">
        <div class="phase"><b>${address}　${v.code?'房 '+v.code:'單人'}</b><span id="time"></span></div>
        <div class="row tools">${button('profile','人脈 '+p.cards+' · 直達 '+p.tickets)}${button('role',R.roles[p.c][0]+(p.ready>s.round?' '+(p.ready-s.round)+'輪':''))}</div>
        ${extra?'<small>經營中　'+extra+'</small>':''}
        ${v.forecast!=null?'<small>兩輪後　'+R.markets[v.forecast][0]+'</small>':''}
        ${s.pending.length?button('profile','待回覆 '+s.pending.length+' 案 · 查看進度','big'):''}
        <div id="panel"></div>
        <div class="row tools">${button('rank','排行')}${button('log','戰報')}${button('quit','離開')}</div>
      </div></section>`;
  }
  function clock(){
    const t=$('#time');
    if(t)t.textContent=v.code?v.count+'/'+v.seats.filter(x=>!x.cpu).length+' 就緒'+(v.seats.some(x=>x.away&&!x.cpu)?' · 重連中':'')+'　'+Math.max(0,Math.ceil((deadline-Date.now())/1000))+' 秒':'不限時';
  }
  function draw(state){
    v=state;s=v?.s;p=s?.players[v.i];
    const switched=last!==v?.seq;
    if(switched || !s){
      choice=R.blank(s?.phase==='report'?'next':'');
      modal.close();last=v?.seq;
      if(s){
        tone(s.phase==='report'?780:520);
        if(s.phase==='end') [659,784,1047].forEach((hz,i)=>setTimeout(()=>tone(hz),120*(i+1)));
      }
      window.scrollTo(0,0);
    }
    deadline=Date.now()+(v?.ms||0);
    if(v?.waiting)root.textContent=v.waiting;
    else if(!s && v?.seats) lobby();
    else if(!s) home(v?.error);
    else if(s.phase==='end')root.innerHTML=end();
    else{
      root.innerHTML=play();updatePanel();clock();
      if(switched && s.phase==='act' && !matchMedia('(prefers-reduced-motion: reduce)').matches){
        for(const q of s.players){
          const source=$('[data-key="town:'+q.from+'"]').getBoundingClientRect();
          const target=$('[data-key="town:'+q.pos+'"] .crowd');
          const dest=target.getBoundingClientRect();
          target.animate([{transform:'translate('+(source.x-dest.x)+'px,'+(source.y-dest.y)+'px) scale(1.4)'},{transform:'none'}],{duration:480});
        }
      }
    }
    sound();
  }
  function log(){
    const turn=s.history.length;
    popup(turn?'第 '+turn+' 輪 · 戰報':'戰報',s.log.map(m=>'<p>'+m+'</p>').join('')||'<p>首輪結算後顯示</p>');
  }
  function busy(fn){
    modal.close();root.innerHTML='<p class="setup">正在連線…</p>'+button('exit','取消');
    fn();
  }
  function enter(code){
    if(!/^\d{4}$/.test(code))return $('#roomCode').reportValidity();
    busy(()=>room.join(code));
  }
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-key]');
    if(!el || el.disabled)return;
    const [k,arg]=el.dataset.key.split(':');
    tone(350);sound();
    switch(k){
      case 'close':return modal.close();
      case 'help':return help();
      case 'sound':muted=!muted;Q.store.set(key,muted?'1':'0');return sound();
      case 'char':if(v?.seats)return room.send('pick',{c:arg});character=arg;return home();
      case 'count':count=+arg;return home();
      case 'rounds':rounds=+arg;return home();
      case 'solo':return room.open(character,count,rounds,false);
      case 'host':return busy(()=>room.open(character,count,rounds,true));
      case 'join':popup('加入房間','<form><input id="roomCode" aria-label="四位房號" required inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="四位房號">'+button('enter','加入','primary big')+'</form>');return;
      case 'enter':e.preventDefault();return enter($('#roomCode').value);
      case 'copy':{
        const link=new URL(location.href);link.searchParams.set('room',v.code);
        const show=()=>popup('邀請連結','<p>'+link.href.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</p>');
        if(!navigator.clipboard)return show();
        return navigator.clipboard.writeText(link.href).then(()=>Q.richNotice('已複製邀請連結'),show);
      }
      case 'start':case 'again':return room.start();
      case 'swap':return room.start(true);
      case 'lobby':return room.lobby();
      case 'quit':return popup('離開本局？','<p>'+(v.code && !v.i?'房主離開後，房間會關閉。':'離開後無法接回本局。')+'</p>'+button('exit','確定離開','big primary'));
      case 'exit':modal.close();return room.exit();
      case 'town':return town(+arg);
      case 'rank':return popup('即時排名',rankings());
      case 'log':return log();
      case 'profile':return popup('經營狀況',s.pending.map(x=>'<p>'+R.at(x.t)+' · 第 '+x.from+' 輪接案，第 '+x.due+' 輪揭曉</p>').join('')+
        s.lots.map((l,t)=>l.includes(p.i)?button('town:'+t,R.at(t)+'　'+l.filter(i=>i===p.i).length+' 戶','big'):'').join('')+'<p>人脈 '+p.cards+' / 3　直達券 '+p.tickets+'</p>');
      case 'role':return popup(R.name(p),'<h3>'+R.roles[p.c][0]+'</h3><p>被動　'+R.roles[p.c][1]+'</p><p>主動　'+R.roles[p.c][2]+'</p><p>符合條件會顯示，使用後四輪可再用。</p>');
      case 'direct':return popup('選擇直達地點','<div class="choices">'+R.routes(s,p).filter(r=>r.cost).map(r=>button('route:'+r.id,R.at(r.t)+(s.hotNow.includes(r.t)?' ★':''))).join('')+'</div>');
      case 'route':choice=R.blank(arg);break;
      case 'action':choice={id:arg,skill:'',card:choice.card.startsWith('guard')?choice.card:''};
        if(arg==='party' && p.cards<2)choice.card='';
        break;
      case 'guard':return popup('守一區 · 人脈 −1',s.lots.map((l,t)=>l.includes(p.i)?button('def:'+t,R.at(t)+(R.psThreats(s,p).includes(t)?' · 有人進來了':''),'big'):'').join('')+button('def:','取消防守','big'));
      case 'def':choice.card=arg?'guard'+arg:'';if(choice.skill.startsWith('guard'))choice.skill='';break;
      case 'boost':choice.card=choice.card==='boost'?'':'boost';if(choice.skill.startsWith('guard'))choice.skill='';break;
      case 'peek':return room.send('peek');
      case 'skill':{
        const ids=R.skills(s,p,choice.id);
        if(choice.skill){choice.skill='';break;}
        if(ids[0]?.startsWith('wen')||ids[0]?.startsWith('guard'))return popup(R.roles[p.c][0],ids.map(id=>button('use:'+id,id.startsWith('wen')?R.name(s.players[+id.slice(3)]):'守 '+R.at(+id.slice(5)),'big')).join(''));
        choice.skill=ids[0];break;
      }
      case 'use':choice.skill=arg;if(arg.startsWith('guard'))choice.card='';break;
      case 'lock':return room.send('lock',{choice});
      default:return;
    }
    modal.close();updatePanel();
  });
  Q.updateRichClock=clock;
  setInterval(clock,250);
  const url=new URL(location.href), code=url.searchParams.get('room');
  url.searchParams.delete('room');
  document.querySelector('nav a').href+=url.search;
  if(code)history.replaceState(null,'',url);
  if(!room.init(draw)){
    if(/^\d{4}$/.test(code))enter(code);else draw(null);
  }
})(window.Q);
