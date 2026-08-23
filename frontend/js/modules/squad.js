// squad.js — STEP 5: XI preview screen with pitch + player roster recap
import { state } from '../main.js';

// ─── Position row order (attack → GK, top to bottom on screen) ───
// Au sein de chaque ligne : gauche → droite (LB | CB… | RB, LW | ST | RW)
const ROW_ORDER = [
  ['LW', 'ST', 'RW'],
  ['CAM'],
  ['CM', 'CDM'],
  ['LB', 'CB', 'RB'],
  ['GK'],
];

// ─── Entry point ──────────────────────────────────────────
export function initXIScreen(onComplete) {
  renderPitch();
  renderRoster();
  updateXIHeader();

  const btn   = document.getElementById('btn-simulate');
  const fresh = btn.cloneNode(true);
  btn.parentNode.replaceChild(fresh, btn);
  fresh.addEventListener('click', () => onComplete());
}

// ─── Render pitch ─────────────────────────────────────────
export function renderPitch() {
  const container = document.getElementById('pitch-display');
  if (!container || !state.formation) return;

  const { slots } = state.formation;
  const byPos     = buildByPosition();

  container.innerHTML = '';

  for (const rowPositions of ROW_ORDER) {
    const cells = [];

    for (const pos of rowPositions) {
      if (!slots[pos]) continue;
      const players = byPos[pos] || [];
      for (let i = 0; i < slots[pos]; i++) {
        cells.push({ pos, player: players[i] || null });
      }
    }

    if (cells.length === 0) continue;

    const row = document.createElement('div');
    row.className = 'pitch-row';

    for (const { pos, player } of cells) {
      const slot = document.createElement('div');
      slot.className = 'pitch-slot' + (player ? '' : ' pitch-slot-empty');

      if (player) {
        const rColor = ratingColor(player.overall_rating);
        slot.innerHTML = `
          <div class="slot-pos">${pos}</div>
          <div class="slot-name">${lastName(player.name)}</div>
          <div class="slot-rating" style="color:${rColor}">${player.overall_rating}</div>
        `;
      } else {
        slot.innerHTML = `
          <div class="slot-pos">${pos}</div>
          <div class="slot-name slot-empty-label">—</div>
        `;
      }

      row.appendChild(slot);
    }

    container.appendChild(row);
  }

  // TSS bar below pitch
  renderTSSBar(container);
}

// ─── TSS preview bar ──────────────────────────────────────
function renderTSSBar(container) {
  if (state.xi.length < getTotalSlots()) return;

  const tss = computePreviewTSS();
  const pct = Math.round(((tss - 60) / (92 - 60)) * 100);

  const bar = document.createElement('div');
  bar.className = 'tss-bar-wrap';
  bar.innerHTML = `
    <div class="tss-bar-label">
      <span>Force de l'équipe</span>
      <span class="tss-val">${tss.toFixed(1)}</span>
    </div>
    <div class="tss-bar-track">
      <div class="tss-bar-fill" style="width:${Math.min(100, Math.max(0, pct))}%"></div>
    </div>
  `;
  container.appendChild(bar);
}

// ─── Roster list below pitch ──────────────────────────────
function renderRoster() {
  let roster = document.getElementById('xi-roster');
  if (!roster) {
    roster = document.createElement('div');
    roster.id        = 'xi-roster';
    roster.className = 'xi-roster';

    const xiScreen = document.getElementById('screen-xi');
    const btnSim   = document.getElementById('btn-simulate');
    xiScreen.insertBefore(roster, btnSim);
  }

  roster.innerHTML = '';

  // Group by team for visual variety
  const byTeam = {};
  for (const pick of state.xi) {
    const key = pick.team_name || 'Inconnu';
    if (!byTeam[key]) byTeam[key] = [];
    byTeam[key].push(pick);
  }

  for (const [teamName, picks] of Object.entries(byTeam)) {
    const section = document.createElement('div');
    section.className = 'roster-section';

    section.innerHTML = `<div class="roster-team-label">${teamName}</div>`;

    for (const pick of picks) {
      const { player } = pick;
      const row = document.createElement('div');
      row.className = 'roster-row';
      row.innerHTML = `
        <span class="roster-pos-pill">${player.position}</span>
        <span class="roster-name">${player.name}</span>
        <span class="roster-rating" style="color:${ratingColor(player.overall_rating)}">${player.overall_rating}</span>
      `;
      section.appendChild(row);
    }

    roster.appendChild(section);
  }
}

// ─── Header subtitle ──────────────────────────────────────
function updateXIHeader() {
  const header = document.querySelector('#screen-xi .screen-header');
  if (!header) return;

  let sub = header.querySelector('.xi-sub');
  if (!sub) {
    sub = document.createElement('p');
    sub.className = 'xi-sub';
    header.appendChild(sub);
  }

  const total  = getTotalSlots();
  const filled = state.xi.length;
  const avgRating = filled
    ? Math.round(state.xi.reduce((s, p) => s + p.player.overall_rating, 0) / filled)
    : 0;

  sub.textContent = `${state.formation.name} · ${filled}/${total} joueurs · Moyenne ${avgRating}`;
}

// ─── Helpers ──────────────────────────────────────────────
function buildByPosition() {
  const byPos = {};
  for (const pick of state.xi) {
    if (!byPos[pick.position]) byPos[pick.position] = [];
    byPos[pick.position].push(pick.player);
  }
  return byPos;
}

function getTotalSlots() {
  if (!state.formation?.slots) return 11;
  return Object.values(state.formation.slots).reduce((a, b) => a + b, 0);
}

function computePreviewTSS() {
  const weights = {
    GK:0.12, CB:0.10, RB:0.06, LB:0.06,
    CDM:0.10, CM:0.08, CAM:0.08,
    RW:0.10, LW:0.10, ST:0.20,
  };
  // Même normalisation que simulation.js (sinon TSS déflaté selon la formation)
  const perSlot = Object.fromEntries(
    Object.entries(state.formation.slots).map(([pos, count]) => [pos, (weights[pos] || 0.08) / count])
  );
  const weightSum = Object.entries(state.formation.slots)
    .reduce((s, [pos, count]) => s + (weights[pos] || 0.08), 0);
  return state.xi.reduce((sum, pick) => {
    return sum + pick.player.overall_rating * (perSlot[pick.position] || 0.08);
  }, 0) / weightSum;
}

function lastName(name) {
  const parts = name.trim().split(' ');
  return parts.length === 1 ? parts[0] : parts[parts.length - 1];
}

function ratingColor(r) {
  if (r >= 85) return 'var(--gold-light)';
  if (r >= 78) return 'var(--text)';
  return 'var(--text-muted)';
}