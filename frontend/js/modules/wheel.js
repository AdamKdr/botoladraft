// wheel.js — draft piloté par le poste : on clique un poste du terrain,
// la roue tourne POUR CE POSTE, puis on choisit un joueur de ce poste.
import { fetchWheelEntries, fetchPlayersBySeason } from './database.js';
import { state }     from '../main.js';
import { showToast } from './ui.js';

// ─── Module state ─────────────────────────────────────────
let allEntries      = [];
let squadCache      = {};
let currentEntry    = null;
let currentSquad    = [];
let clubAppearances = {};
let spinning        = false;
let loading         = false;
let onDoneCallback  = null;
let rerollsLeft     = 3;

let targetPosition  = null;      // poste sélectionné sur le terrain (ex. 'ST')
let deadSeasons     = new Set(); // saisons sans aucun joueur dispo au poste ciblé

const MAX_CLUB_APPEARANCES = 2;
const MAX_REROLLS          = 3;
const DRUM_DURATION_MS     = 1400;
const DRUM_DURATION_QUICK  = 650;
const DRUM_TICK_MS         = 80;
const PITCH_W = 400, PITCH_H = 520;

// ─── Équipes icon (saisons historiques) ───────────────────
// Est "icon" toute saison autre que la saison courante 2025/2026.
// Les poids bruts de la DB (29 entrées actives : 13 icon / 16 actuelles)
// ne donnent que ~26% de chances de tomber sur une équipe icon.
// On applique donc un multiplicateur côté client pour remonter le ratio.
//
// Taux icon mesurés par simulation (20 000 drafts) :
//                       ×1     ×2     ×3
//   1ère roue          26%    41%    51%   <- correspond au calcul statique
//   moyenne sur l'XI   23%    34%    41%
//   icons par XI       2.5    3.8    4.5
// Le taux moyen est plus bas que celui de la 1ère roue car le plafond
// MAX_CLUB_APPEARANCES épuise les icons en fin de draft : il n'y a que
// ~5 clubs icon (WAC/RCA/FAR/MAS/RSB) contre 16 clubs pour la saison
// actuelle, donc les icons sortent du pool deux fois plus vite.
// Changer ICON_WEIGHT_MULTIPLIER suffit à rééquilibrer (1 = poids DB brut).
const ICON_WEIGHT_MULTIPLIER = 3;

function isIconEntry(entry) {
  const s = entry?.seasons;
  if (!s) return false;
  return !(s.year_start === 2025 && s.year_end === 2026);
}

function effectiveWeight(entry) {
  return isIconEntry(entry)
    ? entry.pool_weight * ICON_WEIGHT_MULTIPLIER
    : entry.pool_weight;
}

// ─── Position Y coordinates on the SVG pitch ─────────────
// y=0 = top (attack), y=520 = bottom (GK)
const ROW_Y = {
  GK:  460, CB:  370, RB:  370, LB:  370,
  CDM: 295, CM:  270, CAM: 195,
  RW:  185, LW:  185, ST:   95,
};

// Ordre horizontal naturel (gauche → droite) pour chaque ligne du terrain
const X_RANK = { LB: 0, CB: 1, RB: 2, CDM: 1, CM: 1, CAM: 1, LW: 0, ST: 1, RW: 2 };

// ─── Draw live pitch SVG (postes vides cliquables) ────────
function drawLivePitch() {
  const svg = document.getElementById('live-pitch-svg');
  if (!svg || !state.formation) return;

  const slots = state.formation.slots;

  // Build slot list: group by Y row, spread horizontally.
  // Tri par rang horizontal : LB | CB…CB | RB (et LW | ST | RW) —
  // sinon l'ordre alphabétique du JSON mélange la défense.
  const byY = {};
  for (const [pos, cnt] of Object.entries(slots)) {
    if (!cnt) continue;
    const y = ROW_Y[pos] ?? 160;
    if (!byY[y]) byY[y] = [];
    for (let i = 0; i < cnt; i++) byY[y].push({ pos, i });
  }

  const slotList = [];
  for (const [yStr, players] of Object.entries(byY)) {
    const y = parseFloat(yStr);
    const sorted = [...players].sort((a, b) =>
      ((X_RANK[a.pos] ?? 1) - (X_RANK[b.pos] ?? 1)) || (a.i - b.i));
    const n = sorted.length;
    sorted.forEach(({ pos, i }, colIdx) => {
      slotList.push({ pos, slotIndex: i, cx: PITCH_W * (colIdx + 1) / (n + 1), cy: y });
    });
  }

  // Map position → picked players
  const byPos = {};
  for (const pick of state.xi) {
    if (!byPos[pick.position]) byPos[pick.position] = [];
    byPos[pick.position].push(pick);
  }
  const posUsed = {};

  let html = '';

  // Pitch background + markings
  html += `
    <rect x="0" y="0" width="${PITCH_W}" height="${PITCH_H}" fill="#2d7a3a"/>
    <defs>
      <pattern id="stripes" patternUnits="userSpaceOnUse" width="${PITCH_W}" height="40">
        <rect width="${PITCH_W}" height="20" fill="rgba(0,0,0,0.06)"/>
      </pattern>
    </defs>
    <rect x="0" y="0" width="${PITCH_W}" height="${PITCH_H}" fill="url(#stripes)"/>
    <rect x="8" y="8" width="${PITCH_W-16}" height="${PITCH_H-16}" rx="4" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="1.5"/>
    <line x1="8" y1="${PITCH_H/2}" x2="${PITCH_W-8}" y2="${PITCH_H/2}" stroke="rgba(255,255,255,0.4)" stroke-width="1"/>
    <circle cx="${PITCH_W/2}" cy="${PITCH_H/2}" r="28" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1"/>
    <circle cx="${PITCH_W/2}" cy="${PITCH_H/2}" r="2" fill="rgba(255,255,255,0.5)"/>
    <rect x="${PITCH_W*0.2}" y="8" width="${PITCH_W*0.6}" height="52" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>
    <rect x="${PITCH_W*0.2}" y="${PITCH_H-60}" width="${PITCH_W*0.6}" height="52" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>
    <rect x="${PITCH_W*0.33}" y="8" width="${PITCH_W*0.34}" height="22" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>
    <rect x="${PITCH_W*0.33}" y="${PITCH_H-30}" width="${PITCH_W*0.34}" height="22" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>
  `;

  // Player slots
  for (const { pos, slotIndex, cx, cy } of slotList) {
    const picks = byPos[pos] || [];
    if (!posUsed[pos]) posUsed[pos] = 0;
    const pick   = picks[posUsed[pos]];
    posUsed[pos]++;

    const filled = !!pick;
    const r      = filled ? 22 : 19;
    const isGK   = pos === 'GK';

    if (filled) {
      // ── Poste déjà pourvu : pastille pleine, non cliquable
      const fill   = isGK ? '#C1272D' : '#F5F0E8';
      const stroke = 'rgba(255,255,255,0.9)';
      html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;

      // Mode Expert : la note reste masquée jusqu'à la fin du draft
      if (state.expert) {
        html += `<circle cx="${cx+16}" cy="${cy-16}" r="12" fill="#3A4441" stroke="#0A0F0D" stroke-width="1.5"/>`;
        html += `<text x="${cx+16}" y="${cy-12}" text-anchor="middle" fill="rgba(255,255,255,0.7)" font-size="11" font-weight="800" font-family="system-ui">?</text>`;
      } else {
        const ratingCol = pick.player.overall_rating >= 85 ? '#D4A017'
                        : pick.player.overall_rating >= 78 ? '#0A8A48'
                        : '#555';
        html += `<circle cx="${cx+16}" cy="${cy-16}" r="12" fill="${ratingCol}" stroke="#0A0F0D" stroke-width="1.5"/>`;
        html += `<text x="${cx+16}" y="${cy-12}" text-anchor="middle" fill="#fff" font-size="11" font-weight="800" font-family="system-ui">${pick.player.overall_rating}</text>`;
      }

      const name = lastName(pick.player.name);
      html += `<text x="${cx}" y="${cy+5}" text-anchor="middle" fill="#0A0F0D" font-size="12" font-weight="700" font-family="system-ui">${escapeHtml(name.substring(0, 8))}</text>`;
      html += `<text x="${cx}" y="${cy+r+14}" text-anchor="middle" fill="rgba(255,255,255,0.5)" font-size="10" font-family="system-ui">${pos}</text>`;

    } else {
      // ── Poste vide : cliquable pour lancer la roue sur ce poste
      const isTarget = targetPosition === pos;
      html += `<g class="pitch-node${isTarget ? ' is-target' : ''}" data-pos="${pos}" data-slot="${slotIndex}" role="button" tabindex="0" aria-label="Choisir le poste ${pos}">
        <circle class="node-hit" cx="${cx}" cy="${cy}" r="${r+16}" fill="transparent"/>
        <circle class="node-ring" cx="${cx}" cy="${cy}" r="${r+7}" fill="none" stroke="${isTarget ? '#D4A017' : 'rgba(255,255,255,0.18)'}" stroke-width="${isTarget ? 3 : 1.5}" ${isTarget ? '' : 'stroke-dasharray="4,4"'}/>
        <circle class="node-dot" cx="${cx}" cy="${cy}" r="${r}" fill="${isTarget ? 'rgba(212,160,23,0.35)' : 'rgba(255,255,255,0.12)'}" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
        <text class="node-label" x="${cx}" y="${cy+5}" text-anchor="middle" fill="${isTarget ? '#F0C040' : 'rgba(255,255,255,0.55)'}" font-size="11" font-weight="700" font-family="system-ui">${pos}</text>
      </g>`;
    }
  }

  svg.innerHTML = html;

  // Clic (et clavier) sur un poste vide → sélection du poste
  svg.querySelectorAll('.pitch-node').forEach(node => {
    node.addEventListener('click', () => selectPosition(node.dataset.pos));
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectPosition(node.dataset.pos); }
    });
  });
}

function lastName(name) {
  const parts = name.trim().split(' ');
  return parts.length === 1 ? parts[0] : parts[parts.length - 1];
}

// ─── Entry point ──────────────────────────────────────────
export async function initWheelScreen(onComplete) {
  onDoneCallback  = onComplete;
  clubAppearances = {};
  currentEntry    = null;
  currentSquad    = [];
  rerollsLeft     = MAX_REROLLS;
  targetPosition  = null;
  deadSeasons     = new Set();
  spinning        = false;
  loading         = false;

  // Remettre le panneau roue dans son état de départ
  const btnSpin = document.getElementById('btn-spin');
  if (btnSpin) { btnSpin.classList.remove('hidden'); btnSpin.disabled = true; }
  const drumWrap = document.querySelector('.drum-wrap');
  if (drumWrap) drumWrap.classList.remove('hidden');
  const drumReel = document.getElementById('drum-reel');
  if (drumReel) { drumReel.textContent = '?'; drumReel.style.color = 'var(--text)'; }
  document.getElementById('squad-display')?.classList.add('hidden');
  document.getElementById('season-card')?.classList.add('hidden');

  // Draw empty pitch immediately
  drawLivePitch();
  updateProgress();
  renderDrum();
  refreshControls();

  if (btnSpin) {
    const fresh = btnSpin.cloneNode(true);
    btnSpin.parentNode.replaceChild(fresh, btnSpin);
    fresh.addEventListener('click', () => { if (!spinning && !loading) handleSpin(); });
  }

  const btnReroll = document.getElementById('btn-reroll');
  if (btnReroll) {
    const freshReroll = btnReroll.cloneNode(true);
    btnReroll.parentNode.replaceChild(freshReroll, btnReroll);
    freshReroll.addEventListener('click', handleReroll);
  }

  if (allEntries.length === 0) {
    loading = true;
    refreshControls();
    try {
      allEntries = await fetchWheelEntries();
    } catch (e) {
      console.error(e);
      loading = false;
      // Échec réseau : écran de reprise plutôt que silence + toast
      const display = document.getElementById('wheel-display');
      display.innerHTML = `
        <div class="retry-wrap">
          <div class="retry-icon">📡</div>
          <div class="retry-msg">Impossible de charger la roue.<br>Vérifie ta connexion.</div>
          <button class="btn-retry">↻ Réessayer</button>
        </div>`;
      display.querySelector('.btn-retry').addEventListener('click', () => {
        display.innerHTML = `
          <div id="season-card" class="season-card hidden">
            <div id="season-badge" class="season-badge"></div>
            <div id="season-title" class="season-title"></div>
            <div id="season-meta" class="season-meta"></div>
          </div>
          <button id="btn-spin" class="btn-primary btn-spin">Choisis un poste</button>`;
        initWheelScreen(onDoneCallback);
      });
      return;
    }
    loading = false;
  }

  refreshControls();
}

// ─── Sélection d'un poste sur le terrain ──────────────────
function selectPosition(pos) {
  if (spinning || loading) return;
  if (!getRemainingSlots().includes(pos)) return;   // poste déjà complet

  // Un tirage est en cours : on ne change plus de poste — il faut choisir
  // un joueur ou utiliser une relance (sinon on contournerait les 3 relances).
  if (currentEntry) {
    showToast('Choisis un joueur — ou relance le tirage ↻');
    return;
  }

  targetPosition = pos;
  deadSeasons    = new Set();   // nouveau poste → nouvelles saisons candidates
  currentEntry   = null;
  currentSquad   = [];

  document.getElementById('squad-display')?.classList.add('hidden');
  document.getElementById('season-card')?.classList.add('hidden');
  // Vider la liste : sinon les cartes de l'effectif précédent restent dans
  // le DOM (masquées mais toujours cliquables par script / lecteur d'écran).
  document.getElementById('player-list')?.replaceChildren();
  const drum = document.getElementById('drum-reel');
  if (drum) drum.textContent = '?';

  drawLivePitch();
  refreshControls();
}

// ─── Spin handler (toujours pour le poste ciblé) ──────────
async function handleSpin() {
  if (spinning || loading) return;

  if (!targetPosition) {
    showToast('Clique d\'abord sur un poste du terrain 👆');
    return;
  }
  // Tirage déjà affiché : le seul moyen de relancer est le bouton Relancer
  if (currentEntry) return;

  let pool = buildPool();
  if (pool.length === 0) {
    // Plus aucune saison éligible : on repart des compteurs de clubs
    clubAppearances = {};
    deadSeasons     = new Set();
    pool = buildPool();
    if (pool.length === 0) {
      showToast('Plus aucune saison disponible — réessaie.');
      refreshControls();
      return;
    }
  }

  spinning = true;
  refreshControls();
  document.getElementById('squad-display')?.classList.add('hidden');

  const winner = weightedRandom(pool);
  await animateDrum(pool, winner, false);

  const season = winner.seasons;
  const team   = season.teams;
  spinning     = false;

  // Charge l'effectif (avec cache). En cas d'échec réseau : bouton Réessayer.
  const squad = await loadSquad(winner);
  if (!squad) { refreshControls(); return; }

  const available = getAvailablePlayers(squad, targetPosition);

  // Aucun joueur dispo à ce poste dans cette saison → la roue retombe,
  // sans consommer de relance ni compter l'apparition du club.
  if (available.length === 0) {
    deadSeasons.add(season.id);
    showToast(`Aucun ${targetPosition} dispo dans ${team.short_name} — la roue retombe…`);
    if (buildPool().length === 0) {
      deadSeasons = new Set();
      showToast(`Plus de ${targetPosition} disponible — choisis un autre poste.`);
      refreshControls();
      return;
    }
    handleSpin();
    return;
  }

  // Tirage validé
  currentEntry = winner;
  currentSquad = squad;
  clubAppearances[team.id] = (clubAppearances[team.id] || 0) + 1;

  renderSeasonCard(team, season);
  renderSquad(team, season, squad);
  refreshControls();
}

// ─── Reroll: annule le tirage et relance la roue ──────────
function handleReroll() {
  if (spinning || loading || rerollsLeft <= 0 || !targetPosition) return;
  rerollsLeft--;
  // Le tirage est annulé : l'apparition du club ne compte plus
  const clubId = currentEntry?.seasons?.teams?.id;
  if (clubId && (clubAppearances[clubId] || 0) > 0) clubAppearances[clubId]--;
  currentEntry = null;
  currentSquad = [];
  document.getElementById('season-card')?.classList.add('hidden');
  showToast(`Relance… ${rerollsLeft} restante${rerollsLeft > 1 ? 's' : ''}`);
  handleSpin();
}

// Charge l'effectif du tirage (avec cache). Retourne null en cas d'échec.
async function loadSquad(winner) {
  const season = winner.seasons;
  const squadDisplay = document.getElementById('squad-display');

  if (!squadCache[season.id]) {
    loading = true;
    refreshControls();
    try {
      squadCache[season.id] = await fetchPlayersBySeason(season.id);
    } catch (e) {
      console.error(e);
      loading = false;
      squadDisplay.classList.remove('hidden');
      squadDisplay.innerHTML = `
        <div class="retry-wrap">
          <div class="retry-icon">📡</div>
          <div class="retry-msg">Impossible de charger l'effectif de ${escapeHtml(season.label)}.</div>
          <button class="btn-retry">↻ Réessayer</button>
        </div>`;
      squadDisplay.querySelector('.btn-retry').addEventListener('click', () => {
        squadDisplay.classList.add('hidden');
        // Restaurer la structure attendue par renderSquad avant de recharger
        squadDisplay.innerHTML = `
          <h3 id="squad-title" class="squad-title"></h3>
          <div id="positions-needed" class="positions-needed"></div>
          <div id="player-list" class="player-list"></div>`;
        handleSpin();
      });
      return null;
    }
    loading = false;
  }

  return squadCache[season.id];
}

// ─── Build eligible pool ──────────────────────────────────
function buildPool() {
  return allEntries.filter(e => {
    const clubId = e.seasons?.teams?.id;
    if ((clubAppearances[clubId] || 0) >= MAX_CLUB_APPEARANCES) return false;
    if (deadSeasons.has(e.seasons?.id)) return false;   // aucun joueur au poste ciblé
    return true;
  });
}

// ─── Weighted random (poids icon majoré, cf. ICON_WEIGHT_MULTIPLIER) ──
function weightedRandom(entries) {
  const total = entries.reduce((s, e) => s + effectiveWeight(e), 0);
  let r = Math.random() * total;
  for (const e of entries) {
    r -= effectiveWeight(e);
    if (r <= 0) return e;
  }
  return entries[entries.length - 1];
}

// ─── Drum animation ───────────────────────────────────────
async function animateDrum(pool, winner, quick = false) {
  const duration = quick ? DRUM_DURATION_QUICK : DRUM_DURATION_MS;
  return new Promise(resolve => {
    const drum = document.getElementById('drum-reel');
    if (!drum) { resolve(); return; }
    const labels  = pool.map(e => e.seasons.teams.short_name);
    let elapsed = 0, tick = 0;
    const interval = setInterval(() => {
      elapsed += DRUM_TICK_MS;
      const progress   = elapsed / duration;
      const slowFactor = progress > 0.7 ? 1 + Math.floor((progress - 0.7) / 0.05) : 1;
      if (tick % slowFactor === 0) {
        drum.textContent = labels[Math.floor(Math.random() * labels.length)];
        drum.style.color = 'var(--gold)';
      }
      tick++;
      if (elapsed >= duration) {
        clearInterval(interval);
        drum.textContent = winner.seasons.teams.short_name;
        drum.style.color = 'var(--text)';
        resolve();
      }
    }, DRUM_TICK_MS);
  });
}

// ─── Render drum ──────────────────────────────────────────
function renderDrum() {
  const display = document.getElementById('wheel-display');
  if (!display || document.getElementById('drum-reel')) return;
  const drumWrap = document.createElement('div');
  drumWrap.className = 'drum-wrap';
  drumWrap.innerHTML = `
    <div class="drum-window">
      <div class="drum-arrow">▶</div>
      <div id="drum-reel" class="drum-reel">?</div>
      <div class="drum-arrow">◀</div>
    </div>
  `;
  const btn = document.getElementById('btn-spin');
  display.insertBefore(drumWrap, btn);
}

// ─── Season card ──────────────────────────────────────────
function renderSeasonCard(team, season) {
  const card  = document.getElementById('season-card');
  const badge = document.getElementById('season-badge');
  badge.textContent      = team.short_name;
  badge.style.background = team.primary_color || 'var(--red)';
  document.getElementById('season-title').textContent = season.label;
  document.getElementById('season-meta').textContent  = season.achievements?.length
    ? season.achievements.join(' · ')
    : `${season.year_start}/${season.year_end}`;
  card.classList.remove('hidden');
  card.classList.add('card-reveal');
  setTimeout(() => card.classList.remove('card-reveal'), 500);
}

// ─── Squad list (filtrée sur le poste ciblé) ──────────────
function renderSquad(team, season, players) {
  const pos = targetPosition;
  if (!pos) return;

  let list = getAvailablePlayers(players, pos);

  // Mode Expert : ordre aléatoire, sinon la liste trierait les notes par ordre décroissant
  list = state.expert ? shuffle(list) : [...list].sort((a, b) => b.overall_rating - a.overall_rating);

  const title = document.getElementById('squad-title');
  title.innerHTML = `<strong>${escapeHtml(team.name)}</strong> · ${escapeHtml(season.label)}
    <span class="squad-sub">Choisis ton ${pos}</span>`;

  // Badges : postes restants, celui ciblé mis en avant
  const posNeeded = document.getElementById('positions-needed');
  posNeeded.innerHTML = '';
  for (const p of [...new Set(getRemainingSlots())]) {
    const b = document.createElement('span');
    b.className = 'pos-badge ' + (p === pos ? 'pos-badge-active' : 'pos-badge-dim');
    b.textContent = p;
    posNeeded.appendChild(b);
  }

  // Bouton relance : visible tant qu'il reste des relances
  const btnReroll = document.getElementById('btn-reroll');
  if (btnReroll) {
    if (rerollsLeft > 0) {
      btnReroll.textContent = `↻ Relancer (${rerollsLeft})`;
      btnReroll.classList.remove('hidden');
    } else {
      btnReroll.classList.add('hidden');
    }
  }

  const playerList = document.getElementById('player-list');
  playerList.innerHTML = '';

  if (list.length === 0) {
    playerList.innerHTML = `<p class="empty-list-msg">Aucun ${pos} disponible dans cet effectif.</p>`;
  }

  for (const player of list) {
    const card = document.createElement('div');
    card.className = 'player-card';
    // Mode expert : note masquée pendant le draft
    const ratingHtml = state.expert
      ? `<span class="player-rating rating-hidden">??</span>`
      : `<span class="player-rating" style="color:${ratingToColor(player.overall_rating)}">${player.overall_rating}</span>`;
    card.innerHTML = `
      <div class="player-info">
        <span class="player-name">${escapeHtml(player.name)}</span>
        <span class="player-pos-label">
          <span class="pos-pill">${escapeHtml(player.position)}</span>
          ${player.notes ? escapeHtml(truncate(player.notes, 42)) : ''}
        </span>
      </div>
      ${ratingHtml}
    `;
    card.addEventListener('click', () => handlePlayerPick(player));
    playerList.appendChild(card);
  }

  document.getElementById('squad-display').classList.remove('hidden');
}

// ─── Player pick ──────────────────────────────────────────
function handlePlayerPick(player) {
  // Il faut un poste ciblé ET un tirage en cours. Sans le garde sur
  // currentEntry, un clic sur une carte périmée (liste de l'effectif
  // précédent, ou poste auto-ciblé après le 10e choix) plantait sur
  // "Cannot read properties of null (reading 'seasons')".
  if (!targetPosition || !currentEntry) return;

  const pos = targetPosition;

  state.xi.push({
    player,
    position:  pos,
    season_id: currentEntry.seasons.id,
    team_name: currentEntry.seasons.teams.name,
  });
  state.usedPlayerIds.add(player.id);
  state.usedPlayerNames.add(normName(player.name));

  targetPosition = null;
  deadSeasons    = new Set();
  currentEntry   = null;
  currentSquad   = [];

  // Update live pitch immediately
  drawLivePitch();
  updateProgress();

  document.getElementById('squad-display').classList.add('hidden');
  document.getElementById('season-card').classList.add('hidden');
  document.getElementById('player-list').replaceChildren();
  const drum = document.getElementById('drum-reel');
  if (drum) drum.textContent = '?';

  const remaining = getRemainingSlots();

  if (remaining.length === 0) {
    document.getElementById('btn-spin').classList.add('hidden');
    const drumWrap = document.querySelector('.drum-wrap');
    if (drumWrap) drumWrap.classList.add('hidden');
    showToast('XI complet ! Prêt pour la simulation.');
    refreshControls();
    setTimeout(() => onDoneCallback(), 900);
    return;
  }

  showToast(`${player.name} (${pos}) ajouté · ${remaining.length} poste${remaining.length > 1 ? 's' : ''} restant${remaining.length > 1 ? 's' : ''}`);

  // S'il ne reste qu'un seul poste à pourvoir, on le cible automatiquement
  const uniqueRemaining = [...new Set(remaining)];
  if (uniqueRemaining.length === 1) selectPosition(uniqueRemaining[0]);
  else refreshControls();
}

// ─── Helpers ──────────────────────────────────────────────
function getRemainingSlots() {
  const slots = { ...state.formation.slots };
  for (const pick of state.xi) if (slots[pick.position] !== undefined) slots[pick.position]--;
  const out = [];
  for (const [pos, count] of Object.entries(slots)) for (let i = 0; i < count; i++) out.push(pos);
  return out;
}

// Joueurs dispo pour un poste donné (verrou global par personne)
function getAvailablePlayers(players, pos) {
  return players.filter(p =>
    p.position === pos &&
    !state.usedPlayerIds.has(p.id) &&
    !state.usedPlayerNames.has(normName(p.name))
  );
}

function normName(name) { return name.trim().toLowerCase(); }

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function updateProgress() {
  const total  = Object.values(state.formation?.slots || {}).reduce((a, b) => a + b, 0);
  const filled = state.xi.length;
  const el     = document.getElementById('wheel-progress');
  if (el) el.innerHTML = `<span>${filled} / ${total}</span> ` +
    Array.from({ length: total }, (_, i) => `<span class="pip ${i < filled ? 'pip-filled' : ''}"></span>`).join('');
}

// Bouton Tourner + message d'instruction sous le terrain
function refreshControls() {
  const btn  = document.getElementById('btn-spin');
  const hint = document.getElementById('wheel-hint');
  let text, cls, disabled;

  if (getRemainingSlots().length === 0) {
    text = 'XI complet !'; disabled = true; cls = 'hint-done';
    if (hint) hint.textContent = '✅ XI complet — lancement de la simulation…';
  } else if (loading) {
    text = 'Chargement…'; disabled = true; cls = '';
    if (hint) hint.textContent = '⏳ Chargement des données…';
  } else if (spinning) {
    text = 'En cours…'; disabled = true; cls = 'hint-active';
    if (hint) hint.textContent = `🎯 La roue tourne pour le poste ${targetPosition}…`;
  } else if (currentEntry) {
    // Tirage affiché : bouton neutralisé — relance via le bouton "Relancer"
    text = `Choisis ton ${targetPosition}`; disabled = true; cls = 'hint-pick';
    if (hint) hint.textContent = `⭐ Choisis ton ${targetPosition} dans l'effectif`;
  } else if (targetPosition) {
    text = `Tourner pour ${targetPosition}`; disabled = false; cls = 'hint-active';
    if (hint) hint.textContent = `🎯 ${targetPosition} sélectionné — lance la roue !`;
  } else {
    text = 'Choisis un poste'; disabled = true; cls = '';
    if (hint) hint.textContent = '📍 Clique sur un poste du terrain pour lancer la roue';
  }

  if (btn) { btn.textContent = text; btn.disabled = disabled; }
  if (hint) { hint.className = 'pitch-hint' + (cls ? ' ' + cls : ''); }
}

function ratingToColor(r) { return r >= 85 ? 'var(--gold-light)' : r >= 78 ? 'var(--text)' : 'var(--text-muted)'; }
function truncate(str, len) { return str.length > len ? str.slice(0, len) + '…' : str; }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
