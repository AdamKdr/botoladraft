// ============================================================
// 30-0-0 — Générateur du seed historique (seed/seed-history.sql)
// Transforme la base vérifiée (db.js du dossier botola-draft)
// en SQL pour Supabase, mappé sur le schéma teams/seasons/
// players/wheel_entries. UUIDs déterministes => script idempotent.
// Usage : node generate-seed.js
// ============================================================
const fs = require('fs');
const path = require('path');

// Charger la base vérifiée
const dbSrc = fs.readFileSync('D:/DOWNLOADS/botola-draft/db.js', 'utf8')
  .replace('const DB =', 'globalThis.DB =');
eval(dbSrc);

// UUIDs des teams déjà présents dans Supabase
const TEAM_ID = {
  WAC:  'c2000000-0000-0000-0000-000000000002',
  RCA:  'c3000000-0000-0000-0000-000000000003',
  FAR:  'c4000000-0000-0000-0000-000000000004',
  RSB:  'c1000000-0000-0000-0000-000000000001',
  MAS:  'c5000000-0000-0000-0000-000000000005',
  FUS:  'c8000000-0000-0000-0000-000000000008',
  OCS:  'c7000000-0000-0000-0000-000000000007',
  KACM: 'ca000000-0000-0000-0000-00000000000a',
  HUSA: 'c6000000-0000-0000-0000-000000000006',
};

// Label club utilisé par la convention existante ("WAC Casablanca 2025/26")
const CLUB_LABEL = {
  WAC: 'WAC Casablanca', RCA: 'RCA Raja', FAR: 'AS FAR', RSB: 'RSB Berkane',
  MAS: 'MAS Fès', FUS: 'FUS Rabat', OCS: 'OCS Safi', KACM: 'KACM Marrakech',
  HUSA: 'HUSA Agadir',
};

// Saisons déjà présentes dans Supabase (16 squads 2025/26) → à ignorer
const SKIP = new Set(['WAC|2025-26', 'MAS|2025-26', 'FAR|2025-26', 'KACM|2025-26']);

// Palmarès vérifié par saison
const ACHIEVEMENTS = {
  'WAC|1985-86':  ['Botola Pro'],
  'WAC|1992-93':  ['Botola Pro'],
  'WAC|2021-22':  ['Ligue des Champions CAF'],
  'RCA|1999-00':  ['Ligue des Champions CAF'],
  'RCA|2012-13':  ['Finale du Mondial des Clubs'],
  'FAR|1985-86':  ['Championne d’Afrique 1985', 'Coupe du Trône'],
  'RSB|2024-25':  ['Botola Pro', 'Coupe de la Confédération CAF'],
};

// Poids de roue (visibilité au tirage)
const WHEEL_WEIGHT = {
  'WAC|1985-86': 10, 'WAC|1992-93': 10, 'FAR|1985-86': 10, 'RCA|1999-00': 10,
  'WAC|2021-22': 9, 'RSB|2024-25': 9, 'RCA|2012-13': 8, 'OCS|2012-13': 8,
  'RCA|2019-20': 7, 'HUSA|2018-19': 7, 'FUS|2019-20': 7,
  'WAC|2022-23': 6, 'WAC|2023-24': 6, 'WAC|2024-25': 6, 'RCA|2022-23': 6,
  'RCA|2023-24': 5, 'RSB|2023-24': 5, 'MAS|2023-24': 5, 'MAS|2024-25': 5,
  'OCS|2023-24': 4, 'OCS|2024-25': 4, 'HUSA|2022-23': 4, 'FUS|2022-23': 4,
  'FUS|2023-24': 4, 'KACM|2024-25': 4,
};

// Notes (français) pour les joueurs marquants — apostrophes typographiques
const NOTES = {
  'Badou Zaki': 'Ballon d’Or africain 1986',
  'Mohamed Timoumi': 'Ballon d’Or africain 1985',
  'Noureddine Naybet': 'Le mur — recordman de sélections du Maroc',
  'Mustapha Chadili': 'Héros de la finale CAF 1999',
  'Youssef Safri': 'Passé par Coventry City',
  'Hassan Nader': 'Meilleur buteur Botola 1985/86',
  'Youssef Fertout': 'Meilleur buteur Botola 1992/93',
  'Zouhair El Moutaraji': 'Double buteur de la finale CAF 2022',
  'Ahmed Tagnaouti': '24 clean sheets — CAF CL 2021/22',
  'Guy Mbenza': '20 buts en 2021/22',
  'Hakim Ziyech': 'Le transfert le plus important de l’histoire de la Botola',
  'Soufiane Benjdida': '12 buts en 2024/25 — futur meilleur buteur',
  'Abderrazak Hamdallah': 'Meilleur buteur Botola 2012/13',
  'Mouhssine Iajour': 'But en demi-finale du Mondial des clubs 2013',
  'Mouhssine Moutaouali': 'Buteur décisif du Mondial des clubs 2013',
  'Soufiane Rahimi': 'Formé au Raja, star de la CAN 2025',
  'Azzedine Ounahi': 'Révélé à Agadir avant l’Europe',
  'Nayef Aguerd': 'Formé au FUS Rabat',
  'Issoufou Dayo': 'Capitaine — 8 buts en 2024/25',
  'Oussama Lamlioui': 'Leader offensif du doublé 2024/25',
  'Salaheddine Chihab': 'Gardien du titre 2025/26',
  'Devin Titus': 'International sud-africain',
  'Nordin Amrabat': 'Vétéran de 38 ans — ancien de Premier League',
  'Khalid Askri': 'Gardien du Mondial des clubs 2013',
  'Abdellatif Jrindou': 'Capitaine du Raja champion d’Afrique',
  'Abderrazak Khairi': 'Champion d’Afrique 1985 avec le FAR',
  'Walid El Karti': 'Transféré à Pyramids en cours de saison',
  'Cheick Comara': 'Défenseur ivoirien de la conquête CAF',
  'Anas Zniti': 'Raja puis Wydad — gardien emblématique',
  'Rachid Daoudi': 'Meneur du Wydad champion 1993',
};

// Positions : mapping vers le schéma du jeu
const POS_MAP = { DM: 'CDM', AM: 'CAM' };

// ── Génération ──────────────────────────────────────────────
const uuid = (prefix, n) =>
  `${prefix}${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;

// 1) Grouper les joueurs par club|saison
const squads = {};
for (const p of DB.players) {
  const key = `${p.club}|${p.season}`;
  if (SKIP.has(key)) continue;
  if (!TEAM_ID[p.club]) continue;
  (squads[key] = squads[key] || []).push(p);
}

const seasonRows = [], playerRows = [], wheelRows = [];
let sIdx = 0, pIdx = 0, wIdx = 0;

const q = s => "'" + s.replace(/'/g, "''") + "'";

for (const [key, players] of Object.entries(squads)) {
  const [club, season] = key.split('|');
  sIdx++;
  const sid = uuid('e1', sIdx);
  const label = `${CLUB_LABEL[club]} ${season.replace('-', '/')}`;
  const ys = parseInt(season.split('-')[0], 10);
  const ye = ys + 1; // toutes les saisons Botola chevauchent deux années consécutives
  const ach = ACHIEVEMENTS[key] || [];
  seasonRows.push(
    `  ('${sid}','${TEAM_ID[club]}',${q(label)},${ys},${ye},'${JSON.stringify(ach)}'::jsonb)`
  );
  wheelRows.push(`  ('${uuid('e2', ++wIdx)}','${sid}',${WHEEL_WEIGHT[key] || 4},true)`);
  for (const p of players.sort((a, b) => b.rating - a.rating)) {
    pIdx++;
    const pos = POS_MAP[p.pos] || p.pos;
    const note = NOTES[p.name] ? ',' + q(NOTES[p.name]) : ',null';
    playerRows.push(`  ('${uuid('d1', pIdx)}','${sid}',${q(p.name)},'${pos}',${p.rating}${note})`);
  }
}

const sql = `-- ============================================================
-- 30-0-0 | SEED HISTORIQUE VÉRIFIÉ
-- ${seasonRows.length} saisons · ${playerRows.length} joueurs · ${wheelRows.length} entrées roue
-- Sources : WAC 85/86 & 92/93 (champions), Raja 99/00 (CAF CL),
-- Raja 12/13 (Mondial des clubs), FAR 85/86 (Champion d'Afrique,
-- Timoumi Ballon d'Or), WAC 21/22 (CAF CL), RSB 24/25 (doublé),
-- MAS 23/24-24/25, + passages Botola vérifiés (Ziyech 25/26 déjà
-- en base, Rahimi, Aguerd, Ounahi, Hamdallah, Tagnaouti, Zniti).
-- Idempotent : UUIDs fixes + ON CONFLICT DO NOTHING.
-- À exécuter dans Supabase → SQL Editor → Run.
-- ============================================================

-- 1) SAISONS ─────────────────────────────────────────────────
insert into seasons (id, club_id, label, year_start, year_end, achievements) values
${seasonRows.join(',\n')}
on conflict (id) do nothing;

-- 2) JOUEURS ─────────────────────────────────────────────────
insert into players (id, season_id, name, position, overall_rating, notes) values
${playerRows.join(',\n')}
on conflict (id) do nothing;

-- 3) ENTRÉES ROUE ────────────────────────────────────────────
insert into wheel_entries (id, season_id, pool_weight, is_active) values
${wheelRows.join(',\n')}
on conflict (id) do nothing;

-- ============================================================
-- OPTIONNEL — Corrections des affectations erronées détectées
-- dans les squads 2025/26 existants. Décommentez pour appliquer.
--
-- Anas Zniti n'a jamais joué à Berkane (Raja → Wydad en 2023) :
-- delete from players where name = 'Anas Zniti'
--   and season_id = (select id from seasons where label = 'RSB Berkane 2025/26');
--
-- Badr Benoun a quitté le Raja en 2020 (Qatar) :
-- delete from players where name = 'Badr Benoun'
--   and season_id = (select id from seasons where label = 'RCA Raja 2025/26');
--
-- Khalid Boutaïb, 38 ans, n'évolue pas au KACM :
-- delete from players where name = 'Khalid Boutaïb'
--   and season_id = (select id from seasons where label = 'KACM Marrakech 2025/26');
-- ============================================================
`;

const out = path.join(__dirname, 'seed-history.sql');
fs.writeFileSync(out, sql);
console.log(`✓ ${out}`);
console.log(`  ${seasonRows.length} saisons, ${playerRows.length} joueurs, ${wheelRows.length} entrées roue`);
console.log('  Clubs : ' + [...new Set(Object.keys(squads).map(k => k.split('|')[0]))].join(', '));
