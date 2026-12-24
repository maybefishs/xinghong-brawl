// town-load.js — 星鴻物語的下載清單和載入順序。第一次開物語才載這支（js/meta.js 的 Q.openTown）；版號跟自己的網址一樣，換版就換快取
'use strict';
(function (Q) {
  const VER = (/[?&]v=(\w+)/.exec(document.currentScript?.src || '') || [])[1] || '';
  const ASSET_VER = window.Q_ASSET_V || VER;
  const verFor = (path) => (/^(art|bgm|maps|assets)\//.test(path) ? ASSET_VER : VER);
  // 每個資源只裝入一次。某一支失敗時保留其他已經執行的模組，避免重複綁定 UI。
  const resources = new Map();
  function loadOnce(path, ready) {
    if (resources.has(path)) return resources.get(path);
    const url = path + '?v=' + verFor(path);
    const task = path.endsWith('.json') ? fetch(url).then(r => {
      if (!r.ok) throw new Error(path);
      return r.json();
    }).then(data => { Q.WORLD_ASSETS = data; }) : new Promise((ok, no) => {
      const css = path.endsWith('.css'), el = document.createElement(css ? 'link' : 'script');
      el.crossOrigin = 'anonymous';
      if (css) { el.rel = 'stylesheet'; el.href = url; }
      else { el.async = false; el.src = url; }
      el.onerror = () => { el.remove(); no(new Error(path)); };
      el.onload = () => !ready || Q[ready] ? ok() : el.onerror();
      (css ? document.head : document.body).append(el);
    });
    resources.set(path, task.catch(err => { resources.delete(path); throw err; }));
    return resources.get(path);
  }
  // 進小鎮要下載的檔案：唯一清單（loadTown、test/perf-budget.test.js 的大小預算都讀這裡）。
  // 一層一層載：同一層平行，上一層全部就緒才執行下一層相依程式，斷線不會留下半個 Q.town。
  const TOWN_STAGES = [
    [['css/town.css'], ['art/world/assets.json'], ['js/world/sfx.js', 'townSfx'], ['js/rain.js', 'ambientRain'],
      ['js/town-map.js', 'TOWN_MAP'], ['js/world/items.js', 'ITEMS'],
      ['js/world/regions.js', 'regions'], ['js/world/highways.js', 'highways'],
      ['js/world/transit.js', 'TRANSIT'], ['js/world/contract.js', 'WORLD_V1'],
      ['js/world/life/forage.js', 'FORAGE'], ['js/world/life/field.js', 'FieldTrips'],
      ['js/world/life/schedule.js', 'LIFE'], ['js/world/life/studio.css'],
      // 小鎮居民作息、好感、自願委託、建築玩法（Life 063）
      ['js/world/life/residents.js'], ['js/world/life/town-life.js'],
      ['js/world/life/town-life-view.js', 'TownLifeView'], ['js/world/life/town-life.css']],
    [['js/world/rules.js', 'WR']], [['js/world/landmarks.js', 'LANDMARKS']], [['js/world/geography.js', 'geography']],
    [['js/world/interior.js', 'interior']], [['js/town.js', 'town']], [['js/world/art.js', 'WorldArt']],
    [['js/world/life/studio.js']], [['js/world/research.js', 'research']],
    [['js/world/build.js', 'build'], ['js/world/play.js', 'play'], ['js/world/map.js', 'map']],
  ];
  Q.loadTown = async function loadTown() {
    for (const stage of TOWN_STAGES) await Promise.all(stage.map(([path, ready]) => loadOnce(path, ready)));
  };
})(window.Q);
