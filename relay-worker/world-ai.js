// Only the singleton Players('main') can reserve a generation. No user text in prompts.
import '../js/world/contract.js';
const V = globalThis.Q.WORLD_V1;
export const AI_LIMITS = Object.freeze({ daily: 50, actor: 4, cooldown: 60000, queue: 8, timeout: 3000 });
const DAY = 86400000, HOUR = DAY / 24;
const MODEL = Object.freeze({ cloudflare: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', gemini: 'gemini-3.1-flash-lite' });

// Never infer free eligibility from a binding, a browser session or an API key.
// Operator attestation must match the specific free-only account/model and expire within one day.
function approved(env, now) {
  const key = env.WORLD_PROVIDER;
  if (key === 'local' && typeof env.localInference === 'function') return key; // local harness only
  if (!Object.hasOwn(MODEL, key) || env.WORLD_FREE_ONLY !== MODEL[key] || env.WORLD_BILLING !== 'disabled') return;
  const until = Number(env.WORLD_FREE_UNTIL);
  if (!Number.isSafeInteger(until) || until <= now || until > now + DAY) return;
  if (key === 'cloudflare' && typeof env.AI?.run === 'function') return key;
  if (key === 'gemini' && env.GEMINI_API_KEY) return key;
}

function prompt(intent, budget) {
  const purpose = V.components[intent] ?? '兼顧採集與尋訪';
  return '為台灣探索沙盒設計一件' + purpose + '的工具，材料共' + budget +
    '份。木材越多越適合採集，石材越多越適合尋訪。選擇木材份數 wood (1到' + (budget - 1) +
    '的整數)，其餘用石材。居民目標 need 可選 survey 或 visit。社區活動 event 可選 market 或 trail。只輸出一個 JSON 物件，三個欄位 wood, need, event，不要解釋。';
}

async function invoke(env, provider, content, signal) {
  if (provider === 'local') return env.localInference(content, signal);
  if (provider === 'cloudflare') {
    const out = await env.AI.run(MODEL.cloudflare, { messages: [{ role: 'user', content }],
      temperature: 0, max_tokens: 80 });
    return out.response ?? out.choices?.[0]?.message?.content;
  }
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODEL.gemini + ':generateContent', {
    method: 'POST', redirect: 'error', signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: content }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 80, responseMimeType: 'application/json' } })
  });
  if (!r.ok) throw new Error('unavailable');
  return (await r.json()).candidates[0].content.parts[0].text;
}

function decision(text, budget) {
  if (typeof text !== 'string' || text.length > 512) return;
  const fenced = /^\s*```json\s+(\{[^{}]+\})\s*```\s*$/.exec(text);
  const o = JSON.parse(fenced ? fenced[1] : text);
  if (!o || Object.keys(o).sort().join(',') !== 'event,need,wood' ||
      !Number.isSafeInteger(o.wood) || o.wood < 1 || o.wood >= budget ||
      !['survey','visit'].includes(o.need) || !['market','trail'].includes(o.event)) return;
  return { wood: o.wood, need: o.need, event: o.event };
}

export class WorldAI {
  constructor(db, env = {}, clock = Date.now) {
    this.db = db;
    this.env = env;
    this.clock = clock;
    this.jobs = new Map();
    this.busy = false;
  }
  init() {
    if (this.ready) return;
    this.db.sql.exec(`
      CREATE TABLE IF NOT EXISTS world_ai (
        seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL,
        kind TEXT NOT NULL, result TEXT);
      CREATE INDEX IF NOT EXISTS world_ai_time ON world_ai(at);
    `);
    this.ready = true;
  }
  usage(now = this.clock()) {
    this.init();
    return this.db.one('SELECT COUNT(*) attempts,COUNT(result) accepted FROM world_ai WHERE at>=?', now - now % DAY);
  }
  // Batch NPC + director choices with a player design, never poll a model per NPC or tick.
  policy() {
    try {
      if (!approved(this.env, this.clock())) return {};
      this.init();
      const row = this.db.one('SELECT result FROM world_ai WHERE at>? AND result IS NOT NULL ORDER BY seq DESC LIMIT 1', this.clock() - HOUR);
      return row && decision(row.result, V.maxBudget) || {};
    } catch { return {}; }
  }
  async design(actor, { intent, budget }) {
    try {
      const now = this.clock(), provider = approved(this.env, now);
      if (!provider || !V.intents.includes(intent) || !Number.isInteger(budget) || budget < 2 ||
          budget > V.maxBudget || (intent === 'both' && budget < 3)) return {};
      this.init();
      const key = [provider, intent, budget].join('/');
      if (this.jobs.has(key)) return this.jobs.get(key).promise;
      const last = this.db.one('SELECT at,result FROM world_ai WHERE at>? AND kind=? ORDER BY seq DESC LIMIT 1', now - HOUR, key);
      if (last?.result) return decision(last.result, budget) || {};
      if (last && now - last.at < AI_LIMITS.cooldown) return {};
      if (this.jobs.size >= AI_LIMITS.queue || [...this.jobs.values()].some(job => job.actor === actor)
          || !this.eligible(actor, now)) return {};
      let done;
      const promise = new Promise(resolve => { done = resolve; });
      const priority = (last ? 0 : 4) + (intent === 'both' ? 2 : 0) + (budget > 3 ? 1 : 0);
      this.jobs.set(key, { key, actor, intent, budget, provider, priority, now, promise, done });
      void this.drain();
      return promise;
    } catch { return {}; }
  }
  eligible(actor, now) {
    const row = this.db.one('SELECT COUNT(*) n,MAX(at) last FROM world_ai WHERE at>=? AND actor=?',
      Math.min(now - now % DAY, now - AI_LIMITS.cooldown), actor);
    if (row.last !== null && now - row.last < AI_LIMITS.cooldown) return false;
    return row.n < AI_LIMITS.actor;
  }
  reserve(job, now) {
    const { actor, key } = job;
    return this.db.ctx.storage.transactionSync(() => {
      const start = now - now % DAY;
      const cap = Math.min(AI_LIMITS.daily, Number(this.env.WORLD_DAILY_LIMIT ?? AI_LIMITS.daily));
      if (!Number.isSafeInteger(cap) || this.usage(now).attempts >= cap) return;
      if (!this.eligible(actor, now)) return;
      this.db.sql.exec('DELETE FROM world_ai WHERE at<?', start - DAY);
      return this.db.one('INSERT INTO world_ai(at,actor,kind) VALUES(?,?,?) RETURNING seq', now, actor, key).seq;
    });
  }
  async drain() {
    if (this.busy) return;
    this.busy = true;
    while (this.jobs.size) {
      const job = [...this.jobs.values()].sort((a,b) => b.priority - a.priority)[0];
      let timer, result;
      try {
        const now = this.clock(), remaining = AI_LIMITS.timeout - (now - job.now);
        if (remaining < 100 || approved(this.env, now) !== job.provider) continue;
        const seq = this.reserve(job, now);
        if (!seq) continue;
        const controller = new AbortController();
        const timeout = new Promise(resolve => {
          timer = setTimeout(() => { controller.abort(); resolve(null); }, remaining);
        });
        const text = await Promise.race([invoke(this.env, job.provider, prompt(job.intent,job.budget), controller.signal), timeout]);
        const safe = decision(text, job.budget);
        if (safe) {
          this.db.sql.exec('UPDATE world_ai SET result=? WHERE seq=?', JSON.stringify(safe), seq);
          result = safe;
        }
      } catch { /* Failure consumes the reservation. No retries or paid escalation. */ }
      finally {
        clearTimeout(timer);
        this.jobs.delete(job.key);
        job.done(result || {});
      }
    }
    this.busy = false;
  }
}
