// Offline Chrome visual check. Writes only QA screenshots outside the working tree.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const qa = execFileSync('git', ['config', '--local', 'brawl.testRoot'], { encoding: 'utf8' }).trim();
const { chromium } = require(require.resolve('playwright', { paths: [qa, __dirname] }));
const out056 = path.join(qa, 'team', 'art', '056-preview.png');
const out059 = path.join(qa, 'team', 'art', '059-preview.png');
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
    console.log({ v1: result, extended: ext, requests: issues.length, out056, out059 });
  } finally { await browser.close(); }
}
preview().catch(err => { console.error(err); process.exitCode = 1; });
