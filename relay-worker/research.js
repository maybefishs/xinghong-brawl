// Server-only. Definitions are immutable instructions from a finite planner.
// No client-supplied effect, path, balance delta or owner enters a transaction.
import '../js/world/contract.js';
import '../js/world/items.js';

const V = globalThis.Q.WORLD_V1;
const NPC = 'npc:mi';
const residents = new Set([NPC, 'npc:lin', 'npc:yu']);
const STOCK = 3, COOLDOWN = 60000, CARRY = 24, PUBLIC_EVENTS = 12;
const validWood = (wood, budget) => Number.isSafeInteger(wood) && wood > 0 && wood < budget;
const id = prefix => prefix + crypto.randomUUID();
const plain = o => o !== null && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype;
const exact = (o, keys) => plain(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
export class ResearchError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}
function requireRule(ok, code = 'bad', status = 400) {
  if (!ok) throw new ResearchError(code, status);
}

function validate(r) {
  requireRule(plain(r) && V.actions.includes(r.action));
  const keys = ['action'];
  if (r.action === 'design' || r.action === 'register') {
    keys.push('name', 'intent', 'budget');
    requireRule(typeof r.name === 'string' && /^[\p{Script=Han}a-zA-Z0-9]+$/u.test(r.name)
      && [...r.name].length >= 2 && [...r.name].length <= V.maxName);
    requireRule(V.intents.includes(r.intent) && Number.isSafeInteger(r.budget)
      && r.budget >= (r.intent === 'both' ? 3 : 2) && r.budget <= V.maxBudget);
    if (r.action === 'register' && Object.hasOwn(r, 'wood')) {
      keys.push('wood');
      requireRule(validWood(r.wood, r.budget));
    }
  } else if (r.action === 'page') {
    const cursor = Object.hasOwn(r, 'before') ? 'before' : 'since';
    keys.push(cursor);
    requireRule(Number.isSafeInteger(r[cursor]) && r[cursor] >= (cursor === 'before' ? 1 : 0));
  } else if (r.action !== 'sync') {
    keys.push('id');
    requireRule(typeof r.id === 'string' && /^(def|item):[0-9a-f-]{36}$/.test(r.id));
  }
  if (r.action !== 'design' && r.action !== 'sync' && r.action !== 'page') {
    keys.push('rid');
    requireRule(typeof r.rid === 'string' && /^[a-zA-Z0-9_-]{12,64}$/.test(r.rid));
  }
  requireRule(exact(r, keys));
  return JSON.stringify(keys.map(k => r[k])); // stable across JSON key order
}

// The gateway validates before reserving model quota. No player can pilot a resident.
export function validateResearch(body) {
  requireRule(exact(body, ['actor', 'request']));
  requireRule(typeof body.actor === 'string' && body.actor.length > 0 && !/^npc:/i.test(body.actor));
  return validate(body.request);
}

// Bounded search. Wood improves surveying, stone improves navigation.
// For a dual tool maximize the weaker function before total duration.
function plan({ name, intent, budget }, selectedWood) {
  // v1's dual component set must not change when new components ship.
  const kinds = intent === 'both' ? ['survey', 'visit'] : [intent];
  let best;
  for (let wood = 1; wood < budget; wood++) {
    if (selectedWood !== undefined && selectedWood !== wood) continue;
    const stone = budget - wood;
    const components = kinds.map(kind => {
      const bonus = kind === 'timber'
        ? V.materialTraits.wood.hardness * wood + V.materialTraits.stone.density
        : 2 * (kind === 'survey' ? wood : stone);
      return { kind, seconds: Math.min(V.maxSeconds, 10 * (budget + bonus)) };
    });
    const score = Math.min(...components.map(c => c.seconds));
    if (!best || score > best.score) best = { score, components, cost: { wood, stone } };
  }
  const icons = kinds.map(k => ({ survey: 'pick', visit: 'rope', timber: 'axe' })[k]);
  return { name, intent, budget, cost: best.cost, components: best.components, icons };
}

function legal(d) {
  requireRule(exact(d, ['id', 'creator', 'version', 'createdAt', 'firstAt', 'enabled', 'name',
    'intent', 'budget', 'cost', 'components', 'icons']) && d.version === V.version
    && typeof d.enabled === 'boolean' && Number.isSafeInteger(d.createdAt)
    && (d.firstAt === null || Number.isSafeInteger(d.firstAt)), 'disabled', 409);
  const { name, intent, budget, cost, components, icons } = d;
  validate({ action: 'design', name, intent, budget });
  // Re-derive the exact permitted component set, prices and assets even on read.
  requireRule(plain(cost) && validWood(cost.wood, budget)
    && JSON.stringify(plan(d, cost.wood)) === JSON.stringify({ name, intent, budget, cost, components, icons })
    && icons.every(k => Object.hasOwn(globalThis.Q.ITEMS.ITEMS, k)), 'disabled', 409);
  return d;
}

export class Research {
  constructor(players, schedule) {
    this.db = players;
    this.schedule = schedule;
    this.sql = players.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS lab_defs (
        id TEXT PRIMARY KEY, creator TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        data TEXT NOT NULL, firstAt INTEGER, enabled INTEGER NOT NULL DEFAULT 1);
      CREATE INDEX IF NOT EXISTS lab_creator ON lab_defs(creator);
      CREATE TABLE IF NOT EXISTS lab_index (
        seq INTEGER PRIMARY KEY, defId TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS lab_units (
        iid TEXT PRIMARY KEY, owner TEXT NOT NULL, defId TEXT NOT NULL, version INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS lab_owner ON lab_units(owner);
      CREATE TABLE IF NOT EXISTS lab_effects (
        actor TEXT NOT NULL, kind TEXT NOT NULL, untilMs INTEGER NOT NULL, PRIMARY KEY(actor,kind));
      CREATE TABLE IF NOT EXISTS lab_receipts (
        actor TEXT NOT NULL, rid TEXT NOT NULL, request TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(actor,rid));
      CREATE TABLE IF NOT EXISTS lab_history (
        seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, source TEXT NOT NULL, reason TEXT NOT NULL, impact TEXT NOT NULL, audit TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS lab_supply (
        actor TEXT PRIMARY KEY, ticket TEXT NOT NULL UNIQUE, node TEXT NOT NULL, due INTEGER NOT NULL, paid INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS lab_resident (
        id TEXT PRIMARY KEY, wood INTEGER NOT NULL, stone INTEGER NOT NULL, nextAt INTEGER NOT NULL);
    `);
    // Backfill the bounded pre-index catalog once, without rewriting any definition.
    // If a rollback appended rows, pick those up too. New ids never reuse a sequence.
    this.sql.exec(`INSERT INTO lab_index(defId,revision)
      SELECT id,(SELECT COALESCE(MAX(revision),0) FROM lab_index) + rowid
      FROM lab_defs WHERE rowid > (SELECT COALESCE(MAX(seq),0) FROM lab_index)
      ORDER BY rowid`);
  }
  changed(key) {
    this.sql.exec('UPDATE lab_index SET revision=(SELECT MAX(revision)+1 FROM lab_index) WHERE defId=?', key);
  }
  event(at, source, reason, impact, audit) {
    this.sql.exec('INSERT INTO lab_history(at,source,reason,impact,audit) VALUES(?,?,?,?,?)',
      at, source, reason, impact, JSON.stringify(audit));
  }
  unpack(row) {
    try {
      const raw = JSON.parse(row.data);
      requireRule(plain(raw) && raw.id === row.id && raw.creator === row.creator && raw.name === row.name);
      return legal({ ...raw, firstAt: row.firstAt, enabled: row.enabled === 1 });
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof ResearchError) throw new ResearchError('disabled', 409);
      throw e;
    }
  }
  readable(rows) {
    // A newer schema, malformed record or unapproved component stays on disk.
    // Do not allow a single such definition to make every other snapshot fail.
    const valid = [];
    for (const row of rows) {
      try { valid.push(this.unpack(row)); }
      catch (e) {
        if (!(e instanceof ResearchError)) throw e;
        console.warn('research: quarantined definition', row.id);
      }
    }
    return valid;
  }
  definition(key) {
    const row = this.db.one('SELECT * FROM lab_defs WHERE id=?', key);
    requireRule(row, 'no_item', 404);
    const d = this.unpack(row);
    requireRule(d.enabled && d.id === key, 'disabled', 409);
    return d;
  }
  // Maintenance only, deliberately unreachable from any client action.
  setEnabled(key, enabled, now = Date.now()) {
    requireRule(typeof enabled === 'boolean');
    this.db.ctx.storage.transactionSync(() => {
      const row = this.db.one('SELECT * FROM lab_defs WHERE id=?', key);
      requireRule(row, 'no_item', 404);
      if (enabled) this.unpack(row);
      if (row.enabled === +enabled) return;
      this.changed(key);
      this.sql.exec('UPDATE lab_defs SET enabled=? WHERE id=?', +enabled, key);
      this.event(now, 'system', '內容管理', enabled ? '恢復配方' : '停用配方', { key, enabled });
    });
  }
  register(actor, draft, now) {
    const owned = this.db.all('SELECT * FROM lab_defs WHERE creator=?', actor);
    const same = this.readable(owned).find(d => d.intent === draft.intent && d.budget === draft.budget);
    if (same && actor === NPC) return this.definition(same.id);
    requireRule(!same && !this.db.one('SELECT id FROM lab_defs WHERE name=?', draft.name), 'duplicate', 409);
    // Append-only index makes the cap check independent of the catalog size.
    const n = this.db.one('SELECT COALESCE(MAX(seq),0) n FROM lab_index').n;
    const reserved = actor === NPC ? 0 : V.intents.length -
      this.db.one('SELECT COUNT(*) n FROM lab_defs WHERE creator=?', NPC).n;
    requireRule(owned.length < V.maxPerCreator && n < V.maxCatalog - reserved, 'full', 409);
    const d = legal({ ...draft, id: id('def:'), creator: actor, version: V.version, createdAt: now, firstAt: null, enabled: true });
    this.sql.exec('INSERT INTO lab_defs(id,creator,name,data) VALUES(?,?,?,?)', d.id, actor, d.name, JSON.stringify(d));
    this.sql.exec('INSERT INTO lab_index(defId,revision) SELECT ?,COALESCE(MAX(revision),0)+1 FROM lab_index', d.id);
    this.event(now, residents.has(actor) ? actor : 'player', '通過研究審核', d.name, { actor, id: d.id, version: d.version });
    return d;
  }
  spend(actor, d, action) {
    const delta = Object.fromEntries(Object.entries(d.cost).map(([k, v]) => [k, -v]));
    if (!residents.has(actor)) return this.db.payWithin({ pay: [[actor, delta]], why: 'lab_' + action }).w[actor];
    const stock = this.db.one('SELECT wood,stone FROM lab_resident WHERE id=?', actor);
    requireRule(stock && V.materials.every(k => stock[k] >= d.cost[k]), 'funds', 409);
    this.sql.exec('UPDATE lab_resident SET wood=wood-?,stone=stone-? WHERE id=?', d.cost.wood, d.cost.stone, actor);
  }
  craft(actor, definition, now) {
    // Even trusted resident callers must spend against the current approved recipe.
    const d = this.definition(definition.id);
    requireRule(this.db.one('SELECT COUNT(*) n FROM lab_units WHERE owner=?', actor).n < CARRY, 'full', 409);
    const wallet = this.spend(actor, d, 'craft');
    const iid = id('item:');
    this.sql.exec('INSERT INTO lab_units(iid,owner,defId,version) VALUES(?,?,?,?)', iid, actor, d.id, d.version);
    if (d.firstAt === null) {
      this.sql.exec('UPDATE lab_defs SET firstAt=? WHERE id=?', now, d.id);
      this.changed(d.id);
    }
    this.event(now, residents.has(actor) ? actor : 'player', '完成製作', d.name, { actor, iid, id: d.id, cost: d.cost });
    return wallet;
  }
  use(actor, iid, now) {
    const unit = this.db.one('SELECT defId,version FROM lab_units WHERE iid=? AND owner=?', iid, actor);
    requireRule(unit, 'no_item', 404);
    const d = this.definition(unit.defId);
    requireRule(unit.version === d.version, 'disabled', 409);
    for (const { kind, seconds } of d.components) {
      const old = this.db.one('SELECT untilMs FROM lab_effects WHERE actor=? AND kind=?', actor, kind);
      requireRule(!old || old.untilMs <= now, 'active', 409);
      this.sql.exec('INSERT OR REPLACE INTO lab_effects(actor,kind,untilMs) VALUES(?,?,?)', actor, kind, now + seconds * 1000);
    }
    this.sql.exec('DELETE FROM lab_units WHERE iid=? AND owner=?', iid, actor);
    this.event(now, residents.has(actor) ? actor : 'player', '開始探索', d.name, { actor, iid, id: d.id, effects: d.components });
  }
  // 暫停的定義保留原實例與投入。只展示最早一件可用成品，恢復時仍按原順序。
  offer(catalog) {
    if (!this.schedule) return null;
    const units = this.db.all('SELECT iid,defId,version FROM lab_units WHERE owner=? ORDER BY rowid', NPC);
    if (!units.length) return null;
    // The resident can also manufacture a validated player design. Bound lookup by actual stock.
    catalog ??= this.readable(this.db.all(
      'SELECT d.* FROM lab_defs d JOIN lab_units u ON u.defId=d.id WHERE u.owner=? LIMIT ?', NPC, CARRY));
    for (const unit of units) {
      const d = catalog.find(x => x.id === unit.defId && x.enabled && x.version === unit.version);
      if (d) return { iid: unit.iid, defId: d.id, cost: d.cost };
    }
    return null;
  }
  // One bounded decision when the world wakes. Never backfill missed intervals.
  direct(now) {
    if (!this.schedule) return;
    const resident = this.db.one('SELECT nextAt FROM lab_resident WHERE id=?', NPC);
    if (resident && (resident.nextAt > now || this.offer())) return;
    const { need, period } = this.schedule(now);
    if (!V.intents.includes(need)) return;
    if (!resident) this.sql.exec('INSERT INTO lab_resident(id,wood,stone,nextAt) VALUES(?,?,?,0)', NPC, STOCK, STOCK);
    this.sql.exec('UPDATE lab_resident SET nextAt=? WHERE id=?', now + COOLDOWN, NPC);
    const stock = this.db.one('SELECT wood,stone FROM lab_resident WHERE id=?', NPC);
    // Prefer proven recipes at the market. Never move a player's own copy or grant free inventory.
    // First stock the resident's own recipe. Only after a completed replenishment
    // cycle can the workshop source a community design.
    const local = resident && this.readable(this.db.all(
      'SELECT * FROM lab_defs ORDER BY rowid DESC LIMIT ?', V.pageSize)).find(d =>
        !residents.has(d.creator) && d.enabled && d.firstAt !== null && d.firstAt <= now &&
        V.materials.every(k => stock[k] >= d.cost[k]));
    if (local) {
      this.craft(NPC, local, now);
      this.event(now, 'director', '小米試作在地配方', '可交換' + local.name, {period, id:local.id, cost:local.cost});
      return;
    }
    const rows = this.db.all('SELECT * FROM lab_defs WHERE creator=?', NPC);
    const known = this.readable(rows).find(d => d.intent === need);
    if (known ? !known.enabled : rows.length >= V.intents.length) return;
    let name = '小米' + ({ survey: '採集羅盤', visit: '巡遊手帳', both: '探索地圖', timber: '林間指引' })[need];
    if (!known && this.db.one('SELECT id FROM lab_defs WHERE name=?', name)) name += crypto.randomUUID().slice(0, 6);
    const request = { action: 'design', name, intent: need, budget: STOCK };
    validate(request);
    const draft = plan(request);
    if (!V.materials.every(k => stock[k] >= draft.cost[k])) return;
    const d = this.register(NPC, draft, now);
    this.craft(NPC, d, now);
    this.event(now, 'director', '小米需要補充探路材料', '可交換' + d.name, { period, need, id: d.id, cost: d.cost });
  }
  barter(actor, iid, now) {
    const offer = this.offer();
    requireRule(offer && offer.iid === iid, 'stale', 409);
    const d = this.definition(offer.defId);
    const wallet = this.spend(actor, d, 'barter');
    this.sql.exec('UPDATE lab_units SET owner=? WHERE iid=? AND owner=?', actor, iid, NPC);
    this.sql.exec('UPDATE lab_resident SET wood=wood+?,stone=stone+?,nextAt=? WHERE id=?',
      d.cost.wood, d.cost.stone, now + COOLDOWN, NPC);
    this.event(now, NPC, '換回材料', d.name, { actor, iid, id: d.id, cost: d.cost });
    return wallet;
  }
  // One stable order for scrolling and one latest-change index for incremental sync.
  // A changed item advances to a fresh revision. Multiple updates coalesce to its
  // latest authoritative state, with no unbounded list of old payloads.
  events() { return this.db.all('SELECT at,source,reason,impact FROM lab_history ORDER BY seq DESC LIMIT ?', PUBLIC_EVENTS); }
  snapshot(actor, now, request = {}) {
    const page = request.action === 'page';
    const delta = page && Object.hasOwn(request, 'since');
    const head = this.db.one('SELECT COALESCE(MAX(revision),0) rev FROM lab_index').rev;
    requireRule(!delta || request.since <= head);
    const rows = this.db.all(`SELECT i.seq,i.revision,d.* FROM lab_index i
      CROSS JOIN lab_defs d ON d.id=i.defId WHERE ${delta
        ? 'i.revision>? ORDER BY i.revision' : 'i.seq<? ORDER BY i.seq DESC'} LIMIT ?`,
      delta ? request.since : request.before ?? Number.MAX_SAFE_INTEGER, V.pageSize + 1);
    const more = rows.length > V.pageSize;
    if (more) rows.pop();
    const revision = delta && more ? rows.at(-1).revision : head;
    const before = !delta && more ? rows.at(-1).seq : null;
    const catalog = this.readable(rows);
    const instances = this.db.all('SELECT iid,defId,version FROM lab_units WHERE owner=? ORDER BY rowid DESC LIMIT ?', actor, CARRY);
    const active = {};
    for (const { kind, untilMs } of this.db.all('SELECT kind,untilMs FROM lab_effects WHERE actor=? AND untilMs>?', actor, now)) {
      if (Object.hasOwn(V.components, kind)) active[kind] = untilMs;
    }
    const events = this.events();
    const offer = this.offer();
    if (page) return { page: delta ? 'delta' : 'older', catalog, instances, active, events, offer, now,
      revision, before, more };
    if (offer && !catalog.some(d => d.id === offer.defId)) catalog.push(this.definition(offer.defId));
    const publicCount = catalog.length;
    // These trailing rows are for the account's own snapshot only.
    const pinned = new Set(instances.map(item => item.defId));
    const last = this.db.one('SELECT id FROM lab_defs WHERE creator=? ORDER BY rowid DESC LIMIT 1', actor);
    if (last) pinned.add(last.id);
    for (const row of catalog) pinned.delete(row.id);
    if (pinned.size) {
      const slots = Array.from(pinned, () => '?').join(',');
      catalog.push(...this.readable(this.db.all('SELECT * FROM lab_defs WHERE id IN (' + slots + ')', ...pinned)));
    }
    return { catalog, publicCount, instances, active, events, offer, now, revision, before };
  }
  run(body, now = Date.now(), policy = {}) {
    const signature = validateResearch(body);
    const { actor, request: r } = body;
    return this.db.ctx.storage.transactionSync(() => {
      const player = this.db.one('SELECT coins,wood,stone,brick,bag FROM players WHERE id=?', actor);
      requireRule(player, 'no_player', 404);
      const response = {};
      const previous = r.rid && this.db.one('SELECT request FROM lab_receipts WHERE actor=? AND rid=?', actor, r.rid);
      if (previous) {
        requireRule(signature === previous.request, 'rid_conflict', 409);
        response.replay = true;
      } else {
        if (r.action === 'barter') {
          requireRule(this.db.one('SELECT COUNT(*) n FROM lab_units WHERE owner=?', actor).n < CARRY, 'full', 409);
        }
        switch (r.action) {
          case 'sync': this.direct(now); break;
          case 'page': break;
          case 'design': response.draft = plan(r, validWood(policy?.wood, r.budget) ? policy.wood : undefined); break;
          case 'register': this.register(actor, plan(r, r.wood), now); break;
          case 'craft': response.wallet = this.craft(actor, r, now); break;
          case 'use': this.use(actor, r.id, now); break;
          case 'barter': response.wallet = this.barter(actor, r.id, now); break;
          default: throw new ResearchError('bad', 400);
        }
        if (r.rid) this.sql.exec('INSERT INTO lab_receipts(actor,rid,request,at) VALUES(?,?,?,?)', actor, r.rid, signature, now);
      }
      if (!response.wallet && (response.replay || r.action === 'sync')) {
        const { coins, wood, stone, brick, bag } = player;
        response.wallet = { coins, mats: { wood, stone, brick }, bag: JSON.parse(bag || '{}') };
      }
      response.state = this.snapshot(actor, now, r);
      return response;
    });
  }
}
