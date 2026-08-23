// ============================================================
// 30-0-0 — Générateur du seed complet (curations utilisateur
// + saisons vérifiées complémentaires) → seed-complete.sql
// Usage : node generate-curations.js
// ============================================================
const fs = require('fs');
const path = require('path');

const TEAM_ID = {
  WAC: 'c2000000-0000-0000-0000-000000000002', RCA: 'c3000000-0000-0000-0000-000000000003',
  FAR: 'c4000000-0000-0000-0000-000000000004', RSB: 'c1000000-0000-0000-0000-000000000001',
  MAS: 'c5000000-0000-0000-0000-000000000005', FUS: 'c8000000-0000-0000-0000-000000000008',
  OCS: 'c7000000-0000-0000-0000-000000000007', KACM: 'ca000000-0000-0000-0000-00000000000a',
  HUSA: 'c6000000-0000-0000-0000-000000000006',
};
const CLUB_LABEL = {
  WAC: 'WAC Casablanca', RCA: 'RCA Raja', FAR: 'AS FAR', RSB: 'RSB Berkane',
  MAS: 'MAS Fès', FUS: 'FUS Rabat', OCS: 'OCS Safi', KACM: 'KACM Marrakech',
  HUSA: 'HUSA Agadir',
};

// ── CURATIONS UTILISATEUR (13 effectifs) ────────────────────
// [nom, poste, note, nation?, note-texte?]
const CURATIONS = [
  {
    club: 'WAC', season: '1978/79', ys: 1978, ach: [], weight: 10,
    players: [
      ['Badou Ezzaki', 'GK', 85, '🇲🇦', 'Futur Ballon d’Or africain 1986'],
      ['Mohamed Rabih', 'CB', 76], ['Larbi Aherdane', 'CB', 75], ['Jawad Abbad', 'CB', 74],
      ['Abdelaziz Bouderbala', 'CAM', 87, '🇲🇦', 'Le maestro de la génération dorée'],
      ['Mustapha Choukri', 'CM', 77], ['Said Benzemmouri', 'CM', 76],
      ['Abdelfattah El Alaoui', 'CM', 75], ['Larbi Mouissi', 'CDM', 74],
      ['Abdelmajid Sehaita', 'ST', 79], ['Ahmed Abdouali', 'LW', 75],
      ['Fakhreddine Rajhy', 'ST', 74], ['Abdelkhalek Saber', 'RW', 73],
    ],
  },
  {
    club: 'RCA', season: '1996/97', ys: 1996, ach: ['Botola Pro', 'Ligue des Champions CAF 1997'], weight: 10,
    players: [
      ['Mustapha Chadli', 'GK', 87, '🇲🇦', 'Dernier rempart de la génération dorée'],
      ['Hicham Tajer', 'GK', 72], ['Said Dghay', 'GK', 70],
      ['Abdelilah Fahmi', 'CB', 78], ['Abdellatif Jrindou', 'CB', 83], ['Redouane El Haimeur', 'LB', 78],
      ['Brahim Sabir', 'CM', 74], ['Rimi Zitouni', 'CM', 74], ['Zouhair Jbilou', 'CM', 74],
      ['Jamal Sellami', 'CM', 79], ['Jonas Ogandaga', 'CM', 74, '🇧🇯'],
      ['Omar Nejjary', 'CM', 76], ['Hicham Belmamoune', 'CM', 73],
      ['Mohamed Bekkari', 'CM', 72], ['Reda Ereyahi', 'CM', 72], ['Mustapha Khalif', 'CM', 71],
      ['Mourad Amaddah', 'RW', 77, '🇲🇦', 'Légende des années 90 — l’icône des ultras'],
      ['Mustapha Moustawdae', 'ST', 84], ['Abdelkarim Nazir', 'ST', 74],
    ],
  },
  {
    club: 'RCA', season: '1998/99', ys: 1998, ach: ['Botola Pro'], weight: 9,
    players: [
      ['Mustapha Chadli', 'GK', 88], ['Mohammed Bouabdellaoui', 'GK', 72],
      ['Hicham Misbah', 'CB', 80], ['Talal El Karkouri', 'CB', 83],
      ['Abdelilah Fahmi', 'CB', 79], ['Abdellatif Jrindou', 'CB', 84],
      ['Redouane El Haimeur', 'LB', 79], ['Adil Serraj', 'RB', 73], ['Mohamed Kharbouch', 'CB', 77],
      ['Hafid Abdessadek', 'CAM', 79], ['Zakaria Aboub', 'CM', 78], ['Rimi Zitouni', 'CM', 75],
      ['Zouhair Jbilou', 'CM', 74], ['Hassan Ouchrif', 'CM', 73], ['Omar Nejjary', 'CM', 77],
      ['Youssef Safri', 'CDM', 81, '🇲🇦', 'Passé par Coventry City'],
      ['Adil Miki', 'CM', 72], ['Tarik Rizki', 'CM', 74], ['Reda Ereyahi', 'CM', 73], ['Mustapha Khalif', 'CM', 72],
      ['Dieudonne Londo', 'RW', 76, '🇨🇲'], ['Bouchaib El Moubarki', 'LW', 82],
      ['Mourad Amaddah', 'RW', 78], ['Jalal Zekmous', 'ST', 74], ['Mohamed Armoumen', 'ST', 75],
      ['Mustapha Moustawdae', 'ST', 85], ['Mohamed Khoubbache', 'ST', 76],
    ],
  },
  {
    club: 'RCA', season: '1999/00', ys: 1999, ach: ['Ligue des Champions CAF', 'Mondial des clubs 2000'], weight: 10,
    players: [
      ['Mustapha Chadli', 'GK', 88, '🇲🇦', 'Héros de la finale CAF 1999'],
      ['Mohammed Bouabdellaoui', 'GK', 72],
      ['Hicham Misbah', 'CB', 80], ['Talal El Karkouri', 'CB', 83],
      ['Abdellatif Jrindou', 'CB', 84, '🇲🇦', 'Capitaine du Raja champion d’Afrique'],
      ['Elamine Erbate', 'CB', 78], ['Redouane El Haimeur', 'LB', 79], ['Mohamed Kharbouch', 'CB', 77],
      ['Hafid Abdessadek', 'CAM', 80], ['Zakaria Aboub', 'CM', 78], ['Tarik Rizki', 'CM', 74],
      ['Said Kherrazi', 'CM', 73], ['Youssef Safri', 'CDM', 81], ['Omar Nejjary', 'CM', 77],
      ['Hamid Nater', 'CM', 72], ['Reda Ereyahi', 'CM', 73],
      ['Bouchaib El Moubarki', 'LW', 82], ['Mohamed Armoumen', 'ST', 75],
      ['Mustapha Moustawdae', 'ST', 85], ['Youssef Achami', 'ST', 73], ['Mohamed Khoubbache', 'ST', 76],
    ],
  },
  {
    club: 'WAC', season: '1991/92', ys: 1991, ach: [], weight: 8,
    players: [
      ['Khalid Fouhami', 'GK', 80], ['Khalil Azmi', 'GK', 77], ['Mustapha Achab', 'GK', 74],
      ['Mustapha Mestouri', 'CB', 79], ['Noureddine Naybet', 'CB', 89, '🇲🇦', 'Le mur — futur Deportivo'],
      ['Fadel Jilal', 'CB', 77], ['M’jid Bouyboud', 'RB', 76],
      ['Hassan Benabicha', 'CM', 79], ['Ali El-Hassouni', 'CM', 77],
      ['Rachid Daoudi', 'CAM', 82], ['Lahcen Abrami', 'CM', 80],
      ['Youssef Fertout', 'ST', 83], ['Driss Loumari', 'ST', 76],
      ['Moussa N’Daw', 'ST', 75, '🇸🇳'], ['Fakhreddine Rajhy', 'ST', 79],
    ],
  },
  {
    club: 'WAC', season: '1992/93', ys: 1992, ach: ['Botola Pro', 'Coupe d’Afrique des Champions 1992'], weight: 10,
    players: [
      ['Khalid Fouhami', 'GK', 80], ['Mustapha Achab', 'GK', 74],
      ['Mustapha Mestouri', 'CB', 79], ['Fawzi Kadmiri', 'CB', 76],
      ['Noureddine Naybet', 'CB', 89], ['Fadel Jilal', 'CB', 77], ['M’jid Bouyboud', 'RB', 76],
      ['Vasiliy Postnov', 'CM', 75, '🇺🇦', 'Le milieu ukrainien'],
      ['Mohamed Souhai', 'CM', 74], ['Hassan Benabicha', 'CM', 79], ['Youssef Essadri', 'CM', 74],
      ['Ali El-Hassouni', 'CM', 77], ['Rachid Daoudi', 'CAM', 83], ['Lahcen Abrami', 'CM', 80],
      ['Boujemaa Kassab', 'ST', 80, '🇲🇦', 'Buteur emblématique des années 90'],
      ['Youssef Fertout', 'ST', 83, '🇲🇦', 'Meilleur buteur Botola 1992/93'],
      ['Fakhreddine Rajhy', 'ST', 78], ['Abduljalil Chafik', 'LW', 73], ['Rachid Toufah', 'RW', 72],
    ],
  },
  {
    club: 'WAC', season: '2016/17', ys: 2016, ach: ['Botola Pro'], weight: 8,
    players: [
      ['Zouheir Laaroubi', 'GK', 76], ['Yassine El Kharroubi', 'GK', 72], ['Ahmed Tagnaouti', 'GK', 74],
      ['Mourtada Fall', 'CB', 79, '🇸🇳', 'La tour de contrôle sénégalaise'],
      ['Youssef Rabeh', 'CB', 75], ['Amine Atouchi', 'CB', 77], ['Yassine El Kordy', 'LB', 73],
      ['Badr Gaddarine', 'RB', 73], ['Abdellatif Noussir', 'RB', 76], ['Zakaria El Hachimi', 'LB', 74],
      ['Salaheddine Saidi', 'CDM', 77], ['Anas Al-Asbahi', 'CM', 75], ['Brahim Nakach', 'CM', 73],
      ['Walid El Karti', 'CM', 78], ['Ayman El Hassouni', 'CAM', 75], ['Mehdi Karnass', 'CM', 71],
      ['Ismail El Haddad', 'LW', 76], ['Zouhair El Moutaraji', 'RW', 77],
      ['Achraf Bencharki', 'LW', 82, '🇲🇦', 'Le magicien — parti vers l’Arabie'],
      ['Réda Hajhouj', 'RW', 74], ['Mohamed Ounajem', 'LW', 78],
      ['Fabrice Ondama', 'ST', 75, '🇨🇩'], ['William Jebor', 'ST', 76, '🇱🇷'],
    ],
  },
  {
    club: 'WAC', season: '2021/22', ys: 2021, ach: ['Ligue des Champions CAF'], weight: 9,
    players: [
      ['Ahmed Tagnaouti', 'GK', 84, '🇲🇦', '24 clean sheets — CAF CL 2021/22'],
      ['Aissa Sioudi', 'GK', 72], ['Yanis Henin', 'GK', 71],
      ['Achraf Dari', 'CB', 82], ['Amine Farhane', 'CB', 73], ['Amine Aboulfath', 'CB', 74],
      ['Yahia Attiyat Allah', 'LB', 80], ['Badr Gaddarine', 'RB', 72],
      ['Ayoub El Amloud', 'RB', 77], ['Hamza Ait Allal', 'CB', 72],
      ['Cheick Comara', 'CB', 80, '🇨🇮', 'Défenseur ivoirien de la conquête CAF'],
      ['Yahya Jabrane', 'CDM', 82], ['Jalal Daoudi', 'CM', 76], ['Anas Serrhat', 'CM', 74],
      ['Reda Jaadi', 'CM', 73], ['Abdellah Haimoud', 'CDM', 72], ['Ayman El Hassouni', 'CAM', 77],
      ['Muaid Ellafi', 'RW', 74, '🇱🇾'],
      ['Zouhair El Moutaraji', 'RW', 83, '🇲🇦', 'Double buteur de la finale CAF 2022'],
      ['Badie Aouk', 'LW', 78], ['Guy Mbenza', 'ST', 82, '🇨🇩', '20 buts en 2021/22'],
      ['Juvhel Tsoumou', 'ST', 71, '🇨🇩'],
    ],
  },
  {
    club: 'RCA', season: '2013/14', ys: 2013, ach: ['Finale du Mondial des Clubs'], weight: 8,
    players: [
      ['Khalid Askri', 'GK', 78, '🇲🇦', 'Gardien du Mondial des clubs 2013'],
      ['Brahim Zaari', 'GK', 71],
      ['Ismail Belmaalam', 'CB', 77], ['Mohamed Oulhaj', 'CB', 79, '🇲🇦', 'Le capitaine roc'],
      ['Idrissa Coulibaly', 'CB', 74, '🇲🇱'], ['Ahmed Rahmani', 'RB', 73], ['Badr Benoun', 'CB', 76],
      ['Adil Karrouchy', 'RB', 75], ['Zakaria El Hachimi', 'LB', 74],
      ['Kouko Guehi', 'CM', 74, '🇨🇮'], ['Issam Erraki', 'CDM', 74],
      ['Vianney Mabidé', 'CAM', 76, '🇧🇫'], ['Ismail Koucham', 'CM', 72],
      ['Abdelilah Hafidi', 'CM', 75],
      ['Mouhssine Moutaouali', 'CAM', 80, '🇲🇦', 'Buteur décisif du Mondial 2013'],
      ['Chemseddine Chtibi', 'CAM', 76],
      ['Yassine Salhi', 'ST', 73], ['Salaheddine Aqqal', 'LW', 72], ['Jawad Issine', 'RW', 71],
      ['Mouhssine Iajour', 'ST', 81, '🇲🇦', 'But en demi-finale vs Atlético Mineiro'],
      ['Hamza Abourazzouk', 'LW', 76],
    ],
  },
  {
    club: 'RCA', season: '2023/24', ys: 2023, ach: [], weight: 7,
    players: [
      ['Anas Zniti', 'GK', 81, '🇲🇦', 'Gardien emblématique Casa-Raja-Wydad'],
      ['Marouane Fakhr', 'GK', 71],
      ['Ismail Mokadem', 'RB', 72], ['Abdellah Khafifi', 'CB', 73], ['Bouchaib Arrassi', 'CB', 74],
      ['Mehdi Mchakhchekh', 'CB', 75], ['Youssef Belammari', 'LB', 74], ['Mohamed Souboul', 'CB', 72],
      ['Zakaria Labib', 'CB', 71], ['Mohamed Boulacsout', 'LB', 74], ['Abdessamad Badaoui', 'RB', 72],
      ['Soufiane Chakla', 'LB', 78],
      ['Roger Aholou', 'CDM', 74, '🇹🇬'], ['Mohamed Zrida', 'CM', 73],
      ['Mehdi Moubarik', 'CAM', 74], ['Herve Guy', 'CAM', 74, '🇨🇮'], ['Mohamed Al-Makahasi', 'CM', 71],
      ['Zakaria El Wardi', 'CM', 75], ['Sabir Bougrine', 'CAM', 74],
      ['Haashim Domingo', 'CAM', 76, '🇿🇦', 'International sud-africain'],
      ['Adam Ennaffati', 'ST', 73], ['Yousri Bouzok', 'RW', 77], ['Nawfel Zerhouni', 'LW', 72],
      ['Marouane Zila', 'ST', 71], ['Aymen Hussein', 'ST', 74, '🇮🇶'],
      ['El Mehdi Maouhoub', 'LW', 76], ['Victor Abrego', 'RW', 72], ['Riad Benayad', 'ST', 73],
      ['Houssine Rahimi', 'LW', 74],
    ],
  },
  {
    club: 'FAR', season: '1985/86', ys: 1985, ach: ['Championne d’Afrique 1985', 'Coupe du Trône'], weight: 10,
    players: [
      ['Salahdine Hmied', 'GK', 84],
      ['Abdelmajid Lamriss', 'CB', 85], ['Saad Dahhane', 'CB', 82],
      ['Ahmed Ermouki', 'CB', 79], ['Lahcen Ouadani', 'CB', 81],
      ['Hammou Fadili', 'CM', 79], ['Mohamed Timoumi', 'CAM', 91, '🇲🇦', 'Ballon d’Or africain 1985'],
      ['Mohamed El Ouardi', 'CM', 74], ['Abdallah Haidammou', 'CM', 73],
      ['Abdelghani El Othmani', 'ST', 76],
      ['Abderrazak Khairi', 'ST', 85, '🇲🇦', 'Champion d’Afrique 1985 avec le FAR'],
      ['Abdeslam Laghrissi', 'ST', 79],
    ],
  },
  {
    club: 'MAS', season: '2011/12', ys: 2011, ach: [], weight: 5,
    players: [
      ['Ismail Kouha', 'GK', 73], ['Anas Zniti', 'GK', 74, '🇲🇦', 'Tout jeune — futur gardien de la Casa'],
      ['Mohamed Sokhra', 'GK', 70],
      ['Mustapha Mrani', 'CB', 74], ['Samir Zekroumi', 'CB', 73], ['El Mehdi El Bassil', 'CB', 72],
      ['Said Hammouni', 'LB', 72], ['Younes El Yousfi', 'CB', 72], ['Hamza Hajji', 'RB', 71],
      ['Omar Namsaoui', 'RB', 71],
      ['Aboubacar Sidiki Kone', 'CM', 73, '🇲🇱'], ['Abdoulaye Bathily', 'CM', 73, '🇸🇳'],
      ['Youssef El Basri', 'CAM', 74], ['Mohammed Ali Bemammer', 'CDM', 76],
      ['Omar Ati Allah', 'CM', 72], ['Youssef Ayati', 'CM', 71], ['Rachid Dahmani', 'CM', 71],
      ['Abdanbi Lahrari', 'CM', 70], ['Abdelmoula Berrabeh', 'CM', 71], ['Chemseddine Chtibi', 'CAM', 75],
      ['Abdelhadi Halhoul', 'ST', 72], ['Luiz Jeferson Escher', 'ST', 73, '🇧🇷'],
      ['Moussa Tigana', 'ST', 72], ['Hamza Abourazzouk', 'LW', 75], ['Mouhamed Diop', 'ST', 72, '🇸🇳'],
    ],
  },
  {
    club: 'RSB', season: '2024/25', ys: 2024, ach: ['Botola Pro', 'Coupe de la Confédération CAF'], weight: 9,
    players: [
      ['Munir El Kajoui', 'GK', 82],
      ['Hamza Hamiani', 'GK', 71], ['Mehdi Maftah', 'GK', 74],
      ['Adil Tahif', 'RB', 76], ['Abdelhak Assal', 'CB', 74],
      ['Issoufo Dayo', 'CB', 82, '🇧🇫', 'Capitaine — 8 buts en 2024/25'],
      ['Amine El Maswab', 'CB', 77], ['Abderrazak Ghazouat', 'LB', 74],
      ['Hamza El Moussaoui', 'CB', 73], ['Haytam Manaout', 'RB', 74],
      ['Ismaël Kandouss', 'CB', 80], ['Oussama Haddadi', 'LB', 79, '🇹🇳'], ['Mohamed Sadil', 'RB', 76],
      ['Mamadou Lamine Camara', 'CM', 78, '🇸🇳'], ['Soumaila Sidibe', 'CM', 75, '🇲🇱'],
      ['Ayoub Khairi', 'ST', 79], ['Yassine Labhiri', 'CDM', 79],
      ['Mohamed El Morabit', 'CM', 75], ['Reda Hajji', 'CM', 73],
      ['Youssef Mehri', 'CAM', 76], ['Mateus Santos', 'RW', 77, '🇧🇷'],
      ['Imad Riahi', 'CM', 76], ['Youssef Zghoudi', 'LW', 76],
      ['Oussama Lamlioui', 'CAM', 82, '🇲🇦', 'Leader offensif du doublé 2024/25'],
      ['Paul Bassène', 'RW', 78, '🇸🇳'],
    ],
  },
];

// ── SAISONS VÉRIFIÉES COMPLÉMENTAIRES (db.js) ───────────────
// Désactivé le 2026-08-23 : décision produit — la roue ne doit
// contenir que les 16 squads 2025/26 d'origine + les 13 curations.
// Remettre à true pour réintégrer les saisons vérifiées.
const INCLUDE_LEGACY = false;

const LEGACY_SKIP = new Set([
  'WAC|2021-22', 'WAC|1992-93', 'WAC|2025-26',
  'RCA|1999-00', 'RCA|2012-13', 'RCA|2023-24', 'RCA|2025-26',
  'FAR|1985-86', 'FAR|2025-26',
  'RSB|2024-25', 'MAS|2025-26', 'KACM|2025-26',
]);
const LEGACY_ACH = {
  'WAC|1985-86': ['Botola Pro'],
};
const LEGACY_WEIGHT = {
  'WAC|1985-86': 9, 'RCA|2019-20': 7, 'HUSA|2018-19': 7, 'FUS|2019-20': 7,
  'OCS|2012-13': 8, 'WAC|2022-23': 6, 'WAC|2023-24': 6, 'WAC|2024-25': 6,
  'RCA|2022-23': 6, 'RSB|2023-24': 5, 'MAS|2023-24': 5, 'MAS|2024-25': 5,
  'OCS|2023-24': 4, 'OCS|2024-25': 4, 'HUSA|2022-23': 4, 'FUS|2022-23': 4,
  'FUS|2023-24': 4, 'KACM|2024-25': 4,
};
const LEGACY_NOTES = {
  'Hassan Nader': 'Meilleur buteur Botola 1985/86',
  'Soufiane Rahimi': 'Formé au Raja, star de la CAN 2025',
  'Azzedine Ounahi': 'Révélé à Agadir avant l’Europe',
  'Nayef Aguerd': 'Formé au FUS Rabat',
  'Abderrazak Hamdallah': 'Meilleur buteur Botola 2012/13',
  'Soufiane Benjdida': '12 buts en 2024/25 — futur meilleur buteur',
};
const POS_MAP = { DM: 'CDM', AM: 'CAM' };

// ── Génération ──────────────────────────────────────────────
const dbSrc = fs.readFileSync('D:/DOWNLOADS/botola-draft/db.js', 'utf8')
  .replace('const DB =', 'globalThis.DB =');
eval(dbSrc);

const uuid = (prefix, n) =>
  `${prefix}${String(n).padStart(6, '0')}-0000-4000-8000-000000000000`;
const q = s => "'" + s.replace(/'/g, "''") + "'";

const seasonRows = [], playerRows = [], wheelRows = [];
let sIdx = 0, pIdx = 0, wIdx = 0;

function addSeason(club, label, ys, ye, ach, weight, players) {
  sIdx++;
  const sid = uuid('e3', sIdx);
  seasonRows.push(`  ('${sid}','${TEAM_ID[club]}',${q(label)},${ys},${ye},'${JSON.stringify(ach)}'::jsonb)`);
  wheelRows.push(`  ('${uuid('e4', ++wIdx)}','${sid}',${weight},true)`);
  for (const [name, pos, rating, nation, note] of players) {
    pIdx++;
    // Pas de colonne nationality : le drapeau est intégré à la note (affichée sur la carte)
    const fullNote = [nation, note].filter(Boolean).join(' · ') || null;
    playerRows.push(`  ('${uuid('d3', pIdx)}','${sid}',${q(name)},'${pos}',${rating},${fullNote ? q(fullNote) : 'null'})`);
  }
}

// 1) Curations
for (const c of CURATIONS) {
  const ye = c.ys + 1;
  addSeason(c.club, `${CLUB_LABEL[c.club]} ${c.season}`, c.ys, ye, c.ach, c.weight, c.players);
}

// 2) Saisons vérifiées complémentaires
const byKey = {};
for (const p of DB.players) {
  const key = `${p.club}|${p.season}`;
  if (LEGACY_SKIP.has(key) || !TEAM_ID[p.club]) continue;
  (byKey[key] = byKey[key] || []).push(p);
}
for (const [key, players] of Object.entries(byKey)) {
  if (!INCLUDE_LEGACY) break;
  const [club, season] = key.split('|');
  const [ys, ye2] = season.split('-');
  const rows = players
    .sort((a, b) => b.rating - a.rating)
    .map(p => [p.name, POS_MAP[p.pos] || p.pos, p.rating, p.nation, LEGACY_NOTES[p.name]]);
  addSeason(club, `${CLUB_LABEL[club]} ${season.replace('-', '/')}`,
    parseInt(ys, 10), parseInt(ys, 10) + 1,
    LEGACY_ACH[key] || [], LEGACY_WEIGHT[key] || 4, rows);
}

const sql = `-- ============================================================
-- 30-0-0 | SEED — Curations utilisateur (13 effectifs icônes)
-- ${seasonRows.length} saisons · ${playerRows.length} joueurs · ${wheelRows.length} entrées roue
-- Les squads 2025/26 d'origine sont CANONIQUES (choix produit) :
-- ne jamais les « corriger ».
-- Idempotent : UUIDs fixes + ON CONFLICT DO NOTHING.
-- À exécuter dans Supabase → SQL Editor → Run (ou node apply-seed.js).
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

`;

const out = path.join(__dirname, 'seed-complete.sql');
fs.writeFileSync(out, sql);
console.log(`✓ ${out}`);
console.log(`  ${seasonRows.length} saisons · ${playerRows.length} joueurs · ${wheelRows.length} entrées roue`);

// Vérification : couverture des postes par formation (draftabilité)
const SLOT_COMPAT = {
  GK: ['GK'], RB: ['RB','CB','LB'], CB: ['CB','RB','LB'], LB: ['LB','RB','CB'],
  DM: ['DM','CM','AM'], CM: ['CM','DM','AM'], AM: ['AM','CM','DM'],
  RW: ['RW','ST','LW'], ST: ['ST','RW','LW'], LW: ['LW','RW','ST'],
};
const allPersons = {};
for (const c of CURATIONS) for (const [name, pos] of c.players)
  (allPersons[name] = allPersons[name] || new Set()).add(pos);
const dupes = Object.entries(allPersons).filter(([k, v]) => v.size > 0 && k).length;
console.log(`  Joueurs distincts (curations) : ${Object.keys(allPersons).length}`);
