// Internal only. A shift may request work, never mint stock. Town owns the
// harvest and Players owns its receipt. Neither side accepts client quantities.
import '../js/town-map.js';
import '../js/world/items.js';
import '../js/world/rules.js';
import '../js/world/transit.js';
import '../js/world/contract.js';
import '../js/world/landmarks.js';

import '../js/world/life/forage.js';
const {names,directions,limit} = globalThis.Q.FORAGE;
const sources = Object.freeze({wood:'tree', stone:'rock'});
const materials = Object.keys(sources);
const batch = Object.keys(names).length;
export const RETRY_MS = 60_000;
export const SHIFT = 15 * 60_000;
const yieldFor = (node, material) => globalThis.Q.ITEMS.NODES[node].give[material];

export function orderSupplies(lab, plans, now) {
  if (!plans.length) return;
  for (const stock of lab.db.all('SELECT * FROM lab_resident')) {
    if (!Object.hasOwn(names, stock.id)) continue;
    const mi = stock.id === 'npc:mi';
    // A paid exchange replenishes the merchant. Don't count that stock twice.
    const incoming = mi ? lab.offer()?.cost : null;
    const design = plans.find(d => d.createdAt <= now && (!mi || (d.firstAt !== null && d.firstAt <= now)));
    if (!design) continue;
    const shortage = k => design.cost[k] - stock[k] - (incoming?.[k] ?? 0);
    const material = materials.reduce((a,b) =>
      shortage(b) > shortage(a) ? b : a);
    if (shortage(material) <= 0) continue;
    lab.sql.exec(`INSERT INTO lab_supply(actor,ticket,node,due,paid) VALUES(?,?,?,?,0)
      ON CONFLICT(actor) DO UPDATE SET ticket=excluded.ticket,node=excluded.node,due=excluded.due,paid=0
      WHERE lab_supply.paid=1 AND lab_supply.due<excluded.due`,
      stock.id, crypto.randomUUID(), sources[material], now);
  }
}

export function pending(lab) {
  return lab.schedule ? lab.db.all('SELECT ticket,actor,node FROM lab_supply WHERE paid=0 ORDER BY actor LIMIT ?', batch) : [];
}

function validReceipt(r) {
  if (r?.expired === true) {
    const {expired, ...original} = r;
    return receiptStatus(original) === 'expired';
  }
  return receiptStatus(r) === 'valid';
}

function receiptStatus(r) {
  if (!r || Object.keys(r).sort().join(',') !== 'node,ticket,x,y' ||
      typeof r.ticket !== 'string' || r.ticket.length !== 36 ||
      !Number.isSafeInteger(r.x) || !Number.isSafeInteger(r.y) || !Object.values(sources).includes(r.node)) return false;
  const {WR,LANDMARKS} = globalThis.Q;
  return WR.nodeAt(r.x,r.y) === r.node && LANDMARKS.zone(r.x,r.y) === 'nature' && !LANDMARKS.reserved(r.x,r.y)
    ? 'valid' : 'expired';
}

export function deliver(lab, body, now) {
  if (!body || Object.keys(body).join() !== 'receipts' || !Array.isArray(body.receipts) ||
      body.receipts.length < 1 || body.receipts.length > batch) return null;
  // A stale location after a map update must not freeze other residents.
  const receipts = body.receipts.filter(validReceipt);
  if (!receipts.length) return null;
  return lab.db.ctx.storage.transactionSync(() => {
    const jobs = pending(lab);
    const used = new Set();
    let cancelled = 0;
    for (const {ticket,node,x,y,expired} of receipts) {
      const job = jobs.find(j => j.ticket === ticket && j.node === node);
      if (!job || used.has(ticket) || !Object.hasOwn(names, job.actor)) continue;
      used.add(ticket);
      // Both stores must agree the original site is obsolete. Retire the job
      // without credit or a second harvest. Only a new shift can issue another.
      if (expired) {
        lab.sql.exec('DELETE FROM lab_supply WHERE actor=? AND ticket=? AND paid=0',job.actor,ticket);
        ++cancelled;
        lab.event(now,'director',names[job.actor]+'採集點變更','本次未入庫，下班次再尋找材料',
          {event:'forage_cancelled',actor:job.actor,ticket,node,x,y});
        continue;
      }
      const material = materials.find(k => sources[k] === node);
      const amount = yieldFor(node, material);
      if (!Number.isSafeInteger(amount) || amount <= 0 ||
          !lab.db.one('SELECT 1 FROM lab_resident WHERE id=?',job.actor)) throw Error('invalid delivery');
      lab.sql.exec('UPDATE lab_resident SET wood=wood+?,stone=stone+? WHERE id=?',
        material === 'wood' ? amount : 0, material === 'stone' ? amount : 0, job.actor);
      lab.sql.exec('UPDATE lab_supply SET paid=1 WHERE ticket=?',ticket);
      const label = globalThis.Q.ITEMS.ITEMS[material].n;
      lab.event(now,'director',names[job.actor]+'外出採集','帶回'+label+' × '+amount,
        {event:'forage',actor:job.actor,ticket,node,x,y,material,amount});
    }
    return {events:lab.events(), delivered:used.size-cancelled,cancelled};
  });
}

// Fictional field work starts in wild terrain. Check the live grid on every
// trip, including the approach tile. No path through a lot, wall or landmark.
const camps = [[150,162],[138,-54],[162,174]];
const searchOrder = [3,2,0,1]; // preserve existing north/east/south/west tie-breaks
export function findSource(W, node, origin) {
  const { WR, LANDMARKS } = globalThis.Q;
  const wild = (x,y) => LANDMARKS.zone(x,y)==='nature' && !LANDMARKS.reserved(x,y) &&
    !W.lot(...WR.lotOf(x,y)) && !W.tiles.has(x+','+y) && !WR.LAYERS.some(layer=>W.occ(x,y,layer));
  if (!wild(...origin) || W.solid(...origin)) return;
  const queue = [[...origin,'']], seen = new Set([origin.join(',')]);
  for (let i=0; i<queue.length && i<limit; ++i) {
    const [px,py,steps] = queue[i];
    for (const d of searchOrder) {
      const [dx,dy]=directions[d];
      const x=px+dx, y=py+dy, key=x+','+y;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!wild(x,y)) continue;
      if (W.node(x,y)===node) return {x,y,pos:{x:px+0.5,y:py+0.5},steps:steps+d};
      if (!W.solid(x,y)) queue.push([x,y,steps+d]);
    }
  }
}

function harvest(town, job, now) {
  const {actor,ticket,node} = job;
  if (!Object.hasOwn(names,actor) || !Object.values(sources).includes(node)) return;
  const receipt = town.rows('SELECT ticket,node,x,y FROM town_delivery WHERE actor=? AND ticket=?',actor,ticket)[0];
  if (receipt) return receiptStatus(receipt)==='expired' ? {...receipt,expired:true} : receipt;
  const camp = camps[Object.keys(names).indexOf(actor)];
  const found = findSource(town.W,node,camp);
  if (!found) return;
  const {x,y,pos} = found;
  const plan = town.plan(actor,{op:'gather',x,y},false,pos);
  const ev = plan.ev[0];
  if (ev.e !== 'n' || globalThis.Q.LANDMARKS.denies(town.W,ev)) return;
  // Record the claim and depletion together, then update memory. A network
  // failure can resend this receipt, never consume another node for this job.
  town.ctx.storage.transactionSync(()=>{
    town.persist(ev,actor,now);
    town.sql.exec('INSERT OR REPLACE INTO town_delivery(actor,ticket,node,x,y) VALUES(?,?,?,?,?)',actor,ticket,node,x,y);
  });
  town.W.apply(ev);
  town.cast({t:'w',ev:[ev],by:actor,walk:{at:now,steps:found.steps}});
  return {ticket,node,x,y};
}

export async function fillOrders(town, players, orders) {
  if (!orders?.length || orders.length > batch) return;
  const now = Date.now();
  if (town.nextForage > now) return;
  town.nextForage = now + RETRY_MS;
  const receipts = [];
  for (const job of orders) {
    try {
      const receipt = harvest(town,job,now);
      if (receipt) receipts.push(receipt);
    } catch { console.error('resident harvest deferred'); }
  }
  if (!receipts.length) return;
  const r = await players.fetch('https://players/internal/resupply', {
    method:'POST', body:JSON.stringify({receipts})
  });
  if (!r.ok) throw Error('delivery pending');
  const {events,delivered,cancelled=0} = await r.json();
  return {events,complete:delivered + cancelled === orders.length};
}
