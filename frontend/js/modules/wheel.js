// wheel.js — STEP 4 + live draft pitch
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
let onDoneCallback  = null;
 
const MAX_CLUB_APPEARANCES = 2;
const DRUM_DURATION_MS     = 1400;
const DRUM_TICK_MS         = 80;
const PITCH_W = 400, PITCH_H = 520;
 
// ─── Position Y coordinates on the SVG pitch ─────────────
// y=0 = top (attack), y=520 = bottom (GK)
const ROW_Y = {
  GK:  460, CB:  370, RB:  370, LB:  370,
  CDM: 295, CM:  270, CAM: 195,
  RW:  185, LW:  185, ST:   95,
};
 
// Ordre horizontal naturel (gauche → droite) pour chaque ligne du terrain
const X_RANK = { LB: 0, CB: 1, RB: 2, CDM: 1, CM: 1, CAM: 1, LW: 0, ST: 1, RW: 2 };

// ─── Draw live pitch SVG ──────────────────────────────────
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
 
    // Circle
    const fill   = filled ? (isGK ? '#C1272D' : '#F5F0E8') : 'rgba(255,255,255,0.12)';
    const stroke = filled ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.3)';
    html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
 
    if (filled) {
      // Rating badge
      const ratingCol = pick.player.overall_rating >= 85 ? '#D4A017'
                      : pick.player.overall_rating >= 78 ? '#0A8A48'
                      : '#555';
      html += `<circle cx="${cx+16}" cy="${cy-16}" r="12" fill="${ratingCol}" stroke="#0A0F0D" stroke-width="1.5"/>`;
      html += `<text x="${cx+16}" y="${cy-12}" text-anchor="middle" fill="#fff" font-size="11" font-weight="800" font-family="system-ui">${pick.player.overall_rating}</text>`;
      // Player last name
      const name = lastName(pick.player.name);
      html += `<text x="${cx}" y="${cy+5}" text-anchor="middle" fill="#0A0F0D" font-size="12" font-weight="700" font-family="system-ui">${name.substring(0,8)}</text>`;
    } else {
      // Empty: dashed ring + position label
      html += `<circle cx="${cx}" cy="${cy}" r="${r+7}" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5" stroke-dasharray="4,4"/>`;
      html += `<text x="${cx}" y="${cy+5}" text-anchor="middle" fill="rgba(255,255,255,0.45)" font-size="11" font-weight="700" font-family="system-ui">${pos}</text>`;
    }
 
    // Position label below dot
    html += `<text x="${cx}" y="${cy+r+14}" text-anchor="middle" fill="rgba(255,255,255,0.5)" font-size="10" font-family="system-ui">${pos}</text>`;
  }
 
  svg.innerHTML = html;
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
 
  // Draw empty pitch immediately
  drawLivePitch();
  updateProgress();
  renderDrum();
 
  const btnSpin = document.getElementById('btn-spin');
  const fresh   = btnSpin.cloneNode(true);
  btnSpin.parentNode.replaceChild(fresh, btnSpin);
  fresh.addEventListener('click', () => { if (!spinning) handleSpin(); });
 
  if (allEntries.length === 0) {
    setSpinState('loading');
    try {
      allEntries = await fetchWheelEntries();
    } catch (e) {
      console.error(e);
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
          <button id="btn-spin" class="btn-primary btn-spin">Tourner</button>`;
        initWheelScreen(onDoneCallback);
      });
      return;
    }
  }
 
  setSpinState('idle');
}
 
// ─── Spin handler ─────────────────────────────────────────
async function handleSpin() {
  const remaining = getRemainingSlots();
  if (remaining.length === 0) return;
 
  const pool = buildPool();
  if (pool.length === 0) {
    showToast('Toutes les entrées sont épuisées — reset des apparences.');
    clubAppearances = {};
    return;
  }
 
  spinning = true;
  setSpinState('spinning');
  document.getElementById('squad-display').classList.add('hidden');
 
  const winner = weightedRandom(pool);
  await animateDrum(pool, winner);
 
  currentEntry = winner;
  const season = winner.seasons;
  const team   = season.teams;
  clubAppearances[team.id] = (clubAppearances[team.id] || 0) + 1;

  renderSeasonCard(team, season);
  await loadSquad(winner);
}

// Charge l'effectif du tirage (avec cache), puis l'affiche.
// En cas d'échec réseau : bouton Réessayer pour le MÊME tirage.
async function loadSquad(winner) {
  const season = winner.seasons;
  const team   = season.teams;
  const squadDisplay = document.getElementById('squad-display');

  if (!squadCache[season.id]) {
    setSpinState('loading');
    try {
      squadCache[season.id] = await fetchPlayersBySeason(season.id);
    } catch (e) {
      console.error(e);
      spinning = false;
      squadDisplay.classList.remove('hidden');
      squadDisplay.innerHTML = `
        <div class="retry-wrap">
          <div class="retry-icon">📡</div>
          <div class="retry-msg">Impossible de charger l'effectif de ${season.label}.</div>
          <button class="btn-retry">↻ Réessayer</button>
        </div>`;
      squadDisplay.querySelector('.btn-retry').addEventListener('click', () => {
        squadDisplay.classList.add('hidden');
        // Restaurer la structure attendue par renderSquad avant de recharger
        squadDisplay.innerHTML = `
          <h3 id="squad-title" class="squad-title"></h3>
          <div id="positions-needed" class="positions-needed"></div>
          <div id="player-list" class="player-list"></div>`;
        spinning = true;
        loadSquad(winner);
      });
      setSpinState('idle');
      return;
    }
  }

  currentSquad = squadCache[season.id];
  const available = getAvailablePlayers(currentSquad);

  if (available.length === 0) {
    showToast(`Aucun joueur disponible dans ${season.label} — relance…`);
    spinning = false;
    setSpinState('idle');
    setTimeout(handleSpin, 900);
    return;
  }

  renderSquad(team, season, currentSquad);
  spinning = false;
  setSpinState('idle');
}
 
// ─── Build eligible pool ──────────────────────────────────
function buildPool() {
  return allEntries.filter(e => {
    const clubId = e.seasons?.teams?.id;
    return (clubAppearances[clubId] || 0) < MAX_CLUB_APPEARANCES;
  });
}
 
// ─── Weighted random ──────────────────────────────────────
function weightedRandom(entries) {
  const total = entries.reduce((s, e) => s + e.pool_weight, 0);
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.pool_weight;
    if (r <= 0) return e;
  }
  return entries[entries.length - 1];
}
 
// ─── Drum animation ───────────────────────────────────────
async function animateDrum(pool, winner) {
  return new Promise(resolve => {
    const drum = document.getElementById('drum-reel');
    if (!drum) { resolve(); return; }
    const labels  = pool.map(e => e.seasons.teams.short_name);
    let elapsed = 0, tick = 0;
    const interval = setInterval(() => {
      elapsed += DRUM_TICK_MS;
      const progress   = elapsed / DRUM_DURATION_MS;
      const slowFactor = progress > 0.7 ? 1 + Math.floor((progress - 0.7) / 0.05) : 1;
      if (tick % slowFactor === 0) {
        drum.textContent = labels[Math.floor(Math.random() * labels.length)];
        drum.style.color = 'var(--gold)';
      }
      tick++;
      if (elapsed >= DRUM_DURATION_MS) {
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
  if (document.getElementById('drum-reel')) return;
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
 
// ─── Squad list ───────────────────────────────────────────
function renderSquad(team, season, players) {
  const remaining  = getRemainingSlots();
  const neededSet  = new Set(remaining);
  document.getElementById('squad-title').textContent = `${season.label} — Choisis un joueur`;
  const posNeeded = document.getElementById('positions-needed');
  posNeeded.innerHTML = '';
  for (const pos of [...new Set(remaining)]) {
    const b = document.createElement('span');
    b.className = 'pos-badge'; b.textContent = pos;
    posNeeded.appendChild(b);
  }
  const playerList = document.getElementById('player-list');
  playerList.innerHTML = '';
  for (const player of players) {
    // Verrou global par personne : un nom déjà drafté dans UNE saison
    // ne peut plus l'être dans une autre (ex. Naybet 92/93 puis 97/98)
    const isUsed = state.usedPlayerIds.has(player.id)
                || state.usedPlayerNames.has(normName(player.name));
    const isWrongPos = !neededSet.has(player.position);
    const card = document.createElement('div');
    card.className = 'player-card' +
      (isUsed ? ' used' : (!isUsed && isWrongPos ? ' wrong-pos' : ''));
    card.innerHTML = `
      <div class="player-info">
        <span class="player-name">${escapeHtml(player.name)}</span>
        <span class="player-pos-label">
          <span class="pos-pill">${escapeHtml(player.position)}</span>
          ${player.notes ? escapeHtml(truncate(player.notes, 42)) : ''}
        </span>
      </div>
      <span class="player-rating" style="color:${ratingToColor(player.overall_rating)}">${player.overall_rating}</span>
    `;
    if (!isUsed && !isWrongPos) card.addEventListener('click', () => handlePlayerPick(player));
    playerList.appendChild(card);
  }
  document.getElementById('squad-display').classList.remove('hidden');
}
 
// ─── Player pick ──────────────────────────────────────────
function handlePlayerPick(player) {
  state.xi.push({
    player,
    position:  player.position,
    season_id: currentEntry.seasons.id,
    team_name: currentEntry.seasons.teams.name,
  });
  state.usedPlayerIds.add(player.id);
  state.usedPlayerNames.add(normName(player.name));
 
  // Update live pitch immediately
  drawLivePitch();
  updateProgress();
 
  const remaining = getRemainingSlots();
 
  if (remaining.length === 0) {
    document.getElementById('squad-display').classList.add('hidden');
    document.getElementById('season-card').classList.add('hidden');
    document.getElementById('btn-spin').classList.add('hidden');
    const drumWrap = document.querySelector('.drum-wrap');
    if (drumWrap) drumWrap.classList.add('hidden');
    showToast('XI complet ! Prêt pour la simulation.');
    setTimeout(() => onDoneCallback(), 900);
    return;
  }
 
  showToast(`${player.name} (${player.position}) ajouté · ${remaining.length} poste${remaining.length > 1 ? 's' : ''} restant${remaining.length > 1 ? 's' : ''}`);
  document.getElementById('squad-display').classList.add('hidden');
  document.getElementById('season-card').classList.add('hidden');
}
 
// ─── Helpers ──────────────────────────────────────────────
function getRemainingSlots() {
  const slots = { ...state.formation.slots };
  for (const pick of state.xi) if (slots[pick.position] !== undefined) slots[pick.position]--;
  const out = [];
  for (const [pos, count] of Object.entries(slots)) for (let i = 0; i < count; i++) out.push(pos);
  return out;
}
function getAvailablePlayers(players) {
  const needed = new Set(getRemainingSlots());
  return players.filter(p =>
    !state.usedPlayerIds.has(p.id) &&
    !state.usedPlayerNames.has(normName(p.name)) &&
    needed.has(p.position)
  );
}
function normName(name) { return name.trim().toLowerCase(); }
function updateProgress() {
  const total  = Object.values(state.formation?.slots || {}).reduce((a, b) => a + b, 0);
  const filled = state.xi.length;
  const el     = document.getElementById('wheel-progress');
  if (el) el.innerHTML = `<span>${filled} / ${total}</span> ` +
    Array.from({ length: total }, (_, i) => `<span class="pip ${i < filled ? 'pip-filled' : ''}"></span>`).join('');
}
function setSpinState(s) {
  const btn = document.getElementById('btn-spin');
  if (!btn) return;
  const map = { idle:{disabled:false,text:'Tourner'}, spinning:{disabled:true,text:'En cours…'}, loading:{disabled:true,text:'Chargement…'} };
  const v = map[s] || map.idle;
  btn.disabled = v.disabled; btn.textContent = v.text;
}
function ratingToColor(r) { return r >= 85 ? 'var(--gold-light)' : r >= 78 ? 'var(--text)' : 'var(--text-muted)'; }
function truncate(str, len) { return str.length > len ? str.slice(0, len) + '…' : str; }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
