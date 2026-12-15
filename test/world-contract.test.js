const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = f => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\r\n/g,'\n');

test('憲章變更需經產品核准，同步三方入口', () => {
  const charter = read('docs/WORLD_CHARTER.md');
  assert.equal(require('node:crypto').createHash('sha256').update(charter).digest('hex'),
    '7bc4208bc254d56d519567e644114a430b515dd5a109d4b7de7763fd57acb467');
  for (const key of ['WORLD_CHARTER','WORLD_RULES','CONTENT_SCHEMA','LANDMARK_POLICY','AI_GOVERNANCE','GAMEPLAY_LOOP']) {
    assert.ok(read('docs/'+key+'.md').length);
    for (const entry of ['AGENTS.md','CLAUDE.md','GEMINI.md','dev/team/GUIDE.md']) {
      assert.match(read(entry), /零額外營運支出.+規則/);
      assert.ok(read(entry).includes('docs/'+key+'.md'), entry+' '+key);
    }
  }
});

test('共享契約不污染既有物品或其他遊戲模式', () => {
  require('../js/world/items.js');
  const old = JSON.stringify(Q.ITEMS);
  require('../js/world/contract.js');
  const v = Q.WORLD_V1;
  assert.ok(Object.isFrozen(v) && Object.values(v).every(value => Object.isFrozen(value)));
  assert.equal(JSON.stringify(Q.ITEMS),old);
  for (const k of v.materials) assert.equal(Q.ITEMS.ITEMS[k].cat,'mat');
  assert.doesNotMatch(read('index.html'),/js\/world\/(contract|art|landmarks|life|research)/);
  assert.doesNotMatch(read('sw.js'),/world\/(contract|art|landmarks|life|research)/);
});

test('工作室時間跟隨伺服器，公用訊息不可注入私人物品，逾期與離開都停止標示', () => {
  const vm = require('node:vm');
  let t = 1;
  const labels = [];
  const q = {
    town:{world:{me:{x:0,y:0},W:{node:()=> 'tree'},resetInput:()=>{}}},
    ITEMS:{NODES:{tree:{n:'樹'}}}, WR:{inWorld:()=>true},
    geography:{places:[{id:'closed',x:1,y:1,n:'不可見'},{id:'open',x:3,y:2,n:'目的地'}]},
    LANDMARKS:{discovery:id=>id==='closed'?'closed':'unseen'}
  };
  vm.runInNewContext(read('js/world/research.js'),{window:{Q:q},performance:{now:()=>t}});
  const draw=()=>q.research.draw(text=>labels.push(text),x=>x,y=>y,16,844,390);
  q.research.receive({now:1000,active:{survey:3000,visit:3000}});
  q.research.shared({catalog:[],events:[],offer:null,active:{}});
  draw();
  assert.match(labels.join(),/樹/);
  assert.match(labels.join(),/目的地/);
  assert.doesNotMatch(labels.join(),/不可見/);
  labels.length=0;
  q.research.receive({now:1000,active:{timber:3000}});
  draw();
  assert.match(labels.join(),/樹/);
  const lines=[];
  q.research.receive({now:1000,active:{timber:3000,survey:3000,visit:3000}});
  q.research.draw((text,x,y)=>{if(text.includes('秒')) lines.push(y);},x=>x,y=>y,16,844,390);
  assert.equal(new Set(lines).size,3);
  labels.length=0; t+=2000; draw();
  assert.equal(labels.length,0);
  q.research.reset(); draw();
  assert.equal(labels.length,0);
});

test('分頁與增量合併不重複、保留私人背包，離開世界清除前一位玩家的游標', async () => {
  const vm = require('node:vm');
  const view = {addEventListener(){},remove(){},append(){},style:{}};
  const document = {createElement:()=>view,querySelector:()=>view};
  let ui, sync = {catalog:[{id:'a'}],revision:1,before:2,instances:['mine'],active:{},now:1};
  const calls = [];
  const q = {
    LIFE:{ mount(_,config){ui=config;} },
    town:{world:{online:()=>true,resetInput(){},async op({request}){
      calls.push({...request});
      const research = request.action==='sync' ? sync : request.before
        ? {page:'older',revision:1,before:null,catalog:[{id:'b',enabled:true},{id:'a'}],now:2}
        : {page:'delta',revision:2,before:null,catalog:[{id:'b',enabled:false}],now:3};
      q.research.receive(research);
      return {research};
    }}}
  };
  vm.runInNewContext(read('js/world/research.js'),{document,window:{Q:q},performance:{now:()=>1}});
  await q.research.open();
  assert.ok(await ui.loadMore());
  q.research.shared({catalog:[{id:'c'}],revision:2,before:3,instances:['someone else'],active:{visit:1}});
  await new Promise(setImmediate);
  assert.deepEqual(calls,[{action:'sync'},{action:'page',before:2},{action:'page',since:1}]);
  const current=ui.getState();
  assert.equal(current.before,null);
  assert.equal(current.catalog.length,3);
  assert.equal(current.catalog.find(d=>d.id==='b').enabled,false);
  assert.deepEqual(current.instances,['mine']);
  assert.deepEqual(current.active,{});
  q.research.reset();
  sync={catalog:[],revision:0,before:null,instances:[],active:{},now:4};
  await q.research.open();
  assert.equal(ui.getState().revision,0);
  assert.equal(ui.getState().catalog.length,0);
  q.research.close();
  q.research.shared({catalog:[{id:'z'}],revision:1,before:9});
  assert.equal(ui.getState().before,null);
  assert.equal(calls.length,4);
});
