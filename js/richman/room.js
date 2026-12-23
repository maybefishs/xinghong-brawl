// One authority per table. Only submitted slots (never their choices) are public.
(function(Q){
  'use strict';
  const R=Q.Rich, net=Q.net, protocol='richman-1', storage='qsj.richman.1';
  const secret=()=>Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  let table, ticket, view, render, alarm, retry, attempt=0;
  function save(){
    try{
      if(ticket) sessionStorage.setItem(storage,JSON.stringify({ticket,table}));
      else sessionStorage.removeItem(storage);
    }catch{ toast('瀏覽器不允許儲存，重整可能失去進度'); }
  }
  function toast(text){ Q.richNotice?.(text); }
  function stop(){
    clearTimeout(alarm);clearTimeout(retry);net.close();
    table=ticket=view=null;attempt=0;save();
  }
  function display(v){view=v;render(v);}
  const rules=()=>table.classic?Q.Classic:R;
  function snapshot(i){
    const {s,seats,choices,seq,code,rounds,expires}=table;
    const v={classic:!!table.classic,i,seq,code,rounds,seats:seats.map(({c,cpu,away})=>({c,cpu,away})),
      ms:expires?Math.max(0,expires-Date.now()):0, locked:!!choices[i], count:choices.filter(Boolean).length};
    if(s){
      const {rng,schedule,offers,pending,players,...state}=s;
      if(s.classic){v.s={...state,players};return v;}
      const me=players[i];
      v.s={...state,players:players.map(({extra,...p})=>({...p,extra:p.i===i?extra:[]})),
        offers:offers.map(({person,type})=>({person,type})),
        pending:pending.filter(e=>e.i===i).map(({t,due,from})=>({t,due,from}))};
      if(me.c==='geng'){
        v.forecast=schedule[s.round+2];
        if(table.peek[i]) v.peek=R.routes(s,me).slice(0,2).map(r=>offers[r.t].good);
      }
    }
    return v;
  }
  function publish(){
    save();
    table.seats.forEach((q,i)=>{
      if(i && !q.cpu && !q.away) net.sendTo(i,{t:protocol,v:snapshot(i)});
    });
    display(snapshot(0));
  }
  function timer(){
    clearTimeout(alarm);
    if(table.expires) alarm=setTimeout(advance,Math.max(0,table.expires-Date.now()));
  }
  function phase(){
    const {s,code}=table;
    table.seq++;table.choices=[];table.peek=[];
    table.expires=code && s && R.durations[s.phase]?Date.now()+R.durations[s.phase]*1000:0;
    timer();publish();
  }
  function advance(){
    const {s,choices,seats}=table;
    if(!s || s.phase==='end') return;
    const game=rules();
    if(s.phase==='report') game.next(s);
    else{
      for(const p of s.players){
        if(!choices[p.i]){
          const seat=seats[p.i];
          choices[p.i]=seat.cpu||seat.away?game.bot(s,p,p.i%4):s.classic?game.auto(s,p):
            R.blank(s.phase==='route'?'go':p.route.pair!=null?R.actions(s,p)[0].id:'cash');
        }
      }
      if(s.phase==='route') game.move(s,choices.map(c=>c.id));
      else game.settle(s,choices);
    }
    phase();
  }
  function ready(){
    return table.seats.every((q,i)=>q.cpu || table.choices[i]);
  }
  function lock(i,m){
    const {s,seq,choices,seats}=table;
    if(!seats[i] || seats[i].away || m.seq!==seq) return;
    if(!s){
      if(m.t==='pick' && Object.hasOwn(R.roles,m.c) && (m.c!=='kai'||seats[i].kai)){
        const j=seats.findIndex(q=>q.c===m.c);
        if(j>=0 && !seats[j].cpu) return;
        if(j>=0) seats[j].c=seats[i].c;
        seats[i].c=m.c;publish();
      }
      return;
    }
    if(choices[i] || s.phase==='end') return;
    const p=s.players[i];
    if(!s.classic && m.t==='peek' && s.phase==='route' && p.c==='geng' && p.ready<=s.round){
      table.peek[i]=true; p.ready=s.round+4;publish();return;
    }
    if(m.t!=='lock' || !m.choice) return;
    const {id,card,skill}=m.choice;
    if(s.phase==='report'){
      if(id!=='next')return;
    }else if(skill==='geng' || !rules().valid(s,p,{id,card,skill})) return;
    choices[i]=s.phase==='report'?R.blank('next'):{id,card,skill};
    if(ready())advance();
    else {
      save();
      const count=choices.filter(Boolean).length;
      if(i) net.sendTo(i,{t:'locked',seq,count});
      net.broadcast({t:'count',seq,count});
      if(!i)display(snapshot(0));
      else {view.count=count;Q.updateRichClock?.();}
    }
  }
  function send(t,fields={}){
    const m={t,...fields,seq:view.seq};
    if(table) lock(0,m); else net.send(m);
  }
  function start(swap=false){
    if(!table || (table.s && table.s.phase!=='end'))return;
    const {seats}=table;
    if(swap){
      const list=seats.filter(q=>q.c!=='kai');
      const ids=list.map(q=>q.c);
      list.forEach((q,i)=>q.c=ids[(i+1)%ids.length]);
    }
    table.s=rules().create(seats.map(q=>q.c),table.rounds,crypto.getRandomValues(new Uint32Array(1))[0]);
    phase();
  }
  function lobby(){
    if(!table || table.s?.phase!=='end')return;
    table.s=null;
    for(const q of table.seats) if(q.away){q.cpu=true;q.away=false;q.key=null;}
    phase();
  }
  function host(resume){
    net.host({
      ready(code,k){
        ticket={host:true,code,k};
        table.code=code;
        if(resume && table.expires) table.expires=Math.max(table.expires,Date.now()+15000);
        timer();publish();
      },
      key:i=>table.seats[i].key,
      join(conn,re){
        if(re?.game!==protocol || (table.classic && !re.classic)) return -1;
        if(re.key){
          const q=table.seats[re.slot];
          if(!q || q.cpu || !Number.isInteger(re.slot) || re.slot<=0 || re.key!==q.key) return -1;
          q.away=false;return re.slot;
        }
        if(table.s)return -1;
        const i=table.seats.findIndex(q=>q.cpu);
        if(i<0)return -1;
        const q=table.seats[i];
        Object.assign(q,{cpu:false,away:false,key:secret(),kai:re.kai===true});
        if(q.c==='kai' && !q.kai) q.c=Object.keys(R.roles).find(c=>c!=='kai' && !table.seats.some(x=>x.c===c));
        return i;
      },
      back(){if(table)publish();},
      data(i,m){
        if(!m || typeof m!=='object')return;
        if(m.t==='bye'){
          const q=table.seats[i];
          q.away=false;q.cpu=true;q.key=null;
          if(table.s && table.s.phase!=='end' && ready()) advance();else publish();
        }else if(!table.seats[i]?.cpu) lock(i,m);
      },
      leave(i){
        if(!table)return;
        const q=table.seats[i];
        if(!q.cpu){q.away=true;publish();}
      },
      error:fail,
    },resume?ticket:undefined);
  }
  function open(c,count,rounds,online,classic=false){
    if(![8,16,24].includes(rounds)||!Number.isInteger(count)||count<2||count>8||!Object.hasOwn(R.roles,c))return;
    stop();
    const pool=Q.CAST.map(i=>Q.CHARS[i].id).filter(id=>id!==c);
    const seats=[c,...pool].slice(0,count).map((id,i)=>({c:id,cpu:i!==0,away:false,kai:i===0 && Q.kaiOpen()}));
    table={classic,seats,rounds,s:null,choices:[],seq:0,code:'',peek:[]};
    if(online)host(false);
    else{ticket={solo:true};start();}
  }
  function fail(msg){stop();display({error:msg});}
  function reconnect(msg){
    if(!ticket?.key || ++attempt>15) return fail(msg || '房主已離線');
    display({waiting:'重新連線中 · '+attempt+'/15'});
    clearTimeout(retry);
    retry=setTimeout(connect,2000);
  }
  function connect(){
    const {code}=ticket;
    net.join(code,{
      hello:()=>({t:'hi',re:{...ticket,game:protocol,classic:true,kai:Q.kaiOpen()}}),
      data(m){
        if(!m || typeof m!=='object')return;
        if(m.t==='locked' && view?.seq===m.seq) display({...view,locked:true,count:m.count,ms:Math.max(0,view.until-Date.now())});
        else if(m.t==='count' && view?.seq===m.seq){view.count=m.count;Q.updateRichClock?.();}
        else if(m.t==='you'){ticket.slot=m.slot;ticket.key=m.key;save();}
        else if(m.t===protocol && m.v?.i===ticket.slot){
          attempt=0;display({...m.v,until:Date.now()+m.v.ms});
        }else if(m.t==='full') fail('房間已滿、已開局或版本不同');
        else if(m.t==='lobby') fail('請輸入大富翁房號');
      },
      status:toast, close:()=>reconnect(),error:reconnect,
    });
  }
  function join(code){stop();ticket={code};connect();}
  function init(fn){
    render=fn;
    try{
      const data=JSON.parse(sessionStorage.getItem(storage));
      if(!data?.ticket) return false;
      ({table,ticket}=data);
      if(ticket.solo) publish();
      else if(ticket.host){
        table.seats.forEach((q,i)=>{if(i && !q.cpu)q.away=true;});
        host(true);
      }else connect();
      return true;
    }catch{stop();return false;}
  }
  function exit(){
    if(ticket?.key) net.send({t:'bye'});
    stop();display(null);
  }
  Q.RichRoom={init,start,open,join,exit,lobby,send};
})(window.Q);
