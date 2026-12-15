// Offline Chrome visual check. Writes only a QA screenshot outside the working tree.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const qa = execFileSync('git',['config','--local','brawl.testRoot'],{encoding:'utf8'}).trim();
const {chromium} = require(require.resolve('playwright',{paths:[qa,__dirname]}));
const out = path.join(qa, 'team','art','056-preview.png');
async function preview() {
  const browser = await chromium.launch({ channel:'chrome', headless:true });
  try {
    const page = await browser.newPage({viewport:{width:768,height:576}, offline:true, serviceWorkers:'block'});
    const issues = [];
    page.on('request', req => issues.push(req.url()));
    page.on('pageerror', err => issues.push(err.message));
    await page.setContent(`<style>
      body{margin:0;display:grid;grid-template-columns:repeat(12,1fr);background:#202537;}
      canvas{grid-column:span 2;width:112px;height:112px;margin:16px 8px;image-rendering:pixelated}
    </style>`);
    for (const file of ['contract','art']) await page.addScriptTag({path:path.join(__dirname,'../js/world/'+file+'.js')});
    const result = await page.evaluate(() => {
      const art = Q.WorldArt, variants = new Map();
      for (const category of art.categories)
        for (const intent of Q.WORLD_V1.intents)
          for (let n=0;n<6;n++) {
            const p = art.plan({name:'巡遊'+n,intent,budget:5,cost:n%2?{wood:3,stone:2}:{wood:1,stone:4}},category);
            variants.set(p.base+'/'+p.part,p);
          }
      const plans = [...variants.values()];
      const t0 = performance.now();
      for (let i=0;i<24;i++) {
        const c = document.createElement('canvas'), p=plans[i%plans.length];
        document.body.append(c);
        if(!art.draw(c,p) || c.width!==32 || c.height!==32) throw Error('invalid canvas');
        const original=c.toDataURL();
        art.draw(c,p,1);
        art.draw(c,JSON.parse(JSON.stringify(p)));
        if(c.toDataURL()!==original) throw Error('inconsistent '+p.base);
      }
      return {variants:variants.size,draws:72,msIncludingReadback:performance.now()-t0};
    });
    assert.equal(result.variants,17);
    assert.deepEqual(issues,[]);
    fs.mkdirSync(path.dirname(out),{recursive:true});
    await page.screenshot({path:out});
    console.log({ ...result, requests:issues.length, out });
  } finally { await browser.close(); }
}
preview().catch(err => {console.error(err);process.exitCode=1;});
