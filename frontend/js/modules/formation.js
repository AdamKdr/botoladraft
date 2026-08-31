// formation.js — STEP 5: formation selector with SVG mini-pitch diagram
import { fetchFormations } from './database.js';
import { state }           from '../main.js';
import { showToast }       from './toast.js';

// ─── Position layout map for SVG mini-pitch ───────────────
// Each position has an [x%, y%] coordinate on a 100×140 viewBox
// y=0 = GK end, y=140 = attack end (rendered top=attack on screen)
const W = 100, H = 140;
const POS_COORDS = {
  GK:  [50,  12],
  CB:  [50,  32],  // center for 1; will be spread for 2+
  RB:  [82,  32],
  LB:  [18,  32],
  CDM: [50,  55],
  CM:  [50,  72],
  CAM: [50,  90],
  RW:  [80, 108],
  LW:  [20, 108],
  ST:  [50, 122],
};

// For positions with multiple players, spread them horizontally
const SPREAD = {
  CB:  [[-20, 0], [20, 0]],          // 2 CB
  CM:  [[-22, 0], [22, 0]],          // 2 CM
  CDM: [[-18, 0], [18, 0]],          // 2 CDM
  ST:  [[-18, 0], [18, 0]],          // 2 ST
  // 3 CB for 3-5-2
};

export async function initFormationScreen(onComplete) {
  const grid = document.getElementById('formation-grid');
  grid.innerHTML = '<p class="loading-msg">Chargement…</p>';

  let formations;
  try {
    formations = await fetchFormations();
  } catch (e) {
    console.error(e);
    // Échec réseau : proposer une reprise plutôt qu'un écran mort
    grid.innerHTML = `
      <div class="retry-wrap">
        <div class="retry-icon">📡</div>
        <div class="retry-msg">Impossible de charger les formations.<br>Vérifie ta connexion.</div>
        <button class="btn-retry">↻ Réessayer</button>
      </div>`;
    grid.querySelector('.btn-retry').addEventListener('click', () => initFormationScreen(onComplete));
    return;
  }

  grid.innerHTML = '';

  // Joueurs gardés de la saison précédente : leurs postes doivent
  // rentrer dans les slots de la formation choisie (ex. 3-5-2 n'a
  // pas de CAM/LB/RB → grisée si on garde un CAM).
  const carried = Array.isArray(state.carried) ? state.carried : [];

  for (const f of formations) {
    const card = document.createElement('div');
    card.className  = 'formation-card';
    card.dataset.id = f.id;

    const incompatible = carried.length > 0 && !canHost(f.slots, carried);
    if (incompatible) card.classList.add('formation-card-disabled');

    const svg = buildMiniPitch(f.slots);

    card.innerHTML = `
      <div class="f-pitch">${svg}</div>
      <div class="f-name">${f.name}</div>
      <div class="f-label">${f.label || ''}</div>
    `;

    card.addEventListener('click', () => {
      if (card.classList.contains('formation-card-disabled')) {
        showToast(STR_NOT_FIT[currentLang()] || STR_NOT_FIT.fr, 2600);
        return;
      }
      document.querySelectorAll('.formation-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      state.formation = { id: f.id, name: f.name, label: f.label, slots: f.slots };
      setTimeout(() => onComplete(), 320);
    });

    grid.appendChild(card);
  }
}

// Une formation peut accueillir la dynastie si, pour chaque poste
// gardé, le nombre de slots de ce poste est suffisant.
function canHost(slots, carried) {
  const counts = {};
  for (const c of carried) counts[c.position] = (counts[c.position] || 0) + 1;
  return Object.entries(counts).every(([pos, n]) => (slots[pos] || 0) >= n);
}

// Message « incompatible » (même clé de langue que le reste du jeu)
const STR_NOT_FIT = {
  fr: 'Tes joueurs gardés ne rentrent pas dans cette formation',
  en: 'Your kept players don’t fit this formation',
  ar: 'لاعبوك المحتفظ بهم لا يناسبون هذه الخطة',
};
function currentLang() {
  try {
    const l = localStorage.getItem('30-0-0.lang');
    if (l === 'en' || l === 'ar' || l === 'fr') return l;
  } catch { /* mode privé */ }
  return 'fr';
}

// ─── Build SVG mini pitch for a slot map ─────────────────
function buildMiniPitch(slots) {
  const dots = [];

  for (const [pos, count] of Object.entries(slots)) {
    if (!count || !POS_COORDS[pos]) continue;
    const [bx, by] = POS_COORDS[pos];

    if (count === 1) {
      dots.push(dot(bx, by, pos));
    } else {
      const spread = getSpread(pos, count);
      for (let i = 0; i < count; i++) {
        const [dx, dy] = spread[i] || [0, 0];
        dots.push(dot(bx + dx, by + dy, pos));
      }
    }
  }

  return `
<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="mini-pitch-svg">
  <!-- Pitch outline -->
  <rect x="4" y="4" width="92" height="132" rx="3"
        fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="1"/>
  <!-- Centre line -->
  <line x1="4" y1="70" x2="96" y2="70"
        stroke="rgba(255,255,255,0.1)" stroke-width="0.8"/>
  <!-- Centre circle -->
  <circle cx="50" cy="70" r="12"
          fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="0.8"/>
  <!-- Player dots -->
  ${dots.join('\n  ')}
</svg>`;
}

function dot(x, y, pos) {
  const isGK = pos === 'GK';
  const r    = isGK ? 4.5 : 4;
  const fill = isGK ? 'rgba(193,39,45,0.9)' : 'rgba(255,255,255,0.85)';
  return `<circle cx="${x}" cy="${H - y}" r="${r}" fill="${fill}"/>`;
}

function getSpread(pos, count) {
  if (count === 2 && SPREAD[pos]) return SPREAD[pos];
  // Generic spread for 3 players (e.g. 3 CBs)
  if (count === 3) return [[-24, 0], [0, 0], [24, 0]];
  if (count === 4) return [[-30, 0], [-10, 0], [10, 0], [30, 0]];
  return Array.from({ length: count }, (_, i) => [(i - (count - 1) / 2) * 18, 0]);
}