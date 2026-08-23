// ============================================================
// 30-0-0 — Applique seed-complete.sql via l'API REST Supabase.
// Nécessite la clé service_role (bypass RLS) dans .env :
//   SUPABASE_URL=https://<projet>.supabase.co
//   SUPABASE_SERVICE_KEY=<clé service_role — jamais dans git>
// Usage : node seed/apply-seed.js
// ============================================================
const fs = require('fs');
const path = require('path');

// ── Chargement .env minimaliste ─────────────────────────────
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)\s*=\s*(.+)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const BASE = (process.env.SUPABASE_URL || '').replace(/\/$/, '') + '/rest/v1/';
const KEY = process.env.SUPABASE_SERVICE_KEY;
if (!BASE.startsWith('https://') || !KEY) {
  console.error('✗ SUPABASE_URL et SUPABASE_SERVICE_KEY requis (fichier .env à la racine du projet).');
  console.error('  Copie .env.example en .env puis remplis la valeur.');
  process.exit(1);
}

// ── Parsing de seed-complete.sql ────────────────────────────
const sql = fs.readFileSync(path.join(__dirname, 'seed-complete.sql'), 'utf8');
function parseInsert(table, cols) {
  const re = new RegExp(`insert into ${table}\\s*\\([^)]*\\)\\s*values\\s+([\\s\\S]*?)\\n\\s*on conflict`, 'i');
  const m = sql.match(re);
  if (!m) throw new Error(`bloc introuvable : ${table}`);
  // Chaque ligne = un tuple ; les valeurs contiennent des apostrophes
  // typographiques (’) donc le simple quote ASCII est un séparateur sûr.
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
console.log(`Parsing OK : ${seasons.length} saisons · ${players.length} joueurs · ${wheels.length} entrées roue`);

// ── Envoi par lots ──────────────────────────────────────────
async function postBatch(table, rows) {
  const BATCH = 100;
  for (let i = 0; i < rows.length; i += BATCH) {
    const res = await fetch(`${BASE}${table}`, {
      method: 'POST',
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates',
      },
      body: JSON.stringify(rows.slice(i, i + BATCH)),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`${table} lot ${i / BATCH + 1} → ${res.status} ${body.slice(0, 200)}`);
    }
  }
  return rows.length;
}

(async () => {
  try {
    const n1 = await postBatch('seasons', seasons);
    const n2 = await postBatch('players', players);
    const n3 = await postBatch('wheel_entries', wheels);
    console.log(`✓ Appliqué : ${n1} saisons · ${n2} joueurs · ${n3} entrées roue (doublons ignorés)`);

    // Vérification
    const check = await fetch(`${BASE}seasons?select=count`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Prefer: 'count=exact' },
    });
    const total = check.headers.get('content-range');
    console.log(`✓ Vérif — saisons en base : ${total}`);
  } catch (e) {
    console.error('✗', e.message);
    process.exit(1);
  }
})();
