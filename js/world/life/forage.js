// Shared by the authoritative BFS and the cosmetic replay. No DOM or storage.
(function (root) {
  const Q = root.Q ||= {};
  const names = Object.freeze({'npc:lin':'阿林','npc:yu':'小雨','npc:mi':'小米'});
  const directions = Object.freeze([[0,1],[-1,0],[1,0],[0,-1]].map(Object.freeze));
  const limit = 192;
  function decode(message) {
    const {by,walk,ev} = message;
    if (!Object.hasOwn(names,by) || !walk || !Number.isSafeInteger(walk.at) || walk.at<=0 ||
        typeof walk.steps !== 'string' || !walk.steps.length || walk.steps.length>limit ||
        /[^0-3]/.test(walk.steps) || !Array.isArray(ev) || ev.length!==1 || ev[0]?.e!=='n') return;
    const {x,y} = ev[0];
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return;
    const node = Q.WR.nodeAt(x,y);
    if (node!=='tree' && node!=='rock') return;
    const path = [];
    let px=x, py=y;
    for (let i=walk.steps.length-1; i>=0; --i) {
      const d=Number(walk.steps[i]), [dx,dy]=directions[d];
      px-=dx; py-=dy;
      path.push({x:px+.5,y:py+.5,d});
    }
    return {actor:by,name:names[by],at:walk.at,path:path.reverse(),x,y,node};
  }
  Q.FORAGE = Object.freeze({names,directions,limit,decode});
})(globalThis);
