const test = require('node:test');
const assert = require('node:assert/strict');
require('../../js/world/contract.js');
require('../../js/world/life/schedule.js');
const { LIFE, WORLD_V1 } = globalThis.Q;

test('小米按伺服器時鐘切換台灣時段與需求，重進不改變結果', () => {
  const dialogues = new Set();
  for (const [clock, period, need] of [
    ['05:59', 'evening', 'both'], ['06:00', 'morning', 'survey'],
    ['11:59', 'morning', 'survey'], ['12:00', 'afternoon', 'visit'],
    ['17:59', 'afternoon', 'visit'], ['18:00', 'evening', 'both'],
    ['23:59', 'evening', 'both'], ['00:00', 'evening', 'both']
  ]) {
    const ms = Date.parse('2026-12-14T' + clock + ':00+08:00');
    const s = LIFE.schedule(ms);
    assert.equal(s.period, period);
    assert.equal(s.need, need);
    assert.ok(WORLD_V1.intents.includes(s.need));
    assert.ok(s.dialogue.length > 0);
    dialogues.add(s.dialogue);
    assert.deepEqual(LIFE.schedule(ms), s);
    s.need = 'invalid';
    assert.equal(LIFE.schedule(ms).need, need);
  }
  assert.equal(dialogues.size, 3);
});
test('無有效時間不產生需求', () => {
  for (const bad of [null, undefined, '0', NaN, Date, Number.MAX_SAFE_INTEGER]) assert.throws(() => LIFE.schedule(bad));
  assert.equal(LIFE.schedule(0).period, 'morning');
});
