// Test du parseur d'apply-seed.js (sans réseau)
const fs = require('fs');
const path = require('path');
const sql = fs.readFileSync(path.join(__dirname, 'seed-complete.sql'), 'utf8');

function parseInsert(table, cols) {
  const re = new RegExp(`insert into ${table}\\s*\\([^)]*\\)\\s*values\\s*([\\s\\S]*?)\\n\\s*on conflict`, 'i');
  const m = sql.match(re);
  if (!m) throw new Error(`bloc introuvable : ${table}`);
  const rows = [];
  const tupleRe = /\(((?:[^']|'(?:[^']|'')*')*?)\)(?:,|$)/g;
  let t;
  while ((t = tupleRe.exec(m[1]))) {
    const fields = [];
    const fieldRe = /(?:'(?:[^']|'')*'(?:::jsonb)?|[^,]+)/g;
    let f;
    while ((f = fieldRe.exec(t[1]))) fields.push(f[0]);
    const obj = {};
    cols.forEach((c, i) => {
      let v = (fields[i] || 'null').trim();
      if (v === 'null' || v === 'true' || v === 'false' || /^-?\d+$/.test(v)) {
        obj[c] = v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : parseInt(v, 10);
      } else if (v.endsWith('::jsonb')) {
        obj[c] = JSON.parse(v.slice(1, v.indexOf("'::jsonb")));
      } else if (v.startsWith("'")) {
        obj[c] = v.slice(1, -1).replace(/''/g, "'");
      } else {
        obj[c] = v;
      }
    });
    rows.push(obj);
  }
  return rows;
}

const seasons = parseInsert('seasons', ['id', 'club_id', 'label', 'year_start', 'year_end', 'achievements']);
const players = parseInsert('players', ['id', 'season_id', 'name', 'position', 'overall_rating', 'notes']);
const wheels  = parseInsert('wheel_entries', ['id', 'season_id', 'pool_weight', 'is_active']);
console.log('saisons:', seasons.length, '| joueurs:', players.length, '| roue:', wheels.length);
console.log(JSON.stringify(seasons[0]));
console.log(JSON.stringify(players.find(p => p.name === 'Badou Ezzaki')));
console.log(JSON.stringify(players.find(p => p.name === 'Mohamed Timoumi')));
console.log(JSON.stringify(wheels[0]));
const uuidOk = rows => rows.every(r => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r.id));
console.log('UUIDs valides :', uuidOk(seasons) && uuidOk(players) && uuidOk(wheels));
console.log(JSON.stringify(players.find(p => p.name === 'Mourad Amaddah')));
// totaux attendus
if (seasons.length === 13 && players.length === 271 && wheels.length === 13) {
  console.log('✓ Parseur OK — apply-seed.js appliquera exactement ces lignes');
} else {
  console.log('✗ COMPTES INATTENDUS');
  process.exit(1);
}
