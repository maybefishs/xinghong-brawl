const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
require('../../js/world/life/schedule.js');
let Research, advance;
before(async () => {
  ({ Research } = await import('../../relay-worker/research.js'));
  ({ advance } = await import('../../relay-worker/society.js'));
});

const start = Date.UTC(2026,11,15,0); // 台灣早班
const shift = 900000, actor = 'ABCDEFGH';
function world(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const all = (sql, ...args) => db.prepare(sql).all(...args).map(r => ({...r}));
  const one = (...args) => all(...args)[0];
  const sql = {exec(q,...args) {
    if (!args.length && q.includes(';')) return db.exec(q);
    const rows = all(q,...args);
    return {toArray: () => rows};
  }};
  function transactionSync(fn) {
    db.exec('BEGIN');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  db.exec(`CREATE TABLE players(id TEXT PRIMARY KEY, coins INTEGER, wood INTEGER, stone INTEGER, brick INTEGER, bag TEXT);
    INSERT INTO players VALUES ('ABCDEFGH',22,7,9,0,'{}')`);
  const server = {ctx:{storage:{transactionSync}}, sql, all, one};
  const make = () => new Research(server, globalThis.Q.LIFE.schedule);
  let lab = make();
  const register = (intent, now = start) => {
    const request = {action:'register', rid:crypto.randomUUID(), intent, budget:4, wood:2, name:'鹿港'+intent};
    const {state} = lab.run({actor,request},now);
    return state.catalog.find(d => d.creator === actor && d.intent === intent);
  };
  const wake = (now, policy) => transactionSync(() => advance(lab, now, policy));
  const events = () => all("SELECT at,audit FROM lab_history WHERE source='director' ORDER BY seq").map(r => ({at:r.at, ...JSON.parse(r.audit)}));
  const materials = () => one("SELECT SUM(wood+stone) AS n FROM lab_resident WHERE id IN ('npc:lin','npc:yu')").n;
  return {register, wake, all, one, events, materials, db, lab, restart() { lab = make(); }};
}

test('居民用自己的材料製作玩家設計並交換使用，首次製作與探索紀錄一致', t => {
  const w = world(t);
  const player = w.one('SELECT * FROM players');
  assert.equal(w.wake(start).trades,0);
  assert.equal(w.materials(),null);
  const d = w.register('both');
  assert.deepEqual(w.wake(start), {steps:1,trades:1,nextAt:start+shift});
  const event = w.events()[0];
  assert.equal(event.id,d.id);
  assert.equal(event.buyer,'npc:yu');
  assert.equal(event.seller,'npc:lin');
  assert.equal(w.materials(),92);
  assert.equal(w.one('SELECT COUNT(*) AS n FROM lab_units').n,0);
  assert.equal(w.lab.definition(d.id).firstAt,start);
  assert.deepEqual(w.one('SELECT * FROM players'),player);
  for (const c of d.components) {
    assert.equal(w.one('SELECT untilMs FROM lab_effects WHERE actor=? AND kind=?',event.buyer,c.kind).untilMs,start+c.seconds*1000);
  }
  const audit = w.all('SELECT source,audit FROM lab_history WHERE source IN (?,?) ORDER BY seq',event.seller,event.buyer);
  assert.deepEqual(audit.map(a => [a.source, JSON.parse(a.audit).iid]),[[event.seller,event.iid],[event.buyer,event.iid]]);
});

test('無 AI 時規則作息生效，選配導演僅能變更合法目標與活動', t => {
  const w = world(t);
  const survey = w.register('survey'), visit = w.register('visit');
  w.wake(start,{need:'coins',event:'steal',actor,wood:999});
  w.wake(start+shift,{need:'visit',event:'market'});
  w.wake(start+2*shift,{need:'survey',event:'trail'});
  assert.deepEqual(w.events().map(e=>[e.id,e.event]),[[survey.id,'market'],[visit.id,'market'],[survey.id,'trail']]);
  assert.equal(w.materials(),84);
  assert.equal(w.one('SELECT coins FROM players').coins,22);
});

test('離線重啟只補四班，沒收成就等待，無法重放或反覆領取材料', t => {
  const w = world(t);
  w.register('timber');
  w.wake(start);
  w.restart();
  const later = start+1000*shift;
  assert.deepEqual(w.wake(later),{steps:4,trades:4,nextAt:later+shift});
  assert.deepEqual(w.events().map(e=>e.at),[start,later-3*shift,later-2*shift,later-shift,later]);
  assert.equal(w.wake(later).steps,0);
  assert.equal(w.wake(start).steps,0);
  for (let i=1;i<=40;i++) w.wake(later+i*shift);
  const before = w.materials(), n = w.events().length;
  assert.equal(before,96-4*n);
  assert.ok(before>=0 && before<=4);
  w.restart();
  assert.equal(w.wake(later+50*shift).trades,0);
  assert.equal(w.materials(),before);
  assert.equal(w.events().length,n);
});

test('停用及過晚登錄的配方不能回溯製作，離線期間跨過登錄時間才可用', t => {
  const w = world(t);
  const old = w.register('survey');
  w.wake(start);
  w.lab.setEnabled(old.id,false,start+1);
  const fresh = w.register('timber',start+3*shift+1);
  assert.equal(w.wake(start+4*shift).trades,1);
  assert.equal(w.lab.definition(fresh.id).firstAt,start+4*shift);
  w.lab.setEnabled(fresh.id,false,start+4*shift+1);
  assert.equal(w.wake(start+5*shift).trades,0);
});

test('使用失敗回滾整批，重試不多扣，缺少居民帳本不補發', t => {
  const w = world(t);
  const d = w.register('both');
  w.db.exec("CREATE TRIGGER no_use BEFORE INSERT ON lab_effects BEGIN SELECT RAISE(ABORT,'blocked'); END");
  assert.throws(()=>w.wake(start),/blocked/);
  assert.equal(w.materials(),null);
  assert.equal(w.events().length,0);
  assert.equal(w.lab.definition(d.id).firstAt,null);
  w.db.exec('DROP TRIGGER no_use');
  w.wake(start);
  assert.equal(w.materials(),92);
  w.db.exec("DELETE FROM lab_resident WHERE id='npc:lin'");
  assert.throws(()=>w.wake(start+shift),/incomplete/);
  assert.equal(w.one('SELECT COUNT(*) AS n FROM lab_resident').n,1);
  assert.throws(()=>w.wake(NaN),RangeError);
});
