// Read an offline Town snapshot, never the live DO. Only the footprint projection leaves SQLite.
const {DatabaseSync} = require('node:sqlite');
const {createHash} = require('node:crypto');
const {readFileSync,existsSync,statSync} = require('node:fs');
for (const f of ['town-map','world/items','world/rules','world/transit','world/contract','world/landmarks']) {
  require('../../js/' + f + '.js');
}
const {WR,LANDMARKS} = globalThis.Q;
const defs = WR.registry(require('../../art/world/assets.json'));
function verify(db) {
  const rows = query => db.prepare(query).all();
  const objs = rows('SELECT id,d,x,y FROM objs');
  const tiles = rows('SELECT x,y FROM tiles');
  const lots = rows('SELECT lx,ly FROM lots');
  const world = {
    defs, objs: new Map(objs.map(o => [o.id,o])),
    tiles: new Map(tiles.map(o => [[o.x,o.y].join(','),true])),
    lots: new Map(lots.map(o => [[o.lx,o.ly].join(','),true]))
  };
  const rejected = LANDMARKS.conflicts(world);
  if (rejected.length) throw Error('Map conflicts: ' + rejected.length + ' / ' + JSON.stringify(rejected.slice(0,8)));
  return {buildings:objs.length,tiles:tiles.length,lots:lots.length,landmarks:LANDMARKS.list.length};
}
if (require.main === module) {
  const file = process.argv[2];
  if (!file) throw Error('Provide an offline Town SQLite snapshot');
  if (existsSync(file+'-wal') && statSync(file+'-wal').size) throw Error('Unmerged SQLite WAL: export a consistent offline backup first');
  const db = new DatabaseSync(file,{readOnly:true});
  try {
    db.exec('BEGIN');
    const counts = verify(db);
    db.exec('COMMIT');
    console.log(JSON.stringify({...counts,sha256:createHash('sha256').update(readFileSync(file)).digest('hex')}));
  } finally { db.close(); }
}
module.exports = verify;
