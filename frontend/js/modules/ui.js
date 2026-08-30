// ui.js — STEP 7: screen switching, toast, full results screen
import { saveSession } from './database.js';
import { getUser } from './auth.js';
import { buildResultsAuthCard } from './auth-ui.js';
import { showToast } from './toast.js';

// ─── Screen router ────────────────────────────────────────
export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

// ─── Results screen ───────────────────────────────────────
export function showResults(result, state) {
  const container = document.getElementById('results-container');
  container.innerHTML = '';

  // 1 — Headline
  container.appendChild(buildHeadline(result));

  // 2 — W/D/L blocks
  container.appendChild(buildWDL(result));

  // 3 — League position + points
  container.appendChild(buildPositionBadge(result));

  // 4 — Season stats
  container.appendChild(buildSectionTitle('Statistiques de la saison'));
  container.appendChild(buildStatGrid(result));

  // 5 — Top scorer
  container.appendChild(buildSectionTitle('Meilleur Buteur'));
  container.appendChild(buildPlayerCard(result.topScorer.player, `${result.topScorer.goals} buts`, 'goal'));

  // 6 — Best player
  container.appendChild(buildSectionTitle('Meilleur Joueur'));
  container.appendChild(buildPlayerCard(result.bestPlayer.player, 'Joueur de la saison', 'star'));

  // 7 — XI recap
  container.appendChild(buildSectionTitle(`XI · ${result.formation}`));
  container.appendChild(buildXIRecap(result.xi));

  // 8 — Share button wiring
  wireShare(result, state);

  // 8bis — Carte compte : « revendique ta saison » (anonyme) ou
  //        confirmation d'enregistrement au pseudo (connecté).
  container.appendChild(buildResultsAuthCard());

  // 9 — Save session to Supabase (non-blocking)
  const me = getUser();
  saveSession({
    formation_id:     state.formation.id,
    selected_xi:      result.xi.map(p => ({
      player_id:  p.player.id,
      position:   p.position,
      season_id:  p.season_id,
    })),
    simulation_result: {
      tss:          result.tss,
      goalsFor:     result.goalsFor,
      goalsAgainst: result.goalsAgainst,
      topScorer:    result.topScorer.player.name,
      bestPlayer:   result.bestPlayer.player.name,
    },
    final_wins:     result.wins,
    final_draws:    result.draws,
    final_losses:   result.losses,
    final_position: result.position,
    achieved_30_0_0: result.achieved,
    // Colonnes « classement » (migration 002) — saveSession retombe
    // sur l'ancien format si elles n'existent pas encore côté base.
    tss:    Math.round(result.tss * 100) / 100,
    points: result.points,
  }, me ? me.id : null);

  // 10 — Celebration if 30-0-0
  if (result.achieved) triggerCelebration();
}

// ─── Headline block ───────────────────────────────────────
function buildHeadline(result) {
  const el = document.createElement('div');
  el.className = 'results-headline';

  if (result.achieved) {
    el.innerHTML = `
      <div class="perfect-badge">٣٠-٠-٠</div>
      <div class="results-perfect">DÉFI ACCOMPLI !</div>
      <p class="results-sub">Saison parfaite. 30 victoires. Aucune défaite.</p>
    `;
  } else {
    const emoji = result.wins >= 24 ? '🏆' : result.wins >= 18 ? '⚽' : '😤';
    el.innerHTML = `
      <div class="results-emoji">${emoji}</div>
      <div class="results-title">${result.wins >= 24 ? 'Belle saison !' : result.wins >= 18 ? 'Saison correcte' : 'Saison difficile'}</div>
      <p class="results-sub">TSS de l'équipe : <strong>${result.tss.toFixed(1)}</strong></p>
    `;
  }

  return el;
}

// ─── W / D / L blocks ────────────────────────────────────
function buildWDL(result) {
  const el = document.createElement('div');
  el.className = 'wdl-display';
  el.innerHTML = `
    <div class="wdl-block wins">
      <div class="wdl-val">${result.wins}</div>
      <div class="wdl-label">Victoires</div>
    </div>
    <div class="wdl-block draws">
      <div class="wdl-val">${result.draws}</div>
      <div class="wdl-label">Nuls</div>
    </div>
    <div class="wdl-block losses">
      <div class="wdl-val">${result.losses}</div>
      <div class="wdl-label">Défaites</div>
    </div>
  `;
  return el;
}

// ─── League position badge ────────────────────────────────
function buildPositionBadge(result) {
  const el  = document.createElement('div');
  el.className = 'position-badge-wrap';

  const pos     = result.position;
  const suffix  = pos === 1 ? 'er' : 'ème';
  const pts     = result.points;
  const color   = pos === 1 ? 'var(--gold)' : pos <= 4 ? 'var(--green-light)' : pos >= 15 ? 'var(--red)' : 'var(--text-muted)';

  el.innerHTML = `
    <div class="position-badge" style="border-color:${color}">
      <span class="pos-num" style="color:${color}">${pos}<sup>${suffix}</sup></span>
      <span class="pos-pts">${pts} pts</span>
    </div>
    <p class="pos-label">${positionLabel(pos)}</p>
  `;
  return el;
}

function positionLabel(pos) {
  if (pos === 1)  return 'Champion du Botola Pro 🏆';
  if (pos <= 4)   return 'Qualification continentale';
  if (pos <= 10)  return 'Milieu de tableau';
  if (pos <= 14)  return 'Lutte pour le maintien';
  return 'Relégué ⬇';
}

// ─── Season stats grid ────────────────────────────────────
function buildStatGrid(result) {
  const el = document.createElement('div');
  el.className = 'stat-grid';

  const rows = [
    ['Points',         `${result.points} pts`],
    ['Buts marqués',   result.goalsFor],
    ['Buts encaissés', result.goalsAgainst],
    ['Différence',     `${result.goalsFor - result.goalsAgainst >= 0 ? '+' : ''}${result.goalsFor - result.goalsAgainst}`],
    ['Force équipe (TSS)', result.tss.toFixed(1)],
  ];

  for (const [label, value] of rows) {
    const row = document.createElement('div');
    row.className = 'stat-card';
    row.innerHTML = `<span class="sc-label">${label}</span><span class="sc-value">${value}</span>`;
    el.appendChild(row);
  }

  return el;
}

// ─── Player highlight card ────────────────────────────────
function buildPlayerCard(player, subtitle, type) {
  const el = document.createElement('div');
  el.className = 'player-highlight-card';

  const icon = type === 'goal' ? '⚽' : '⭐';
  const ratingColor = player.overall_rating >= 85
    ? 'var(--gold-light)' : player.overall_rating >= 78
    ? 'var(--text)' : 'var(--text-muted)';

  el.innerHTML = `
    <div class="phc-icon">${icon}</div>
    <div class="phc-info">
      <div class="phc-name">${player.name}</div>
      <div class="phc-sub">${player.position} · ${subtitle}</div>
    </div>
    <div class="phc-rating" style="color:${ratingColor}">${player.overall_rating}</div>
  `;
  return el;
}

// ─── XI recap list ────────────────────────────────────────
function buildXIRecap(xi) {
  const el = document.createElement('div');
  el.className = 'xi-recap';

  const order = ['GK','CB','RB','LB','CDM','CM','CAM','RW','LW','ST'];
  const sorted = [...xi].sort((a, b) =>
    order.indexOf(a.position) - order.indexOf(b.position)
  );

  for (const pick of sorted) {
    const { player } = pick;
    const rColor = player.overall_rating >= 85
      ? 'var(--gold-light)' : player.overall_rating >= 78
      ? 'var(--text)' : 'var(--text-muted)';

    const row = document.createElement('div');
    row.className = 'recap-row';
    row.innerHTML = `
      <span class="recap-pos">${player.position}</span>
      <span class="recap-name">${player.name}</span>
      <span class="recap-team">${pick.team_name || ''}</span>
      <span class="recap-rating" style="color:${rColor}">${player.overall_rating}</span>
    `;
    el.appendChild(row);
  }

  return el;
}

// ─── Section title helper ─────────────────────────────────
function buildSectionTitle(text) {
  const el = document.createElement('div');
  el.className   = 'results-section-title';
  el.textContent = text;
  return el;
}

// ─── Share button ─────────────────────────────────────────
function wireShare(result, state) {
  const btn = document.getElementById('btn-share');
  if (!btn) return;

  const fresh = btn.cloneNode(true);
  btn.parentNode.replaceChild(fresh, btn);

  fresh.addEventListener('click', async () => {
    const text = buildShareText(result);

    // Partage natif (mobile) si dispo, sinon copie presse-papier
    if (navigator.share) {
      try {
        await navigator.share({ title: '30-0-0 | Le Défi Botola', text });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // utilisateur a annulé
        // sinon : fallback presse-papier
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Résultat copié — colle-le sur WhatsApp ✓');
    } catch {
      showToast('Copie impossible sur ce navigateur');
    }
  });
}

function buildShareText(result) {
  const xi = result.xi
    .map(p => `${p.player.name} (${p.player.overall_rating})`)
    .join(', ');
  // En production (hors localhost), ajouter le lien du jeu
  const host = location.hostname;
  const url = (host && host !== 'localhost' && !host.startsWith('127.'))
    ? `\n${location.origin}` : '';

  const headline = result.achieved
    ? '🏆 SAISON PARFAITE 30-0-0 !!'
    : `📊 ${result.wins}V – ${result.draws}N – ${result.losses}D · ${result.points} pts (${result.position}${result.position === 1 ? 'er' : 'ème'})`;

  return `🇲🇦 30-0-0 | Le Défi Botola
${headline}
💪 Force d'équipe : ${result.tss.toFixed(1)}
⚽ Mon XI : ${xi}
🎯 Buteur : ${result.topScorer.player.name} (${result.topScorer.goals} buts)
Et toi, tu survivrais à une saison de Botola ?${url}`;
}

// ─── 30-0-0 celebration animation ─────────────────────────
function triggerCelebration() {
  // Zellige tile burst — pure CSS/DOM, no library needed
  const overlay = document.createElement('div');
  overlay.className = 'celebration-overlay';
  document.body.appendChild(overlay);

  // Spawn particles
  const PARTICLES = 48;
  for (let i = 0; i < PARTICLES; i++) {
    const p = document.createElement('div');
    p.className = 'cel-particle';

    const x    = rand(-50, 150);  // % across screen
    const size = rand(8, 22);
    const dur  = rand(900, 1800);
    const del  = rand(0, 600);
    const col  = PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)];

    p.style.cssText = `
      left: ${x}vw;
      width: ${size}px;
      height: ${size}px;
      background: ${col};
      animation-duration: ${dur}ms;
      animation-delay: ${del}ms;
    `;

    overlay.appendChild(p);
  }

  // Gold flash on results container
  const rc = document.getElementById('results-container');
  rc.classList.add('celebration-flash');

  // Remove overlay after animation
  setTimeout(() => {
    overlay.remove();
    rc.classList.remove('celebration-flash');
  }, 3000);
}

const PARTICLE_COLORS = [
  'var(--gold)', 'var(--gold-light)', 'var(--red)',
  'var(--green-light)', '#fff', 'var(--green)',
];

function rand(min = 0, max = 1) {
  return Math.random() * (max - min) + min;
}