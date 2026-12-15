// 與 dev/team/smoke.cjs 共用已安裝的 Chrome、Playwright。只測畫面和互動，交易另跑整合測試。
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const qa = execFileSync('git', ['config', '--local', 'brawl.testRoot'], { encoding: 'utf8' }).trim();
const { chromium } = require(require.resolve('playwright', { paths: [qa, __dirname] }));
const root = path.resolve(__dirname, '../..');

async function run(browser, width, height) {
  const small = width < 1000;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: small });
  page.setDefaultTimeout(4500);
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost:8662') return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="css/town.css">' +
      '<link rel="stylesheet" href="js/world/life/studio.css"><div id="town"><div id="townStudio" style="position:fixed;inset:0;z-index:1000"></div></div>' +
      ['items', 'contract', 'life/schedule', 'life/studio'].map(k => '<script src="js/world/' + k + '.js"></script>').join('')
    });
    const file = path.resolve(root, '.' + url.pathname);
    return file.startsWith(root + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.goto('http://localhost:8662/');
  await page.evaluate(() => {
    const now = Date.parse('2026-12-14T12:30:00+08:00');
    const item = { name: '小米試作', id: 'def-1', version: 1, icons: ['wood', 'pick'], enabled: true,
      cost: { wood: 1, stone: 2 }, components: [{ kind: 'survey', seconds: 36 }, { kind: 'visit', seconds: 24 }] };
    const s = window.fixture = {
      now, revision: 0, before: 42, catalog: [item], active: {}, instances: [],
      events: [{ source: 'director', reason: '鹿港集市開張', impact: '居民交換工具' }],
      offer: { iid: 'trade-1', defId: item.id, cost: item.cost }
    };
    const wallet = { mats: { wood: 4, stone: 4 }, coins: 10, bag: {} };
    window.sent = [];
    Q.WorldArt = { render(canvas, def) {
      if (!def.cost) return false;
      canvas.width = canvas.height = 32;
      canvas.dataset.item = def.name;
      return true;
    } };
    window.load = () => {
      const root = document.querySelector('#townStudio');
      window.update = Q.LIFE.mount(root, { getWallet: () => wallet, getState: () => s,
        loadMore: async () => {
          if (window.failure) return false;
          for (let n = 0; n < Q.WORLD_V1.pageSize; n++) {
            s.catalog.push({ ...item, name: '設計' + n, id: 'older' + n });
          }
          s.before = null;
        },
        close: () => root.replaceChildren(), send: async req => {
          window.sent.push(req);
          if (window.failure) throw new Error(window.failure);
          if (req.action === 'design') return { draft: { ...item, name: req.name } };
          if (req.action === 'register') s.catalog.push({ ...item, id: 'def-2', name: req.name });
          if (req.action === 'craft') {
            await new Promise(resolve => { window.ack = resolve; });
            s.instances.push({ iid: 'it-1', defId: req.id, version: 1 });
            wallet.mats = { wood: 3, stone: 2 };
          }
          if (req.action === 'use') {
            s.instances = s.instances.filter(it => it.iid !== req.id);
            s.active = { survey: now + 36000 };
          }
          if (req.action === 'barter') {
            s.offer = null;
            s.instances.push({ iid: req.id, defId: item.id, version: 1 });
            wallet.mats = { wood: 2, stone: 0 };
          }
          return { t: 'ok', research: s, wal: wallet };
        }
      });
    };
    load();
  });
  const action = key => page.locator('[data-action="' + key + '"]').first();
  const press = locator => small ? locator.tap() : locator.click();
  const tab = key => press(page.locator('[data-tab="' + key + '"]'));
  const content = () => page.locator('.rsBody').innerText();
  const picture = async name => {
    const dims = await page.locator('.rsBody').evaluate(b => [b.clientWidth, b.scrollWidth, b.clientHeight, b.scrollHeight]);
    console.log(width, name, dims);
    if (process.env.STUDIO_QA) await page.screenshot({ path: path.join(process.env.STUDIO_QA, width + '-' + name + '.png') });
    assert.ok(dims[1] <= dims[0] + 1);
    if (name === 'design' || name === 'draft') assert.equal(dims[2], dims[3]);
    const pos = await action('close').boundingBox();
    assert.ok(pos && pos.y >= 0 && pos.x + pos.width <= width && pos.y + pos.height <= height);
  };
  await picture('design');
  const input = page.locator('[name=name]');
  await input.fill('<img>');
  await press(action('design'));
  assert.equal(await page.evaluate(() => sent.length), 0);
  await input.fill('鹿港尋路燈');
  await page.selectOption('[name=intent]', 'both');
  assert.equal(await page.inputValue('[name=budget]'), '3');
  await press(action('design'));
  await action('register').waitFor();
  await page.evaluate(() => update());
  assert.equal(await input.inputValue(), '鹿港尋路燈');
  await picture('draft');
  assert.equal(await page.locator('.rsStamp canvas').getAttribute('data-item'), '鹿港尋路燈');
  await page.selectOption('[name=budget]', '4');
  assert.equal(await action('register').count(), 0);
  await press(action('design'));
  await page.evaluate(() => { window.failure = 'duplicate'; });
  await press(action('register'));
  assert.match(await page.locator('.rsInfo').innerText(), /名稱/);
  await page.evaluate(() => { window.failure = ''; });
  await press(action('register'));
  await picture('catalog');
  assert.equal(await page.evaluate(() => sent.at(-1).wood), 1);
  await page.evaluate(() => { window.failure = 'offline'; });
  await press(action('next'));
  assert.match(await page.locator('.rsInfo').innerText(), /載入配方失敗/);
  await page.evaluate(() => { window.failure = ''; });
  await press(action('next'));
  assert.match(await content(), /設計23/);
  assert.equal(await action('next').count(), 0);
  await press(action('previous'));
  assert.equal(await page.locator('.rsProduct').count(), 24);
  await page.evaluate(() => { window.failure = 'timeout'; });
  await press(action('craft'));
  await page.evaluate(() => { window.failure = ''; });
  await press(action('craft'));
  await page.evaluate(() => {
    document.querySelector('[data-action=craft]').click();
    window.ack();
  });
  await action('use').waitFor();
  const sent = await page.evaluate(() => window.sent);
  const crafts = sent.filter(req => req.action === 'craft');
  assert.equal(crafts.length, 2);
  assert.equal(crafts[0].rid, crafts[1].rid);
  assert.equal(crafts[0].id, 'def-2');
  assert.deepEqual(Object.keys(sent[0]).sort(), ['action', 'budget', 'intent', 'name']);
  assert.match(crafts[0].rid, /^[a-z0-9]{32}$/);
  await press(action('use'));
  assert.match(await content(), /使用中/);
  await tab('barter');
  await picture('barter');
  assert.match(await content(), /鹿港老街/);
  assert.match(await content(), /居民交換工具/);
  await press(action('barter'));
  await action('use').waitFor();
  await press(action('close'));
  await page.evaluate(() => load());
  await tab('instances');
  assert.equal(await action('use').getAttribute('data-id'), 'trade-1');
  await tab('barter');
  assert.equal(await action('barter').count(), 0);
  await tab('catalog');
  assert.ok(await action('craft').isDisabled());
  await page.evaluate(() => {
    Q.WorldArt.render = () => false;
    fixture.catalog[1].name = '<img src=x onerror=alert(1)>';
    update();
  });
  assert.ok(await page.locator('.rsProduct .tIc').count());
  assert.equal(await page.locator('.rsProduct img').count(), 0);
  assert.match(await content(), /<img/);
  assert.deepEqual(errs, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, height] of [[844, 390], [1280, 720], [667, 320], [390, 844]]) await run(browser, width, height);
    console.log('Life studio browser checks passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
