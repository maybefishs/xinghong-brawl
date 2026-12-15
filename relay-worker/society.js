import { SHIFT, orderSupplies } from './supply.js';
// Players 在獨立 transactionSync 中呼叫。不跑背景計時器，喚醒時只結算最近四班。
const LIN = 'npc:lin', YU = 'npc:yu';
const names = { [LIN]: '阿林', [YU]: '小雨' };
const BATCH = 4, INITIAL = 24;

function residents(lab) {
  return lab.db.all('SELECT id,wood,stone,nextAt FROM lab_resident WHERE id IN (?,?) ORDER BY id', LIN, YU);
}

// 阿林在集市接單，小雨負責出外探勘。兩人都只可拿自己的材料買賣。
function shift(lab, at, plans, policy) {
  const [lin, yu] = residents(lab);
  const schedule = lab.schedule(at);
  const goal = ['survey', 'visit', 'both'].includes(policy.need) ? policy.need : schedule.need;
  const market = policy.event === 'market' || (policy.event !== 'trail' && Math.floor(at / SHIFT) % 2 === 0);
  const [seller, buyer] = market ? [lin, yu] : [yu, lin];
  const feasible = plans.filter(d => d.createdAt <= at && globalThis.Q.WORLD_V1.materials.every(k =>
    d.cost[k] <= seller[k] && d.cost[k] <= buyer[k]));
  const chosen = feasible.find(d => d.intent === goal) || feasible[0];
  if (!chosen) return false;

  // 不信任先前讀到的配方。製作與使用重新依版本、停用狀態和所有權驗證。
  const d = lab.definition(chosen.id);
  lab.craft(seller.id, d, at);
  const { iid } = lab.db.one('SELECT iid FROM lab_units WHERE owner=? AND defId=? AND version=? ORDER BY rowid DESC LIMIT 1',
    seller.id, d.id, d.version);
  lab.spend(buyer.id, d, 'barter');
  lab.sql.exec('UPDATE lab_resident SET wood=wood+?,stone=stone+? WHERE id=?', d.cost.wood, d.cost.stone, seller.id);
  lab.sql.exec('UPDATE lab_units SET owner=? WHERE iid=? AND owner=?', buyer.id, iid, seller.id);
  lab.use(buyer.id, iid, at);
  lab.event(at, 'director', market ? '集市補貨' : '探路隊整裝',
    names[buyer.id] + '向' + names[seller.id] + '換了' + d.name + '並啟用',
    { event: market ? 'market' : 'trail', period: schedule.period, goal, seller: seller.id,
      buyer: buyer.id, id: d.id, version: d.version, iid, cost: d.cost });
  return true;
}

export function advance(lab, now, policy = {}) {
  if (!Number.isSafeInteger(now) || now < 0 || now > 8.64e15 - SHIFT) throw new RangeError('world time');
  if (!lab.schedule) return { steps: 0, trades: 0, nextAt: null };
  const people = residents(lab);
  const due = people.length ? Math.max(...people.map(r => r.nextAt)) : now;
  if (due > now) return { steps: 0, trades: 0, nextAt: due };
  const plans = lab.readable(lab.db.all(
    'SELECT * FROM lab_defs WHERE enabled=1 AND creator NOT IN (?,?,?) ORDER BY rowid DESC LIMIT ?',
    'npc:mi', LIN, YU, globalThis.Q.WORLD_V1.pageSize));
  if (!people.length && !plans.length) return { steps: 0, trades: 0, nextAt: null };

  // 只有初次啟動發給居民有限的原料。庫存歸零、重連或 Worker 重啟都不補發。
  if (!people.length) {
    for (const id of [LIN, YU]) lab.sql.exec(
      'INSERT INTO lab_resident(id,wood,stone,nextAt) VALUES(?,?,?,?)', id, INITIAL, INITIAL, now);
  } else if (people.length !== 2) {
    throw new Error('incomplete resident ledger');
  }

  const elapsed = 1 + Math.floor((now - due) / SHIFT);
  const steps = Math.min(BATCH, elapsed);
  const nextAt = due + elapsed * SHIFT;
  let trades = 0;
  for (let n = steps; n > 0; n--) {
    // 後續班次可能才有合法配方。不能把剛登錄的設計套用在發明前。
    if (plans.length && shift(lab, nextAt - n * SHIFT, plans, policy ?? {})) trades++;
  }
  // Missed shifts do not cause historical harvests from today's live terrain.
  orderSupplies(lab, plans, now);
  lab.sql.exec('UPDATE lab_resident SET nextAt=? WHERE id IN (?,?)', nextAt, LIN, YU);
  return { steps, trades, nextAt };
}
