// The server has already committed depletion. This view never changes W, fog or a wallet.
(function (root) {
  const Q = root.Q ||= {};
  const step = 320, settle = 400;
  const opposite = [3,2,1,0];
  const materialFor=trip=>Object.keys(Q.ITEMS.NODES[trip.node].give)[0];
  function sample(trip, ms) {
    const {path,node}=trip, last=path.length-1;
    const work=Q.ITEMS.NODES[node].t*1000, walk=last*step;
    const duration=2*walk+work+2*settle;
    if (ms<0 || ms>=duration) return;
    const phase=ms-settle, elapsed=phase-walk;
    const active=elapsed>=0 && elapsed<work, carrying=elapsed>=work;
    const u=Math.max(0,Math.min(last,(carrying?2*walk+work-phase:phase)/step));
    const i=Math.min(Math.floor(u),Math.max(0,last-1));
    const a=path[i], b=path[i+1]||a, f=u-i;
    const moving=last>0 && phase>=0 && !active && phase<2*walk+work;
    const d=active ? path[last].d : carrying ? opposite[a.d] : a.d;
    const lift=Math.max(0,Math.min(1,elapsed/work));
    const pulse=active ? Math.sin(elapsed/work*3*Math.PI)**4 : 0;
    const [dx,dy]=Q.FORAGE.directions[d];
    return {rx:a.x+(b.x-a.x)*f,ry:a.y+(b.y-a.y)*f,d,moving,active,carrying,pulse,lift,
      frame:d*11+(moving ? 2+Math.floor(ms/96)%4 : Math.floor(ms/400)%2),
      dx:Math.round(dx*4*pulse),dy:Math.round(dy*4*pulse),duration};
  }

  function create({chars,tiles,img,ok,row,size,foot}) {
    const records=new Map(), sheets=new Map();
    function receive(message) {
      const trip=Q.FORAGE.decode(message);
      if (!trip || records.get(trip.actor)?.at>=trip.at) return;
      trip.received=performance.now();
      records.set(trip.actor,trip);
      return true;
    }
    // Use the town helper's four-direction atlas, with a distinct work uniform per resident.
    function atlas(actor) {
      if (!sheets.has(actor)) {
        const sheet=document.createElement('canvas');
        sheet.width=chars.naturalWidth; sheet.height=size;
        const g=sheet.getContext('2d');
        // Older browsers without Canvas filters still show the name and pack.
        if (actor!=='npc:mi' && 'filter' in g) g.filter=actor==='npc:lin'?'hue-rotate(-136deg)':'hue-rotate(115deg)';
        g.drawImage(chars,0,row*size,sheet.width,size,0,0,sheet.width,size);
        sheets.set(actor,sheet);
      }
      return sheets.get(actor);
    }
    function sprite(c,trip,p) {
      if (!ok(chars)) return;
      const x=Math.round(p.rx*size),y=Math.round(p.ry*size);
      c.save();
      c.fillStyle='#20283355'; c.beginPath(); c.ellipse(x,y-1,8,3,0,0,Math.PI*2); c.fill();
      c.drawImage(atlas(trip.actor),p.frame*size,0,size,size,x-size/2+p.dx,y-foot+p.dy,size,size);
      const [dx,dy]=Q.FORAGE.directions[p.d];
      if (p.active && p.pulse>.1) {
        const radius=Math.round(p.pulse*8);
        c.fillStyle=trip.node==='tree'?'#ffdc70':'#ccfaff';
        for (const direction of [-1,1]) {
          c.fillRect(x+dx*16+dy*radius*direction,y-8+dy*16-dx*radius*direction-radius,3,3);
        }
      }
      if (p.active || p.carrying) {
        const items=img('art/world/items.png');
        const material=materialFor(trip);
        const i=Q.ITEMS.ITEMS[material].ic;
        if(ok(items)) {
          // The live node has already been consumed. Show the material travelling
          // from its old position to the worker, never redraw a harvestable node.
          const startX=(trip.x+.5)*size-6, startY=(trip.y+.5)*size-8;
          const handX=x+(dx===1?-16:4), handY=y-12;
          const ix=startX+(handX-startX)*p.lift;
          const iy=startY+(handY-startY)*p.lift-4*Math.sin(p.lift*Math.PI);
          c.drawImage(items,i%5*32,Math.floor(i/5)*32,32,32,Math.round(ix),Math.round(iy),12,12);
        }
      }
      c.restore();
    }
    // Before the first research snapshot a device clock can be far off.
    function at(trip,now) { const age=performance.now()-trip.received, delta=now-trip.at; return sample(trip,Math.abs(delta-age)>1000 ? age : Math.max(0,delta)); }
    // 正在外出（不論在不在畫面裡）的居民名字：小鎮居民層據此不再畫第二個
    function away(now) { const s=new Set(); for(const trip of records.values()) if(at(trip,now)) s.add(trip.name); return s; }
    function visible(list,ctx,now,left,top,right,bottom) {
      const tags=[];
      for(const trip of records.values()) {
        const p=at(trip,now);
        if(!p || p.rx<left-1 || p.rx>right+1 || p.ry<top-1 || p.ry>bottom+1) continue;
        list.push([p.ry,()=>sprite(ctx,trip,p)]);
        tags.push({p,name:trip.name,status:p.active?'採集中':p.carrying?'帶料回程':'外出採集'});
      }
      return tags;
    }
    function preview(parent) {
      const trips=[...records.values()].sort((a,b)=>b.at-a.at);
      if (!trips.length) return;
      const cv=document.createElement('canvas'), caption=document.createElement('strong');
      cv.width=128;cv.height=80;
      cv.setAttribute('aria-hidden','true');
      parent.classList.add('rsReplay');
      parent.replaceChildren(cv,caption);
      const c=cv.getContext('2d'), nodes=img('art/world/nodes.png');
      let trip=trips[0], duration=sample(trip,0).duration;
      caption.textContent=trip.name+'・準備回放';
      let last=-Infinity, start;
      function draw(now) {
        if(!cv.isConnected) return;
        if([chars,tiles,nodes].some(a=>a.complete && !ok(a))) {
          caption.textContent=trip.name+'・無法載入回放圖像';
          cv.hidden=true;
          return;
        }
        requestAnimationFrame(draw);
        if(now-last<50 || !ok(chars) || !ok(tiles) || !ok(nodes)) return;
        last=now;start??=now;
        if(now-start>=duration) {
          const current=[...records.values()].sort((a,b)=>b.at-a.at);
          if(!current.length) return;
          const index=current.findIndex(r=>r===trip);
          trip=current[(index+1)%current.length];
          duration=sample(trip,0).duration;
          start=now;
        }
        const p=sample(trip,now-start);
        const material=materialFor(trip);
        const desc=trip.name+'・'+(p.carrying?'帶料回程':p.active?'採集'+Q.ITEMS.ITEMS[material].n:'前往採集點');
        if(caption.textContent!==desc) caption.textContent=desc;
        // A local diorama, never pan the player's camera or request remote map chunks.
        const lead=v=>Math.max(-16,Math.min(16,v*size/2));
        const ox=Math.round(64-p.rx*size-lead(trip.x+.5-p.rx));
        const oy=Math.round(52-p.ry*size-lead(trip.y+.5-p.ry));
        c.setTransform(1,0,0,1,ox,oy); c.imageSmoothingEnabled=false;
        const x0=Math.floor(-ox/size), y0=Math.floor(-oy/size);
        for(let x=x0;x<=x0+4;x++) for(let y=y0;y<=y0+3;y++) {
          const k=Q.WR.baseTile(x,y);
          c.drawImage(tiles,k*size,0,size,size,x*size,y*size,size,size);
        }
        // Pixel breadcrumbs follow the same bends as the recorded walk.
        c.fillStyle='#fcf6a5a0';
        for (const point of trip.path) c.fillRect(point.x*size-2,point.y*size-2,4,4);
        const n=Q.ITEMS.NODES[trip.node], sp=p.carrying?n.left:n.sp;
        const behind=p.ry<trip.y+.9;
        if(behind) sprite(c,trip,p);
        if(sp!==undefined) {
          c.save();
          if(behind) c.globalAlpha=.7;
          c.drawImage(nodes,sp*64,0,64,64,trip.x*size-16+Math.round(p.pulse*2),trip.y*size-32,64,64);
          c.restore();
        }
        if(!behind) sprite(c,trip,p);
      }
      requestAnimationFrame(draw);
    }
    return {receive,visible,away,preview,clear:()=>records.clear(),available:()=>records.size>0};
  }
  Q.FieldTrips=Object.freeze({create,sample});
})(globalThis);
