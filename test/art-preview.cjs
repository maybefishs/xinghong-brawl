// Offline Chrome visual check. Writes only QA screenshots outside the working tree.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const qa = execFileSync('git', ['config', '--local', 'brawl.testRoot'], { encoding: 'utf8' }).trim();
const { chromium } = require(require.resolve('playwright', { paths: [qa, __dirname] }));
const out056 = path.join(qa, 'team', 'art', '056-preview.png');
const out059 = path.join(qa, 'team', 'art', '059-preview.png');
const out061 = path.join(qa, 'team', 'art', '061-preview.png');
async function preview() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 768, height: 576 }, offline: true, serviceWorkers: 'block' });
    const issues = [];
    page.on('request', req => issues.push(req.url()));
    page.on('pageerror', err => issues.push(err.message));
    await page.setContent(`<style>
      body{margin:0;display:grid;grid-template-columns:repeat(12,1fr);background:#202537;}
      canvas{grid-column:span 2;width:112px;height:112px;margin:16px 8px;image-rendering:pixelated}
    </style>`);
    for (const file of ['contract', 'art']) await page.addScriptTag({ path: path.join(__dirname, '../js/world/' + file + '.js') });
    const result = await page.evaluate(() => {
      const art = Q.WorldArt, variants = new Map();
      for (const category of art.categories)
        for (const intent of Q.WORLD_V1.intents)
          for (let n = 0; n < 6; n++) {
            const p = art.plan({ name: '巡遊' + n, intent, budget: 5, cost: n % 2 ? { wood: 3, stone: 2 } : { wood: 1, stone: 4 } }, category);
            variants.set(p.base + '/' + p.part, p);
          }
      const plans = [...variants.values()];
      const t0 = performance.now();
      for (let i = 0; i < 24; i++) {
        const c = document.createElement('canvas'), p = plans[i % plans.length];
        document.body.append(c);
        if (!art.draw(c, p) || c.width !== 32 || c.height !== 32) throw Error('invalid canvas');
        const original = c.toDataURL();
        art.draw(c, p, 1);
        art.draw(c, JSON.parse(JSON.stringify(p)));
        if (c.toDataURL() !== original) throw Error('inconsistent ' + p.base);
      }
      return { variants: variants.size, draws: 72, msIncludingReadback: performance.now() - t0 };
    });
    assert.equal(result.variants, 17);
    assert.deepEqual(issues, []);
    fs.mkdirSync(path.dirname(out056), { recursive: true });
    await page.screenshot({ path: out056 });

    // Extended 059 modular showcase: all 7 categories, 20 bases, 37 variants with labels and automated validation.
    await page.setViewportSize({ width: 1024, height: 820 });
    const ext = await page.evaluate(() => {
      document.body.innerHTML = '';
      document.head.querySelector('style').textContent = `
        body{margin:0;padding:12px;display:grid;grid-template-columns:repeat(8,1fr);gap:8px;background:#1b2030;color:#e7eefc;font:11px/1.25 monospace;}
        .card{display:flex;flex-direction:column;align-items:center;padding:6px 4px;border-radius:6px;background:#262d42;border:1px solid #394362;}
        .card canvas{width:64px;height:64px;image-rendering:pixelated;background:repeating-conic-gradient(#2d354e 0% 25%,#23293d 0% 50%) 50%/16px 16px;border-radius:4px;}
        .tag{margin-top:4px;text-align:center;color:#cfe2ff;word-break:break-all;}
      `;
      const art = Q.WorldArt;
      art.clearCache();
      const cat = art.catalog();
      let count = 0, invalid = 0;
      const t0 = performance.now();
      for (const category of art.categories) {
        for (const entry of cat[category]) {
          const intent = category === 'tool' ? entry.base : 'survey';
          for (const part of entry.parts) {
            const cost = (count % 2 === 0) ? { wood: 3, stone: 2 } : { wood: 1, stone: 4 };
            const p = art.plan({ name: '彰化' + entry.base + part, intent, budget: 5, cost }, category, { base: entry.base, part });
            const check = art.validateAll(p);
            if (!check.ok) invalid++;
            const card = document.createElement('div');
            card.className = 'card';
            const c = document.createElement('canvas');
            art.draw(c, p, 0);
            art.draw(c, p, 0); // verify cache hit
            const tag = document.createElement('div');
            tag.className = 'tag';
            tag.textContent = `${entry.base}/${part}`;
            card.append(c, tag);
            document.body.append(card);
            count++;
          }
        }
      }
      const stats = art.cacheStats();
      return { count, invalid, cacheHits: stats.hits, cacheSize: stats.size, ms: performance.now() - t0 };
    });
    assert.equal(ext.count, 37);
    assert.equal(ext.invalid, 0);
    assert.ok(ext.cacheHits >= 37);
    assert.deepEqual(issues, []);
    await page.screenshot({ path: out059, fullPage: true });

    // 061 Showcase: 4 animated event emblems + live 256x256 runtime sprite atlas packing 41 sprites.
    await page.setViewportSize({ width: 920, height: 640 });
    const atlasRes = await page.evaluate(() => {
      document.body.innerHTML = '';
      document.head.querySelector('style').textContent = `
        body{margin:0;padding:18px;background:#161b29;color:#e7eefc;font:13px/1.4 system-ui,monospace;display:flex;gap:24px;align-items:flex-start;}
        .panel{background:#21283c;border:1px solid #394466;border-radius:10px;padding:14px;}
        h3{margin:0 0 10px;font-size:14px;color:#ffd989;}
        .emblems{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;}
        .ecard{display:flex;flex-direction:column;align-items:center;padding:8px;background:#2a334c;border-radius:6px;}
        .ecard canvas{width:96px;height:96px;image-rendering:pixelated;background:repeating-conic-gradient(#313b56 0% 25%,#242c42 0% 50%) 50%/16px 16px;border-radius:6px;}
        .atlasCanvas{width:512px;height:512px;image-rendering:pixelated;background:repeating-conic-gradient(#2d354e 0% 25%,#22283c 0% 50%) 50%/32px 32px;border:1px solid #4d5c86;border-radius:6px;}
        .meta{margin-top:8px;color:#9fc5ff;font-size:12px;}
      `;
      const art = Q.WorldArt;
      const left = document.createElement('div');
      left.className = 'panel';
      left.innerHTML = '<h3>世界事件動態徽章（4 類）</h3><div class="emblems"></div>';
      const grid = left.querySelector('.emblems');
      const atlas = art.createAtlas({ cols: 8, rows: 8 });
      for (const et of art.eventTypes) {
        const vis = art.resolveVisual({ kind: 'event', eventType: et, name: '彰化' + et });
        const card = document.createElement('div');
        card.className = 'ecard';
        const c = document.createElement('canvas');
        art.drawVisual(c, vis, 0);
        const lbl = document.createElement('div');
        lbl.textContent = et + ' #' + vis.hash;
        card.append(c, lbl);
        grid.append(card);
        atlas.acquire(vis, 0);
        atlas.acquire(vis, 0); // dedup hit
      }
      const cat = art.catalog();
      let idx = 0;
      for (const category of art.categories) {
        for (const entry of cat[category]) {
          const intent = category === 'tool' ? entry.base : 'survey';
          for (const part of entry.parts) {
            const cost = (idx++ % 2 === 0) ? { wood: 3, stone: 2 } : { wood: 1, stone: 4 };
            const vis = art.resolveVisual({ kind: category, name: '圖集' + entry.base + part, intent, budget: 5, cost, base: entry.base, part });
            atlas.acquire(vis, 0);
          }
        }
      }
      const right = document.createElement('div');
      right.className = 'panel';
      right.innerHTML = '<h3>執行期精靈圖集（256×256＝64 槽位，實裝 41 動態精靈）</h3>';
      atlas.canvas.className = 'atlasCanvas';
      const meta = document.createElement('div');
      const st = atlas.stats();
      meta.className = 'meta';
      meta.textContent = `slots: ${st.used}/${st.capacity} | hits: ${st.hits} | misses: ${st.misses} | evictions: ${st.evictions}`;
      right.append(atlas.canvas, meta);
      document.body.append(left, right);
      return st;
    });
    assert.equal(atlasRes.used, 41);
    assert.ok(atlasRes.hits >= 4);
    assert.equal(atlasRes.evictions, 0);
    assert.deepEqual(issues, []);
    await page.screenshot({ path: out061, fullPage: true });
    console.log({ v1: result, extended: ext, atlas: atlasRes, requests: issues.length, out056, out059, out061 });
  } finally { await browser.close(); }
}
preview().catch(err => { console.error(err); process.exitCode = 1; });
