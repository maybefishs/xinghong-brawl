const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { registerHooks } = require('node:module');
let Players, WorldAI;
const A = 'ABCDEFGH', B = 'JKLMNPQR';
before(async () => {
  const hooks = registerHooks({ resolve(spec, ctx, next) {
    const r = next(spec, ctx);
    return spec.endsWith('/assets.json') ? { ...r, importAttributes:{type:'json'} } : r;
  }});
  try {
    ({Players} = await import('../relay-worker/worker.js'));
    ({WorldAI} = await import('../relay-worker/world-ai.js'));
  } finally { hooks.deregister(); }
});
function setup(t, env = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const storage = {
    sql: { exec(sql,...args) {
      if (!args.length && sql.includes(';')) return db.exec(sql);
      const rows = db.prepare(sql).all(...args);
      return { toArray: () => rows.map(r=>({...r})) };
    }},
    transactionSync(f) {
      db.exec('BEGIN');
      try { const value=f(); db.exec('COMMIT'); return value; }
      catch(e) { db.exec('ROLLBACK'); throw e; }
    }
  };
  const p = new Players({storage},env);
  for (const id of [A,B]) p.sql.exec('INSERT INTO players(id,nick,key_hash,created,wood,stone) VALUES(?,?,?,0,50,50)', id,'測試姓名',id);
  async function op(request, actor=A, status=200) {
    const response=await p.fetch(new Request('https://players/internal/research',{
      method:'POST', body:JSON.stringify({actor,request}) }));
    const value=await response.json();
    assert.equal(response.status,status,JSON.stringify(value.error));
    return value;
  }
  return {p,db,op};
}
const good = '{"wood":3,"need":"visit","event":"market"}';
const design = {action:'design',name:'未公開人名',intent:'visit',budget:6};
const act = (action, id) => ({action,id,rid:crypto.randomUUID()});
const local = fn => ({WORLD_PROVIDER:'local',localInference:fn});

test('unverified billing, disabled, expired, invalid output, missing actor and outage fail closed',async t=>{
  let calls=0;
  const binding = {run(){calls++;throw Error('offline')}};
  for (const env of [{}, {WORLD_PROVIDER:'cloudflare', AI:binding},
    {WORLD_PROVIDER:'cloudflare',AI:binding,WORLD_FREE_ONLY:'@cf/meta/llama-3.3-70b-instruct-fp8-fast',WORLD_BILLING:'disabled',WORLD_FREE_UNTIL:1},
    {WORLD_PROVIDER:'gemini',GEMINI_API_KEY:'unused'}, {...local(()=>calls++),WORLD_DAILY_LIMIT:0}]) {
    const {op,p}=setup(t,env);
    assert.equal((await op(design)).draft.cost.wood,1);
    assert.equal(p.worldAI.usage().attempts,0);
  }
  assert.equal(calls,0);
  for (const invalid of ['{"wood":99}',good.replace('3','0'),good.replace('visit','unknown'),
    good.replace('}',',"code":"x"}'), 'not-json', null]) {
    const {op,p}=setup(t,local(()=>{if(!invalid)throw Error('offline');return invalid}));
    await op(design,'NOACTORX',404);
    assert.equal(p.worldAI.usage().attempts,0);
    const {draft}=await op(design);
    assert.equal(draft.cost.wood,1);
    assert.deepEqual(p.worldAI.usage(),{attempts:1,accepted:0});
    await op({...design,action:'register',wood:draft.cost.wood,rid:crypto.randomUUID()});
    assert.ok((await op({action:'sync'})).state.catalog.some(d=>d.name===design.name));
  }
});

test('one persistent UTC limit for all actors including failures, per-player and cooldown', async t=>{
  const {p}=setup(t);
  let now=Date.UTC(2026,11,15), calls=0;
  const scheduler=()=>new WorldAI(p,local(()=>{calls++; throw Error('429')}),()=>now);
  const ai=scheduler();
  await ai.design(A,design);
  await ai.design(A,{...design,intent:'both'});
  assert.equal(calls,1);
  for(let i=0;i<4;i++) { now+=61000; await ai.design(A,design); }
  assert.equal(calls,4);
  for(let i=0;i<52;i++) { now+=61000; await ai.design('p'+i,design); }
  assert.equal(calls,50);
  assert.equal(scheduler().usage().attempts,50);
  now+=86400000;
  await scheduler().design(A,design);
  assert.equal(calls,51);
});

test('coalesced previews, prioritized queue, finite inputs and no personal data',async t=>{
  const sent=[];
  let finish;
  const {op,p}=setup(t,local(content=>{
    sent.push(content);
    assert.doesNotMatch(content,/未公開人名|測試姓名|ABCDEFGH/);
    if(sent.length===1) return new Promise(resolve=>{finish=resolve});
    return good;
  }));
  const ai=p.worldAI;
  const pending=[ai.design(A,design),ai.design(B,design),
    ai.design(B,{...design,intent:'survey'}),ai.design('p3',{...design,intent:'both'})];
  assert.deepEqual(await ai.design(B,{...design,intent:'timber'}),{});
  assert.equal(ai.jobs.size,3);
  finish(good);
  assert.ok((await Promise.all(pending)).every(r=>r.wood===3));
  assert.match(sent[1],/兼顧/);
  assert.equal((await op(design)).draft.cost.wood,3);
  assert.equal(sent.length,3);
  assert.deepEqual(ai.policy(),JSON.parse(good));
});

test('timeout returns rules and consumes one reservation',async t=>{
  const {op,p}=setup(t,local(()=>new Promise(()=>{})));
  assert.equal((await op(design)).draft.cost.wood,1);
  assert.deepEqual(p.worldAI.usage(),{attempts:1,accepted:0});
});

async function cycle(t,provider, budget=design.budget) {
  const {p,op,db}=setup(t,provider);
  // Enter town, trade the opening stock and advance the resident's market cooldown.
  const opening=await op({action:'sync'},B);
  await op(act('barter',opening.state.offer.iid),B);
  await op(act('use',opening.state.offer.iid),B);
  p.sql.exec("UPDATE lab_resident SET nextAt=nextAt-60001 WHERE id='npc:mi'");
  const input={...design,budget,name:'鹿港潮汐鏡'};
  const {draft}=await op(input);
  t.diagnostic(JSON.stringify(p.worldAI.usage()));
  assert.equal(p.worldAI.usage().accepted,1);
  const wood=draft.cost.wood;
  assert.equal(wood,p.worldAI.policy().wood);
  const created=await op({...input,action:'register',rid:crypto.randomUUID(),wood});
  const id=created.state.catalog.find(d=>d.name===input.name).id;
  const own=await op(act('craft',id));
  assert.equal(own.wallet.mats.wood,50-wood);
  const other=await op({action:'sync'},B);
  assert.ok(other.state.catalog.some(d=>d.id===id));
  assert.deepEqual(other.state.instances,[]);
  const used=await op(act('use',own.state.instances[0].iid));
  assert.ok(used.state.active.visit>used.state.now);
  assert.equal(other.state.offer.defId,id);
  const trade=await op(act('barter',other.state.offer.iid));
  assert.equal(trade.state.instances.length,1);
  assert.equal(trade.state.instances[0].defId,id);
  assert.equal(trade.wallet.mats.wood,50-2*wood);
  await op(act('barter',other.state.offer.iid),B,409);
  const {advance}=await import('../relay-worker/society.js');
  const offline=p.ctx.storage.transactionSync(()=>advance(p.lab,Date.now()+7200000,p.worldAI.policy()));
  assert.ok(offline.steps>0 && offline.steps<=4 && offline.trades>0);
  assert.ok(p.one("SELECT 1 FROM lab_history WHERE source='director' AND impact LIKE ?",'%'+input.name+'%'));
  const report={draft,offline,usage:p.worldAI.usage(),dbBytes:db.prepare('PRAGMA page_count').get().page_count*db.prepare('PRAGMA page_size').get().page_size};
  t.diagnostic(JSON.stringify(report));
}
test('an expensive but legal design never gives the merchant extra stock',async t=>{
  const {p,op}=setup(t,local(()=>good.replace('3','5')));
  const start=await op({action:'sync'},B);
  await op(act('barter',start.state.offer.iid),B);
  p.sql.exec("UPDATE lab_resident SET nextAt=nextAt-60001 WHERE id='npc:mi'");
  const {draft}=await op(design);
  assert.equal(draft.cost.wood,5);
  const added=await op({...design,wood:draft.cost.wood,action:'register',rid:crypto.randomUUID()});
  const def=added.state.catalog.find(d=>d.name===design.name);
  await op(act('craft',def.id));
  const state=(await op({action:'sync'})).state;
  assert.notEqual(state.offer?.defId,def.id);
  assert.equal(p.one("SELECT COUNT(*) n FROM lab_units WHERE owner='npc:mi' AND defId=?",def.id).n,0);
  assert.ok(p.one("SELECT wood FROM lab_resident WHERE id='npc:mi'").wood>=0);
});

test('Players design → craft → use → sync → resident trade → offline settlement',t=>cycle(t,local(()=>good)));

test('free binding response format and disabled account expiry are enforced at boundary',async t=>{
  const env = { WORLD_PROVIDER:'cloudflare', WORLD_FREE_ONLY:'@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    WORLD_BILLING:'disabled', WORLD_FREE_UNTIL:Date.now()+60000,
    AI:{ async run(model, data) {
      assert.equal(model,env.WORLD_FREE_ONLY);
      assert.equal(data.max_tokens,80);
      assert.equal(data.messages.length,1);
      assert.doesNotMatch(data.messages[0].content,/鹿港潮汐鏡/);
      return {choices:[{message:{content:'```json\n{"wood":3,"need":"visit","event":"trail"}\n```'}}]};
    }} };
  await cycle(t,env);
});

if (process.env.BRAWL_LOCAL_MODEL) test('offline model via real Players entry',async t=>{
  const child=require('node:child_process').spawn('python',['-X','utf8','dev/team/local-model.py',process.env.BRAWL_LOCAL_MODEL],{stdio:['pipe','pipe','inherit'],windowsHide:true});
  t.after(()=>child.stdin.end());
  const lines=require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const read=async()=>JSON.parse((await lines.next()).value);
  t.diagnostic(JSON.stringify(await read()));
  // The market owns three of each material. A total of four lets it
  // fulfill every legal choice without minting stock or assuming a model answer.
  const budget=4;
  await cycle(t,local(async prompt=>{
    child.stdin.write(JSON.stringify({prompt,budget})+'\n');
    const generated=await read();
    t.diagnostic(JSON.stringify(generated));
    return generated.text;
  }),budget);
});
