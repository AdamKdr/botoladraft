// simulation.js — STEP 6: TSS, 30-match engine, scoring, top scorer, best player

const TOTAL_MATCHES = 30;

// ─── Positional weights for TSS ───────────────────────────
const POS_WEIGHTS = {
  GK:  0.12,
  CB:  0.10,
  RB:  0.06,
  LB:  0.06,
  CDM: 0.10,
  CM:  0.08,
  CAM: 0.08,
  RW:  0.10,
  LW:  0.10,
  ST:  0.20,
};

// Goal probability weights by position (for top scorer calc)
const GOAL_WEIGHTS = {
  ST:  0.40,
  CAM: 0.15,
  RW:  0.12,
  LW:  0.12,
  CM:  0.08,
  CDM: 0.03,
  CB:  0.03,
  RB:  0.03,
  LB:  0.02,
  GK:  0.01,
  // remainder float is fine — we normalise below
};

// ─── Entry point ──────────────────────────────────────────
export function runSimulation(gameState, onComplete) {
  const tss     = computeTSS(gameState.xi, gameState.formation);
  const matches = simulateSeason(tss);
  const stats   = computeSeasonStats(matches, gameState.xi);

  const result = {
    tss,
    matches,                         // [{matchNum, result, goalsFor, goalsAgainst}]
    wins:   stats.wins,
    draws:  stats.draws,
    losses: stats.losses,
    points: stats.wins * 3 + stats.draws,
    position: estimateLeaguePosition(stats.wins, stats.draws, stats.losses),
    achieved: stats.wins === 30 && stats.draws === 0 && stats.losses === 0,
    topScorer:   stats.topScorer,    // { player, goals }
    bestPlayer:  stats.bestPlayer,   // { player, score }
    goalsFor:    stats.goalsFor,
    goalsAgainst: stats.goalsAgainst,
    formation:   gameState.formation.name,
    xi:          gameState.xi,
  };

  // Stream match rows into the feed with staggered delay
  streamMatches(matches, () => onComplete(result));
}

// ─── 1. Compute Team Strength Score ───────────────────────
export function computeTSS(xi, formation) {
  const slots = formation.slots;

  // Poids par slot : poids du poste ÷ nombre de joueurs à ce poste.
  // On normalise par la somme réelle des poids utilisés, sinon les
  // formations sans certains postes (3-5-2 sans RB/LB/CAM…) déflatent
  // le TSS de 8 à 20 % (somme < 1).
  const perSlot = {};
  let weightSum = 0;
  for (const [pos, count] of Object.entries(slots)) {
    perSlot[pos] = (POS_WEIGHTS[pos] ?? 0.08) / count;
    weightSum += perSlot[pos] * count;
  }

  // Score de base : moyenne pondérée des notes
  let base = 0;
  for (const pick of xi) {
    base += pick.player.overall_rating * (perSlot[pick.position] ?? 0.08);
  }
  base /= weightSum;

  // Positional balance penalty: penalise if any player is extremely weak for key spot
  const gkRating  = xi.find(p => p.position === 'GK')?.player.overall_rating ?? 70;
  const stRatings = xi.filter(p => p.position === 'ST').map(p => p.player.overall_rating);
  const minST     = stRatings.length ? Math.min(...stRatings) : 70;

  let penalty = 0;
  if (gkRating < 65) penalty += 0.015;      // weak GK hurts
  if (minST    < 65) penalty += 0.010;      // weak ST hurts

  return base * (1 - penalty);
}

// ─── 2. Simulate 30 matches ───────────────────────────────
function simulateSeason(tss) {
  const matches = [];

  for (let i = 1; i <= TOTAL_MATCHES; i++) {
    // Calibré (MC 40k saisons) : adversaires 68–84, fin de saison plus dure (+0–5).
    // Grandes équipes plus rares : TSS 90 → ~11% de 30-0-0 · TSS 85 → ~0,6% · TSS 80 → ~0%
    const opponentBase = 68 + rand() * 16;
    const lateBonus    = i > 24 ? rand() * 5 : 0;
    const opp          = opponentBase + lateBonus;

    const { result, goalsFor, goalsAgainst } = simulateMatch(tss, opp, i);

    matches.push({ matchNum: i, result, goalsFor, goalsAgainst, oppStrength: opp });
  }

  return matches;
}

// ─── 3. Simulate single match ─────────────────────────────
function simulateMatch(tss, oppStrength) {
  const delta = tss - oppStrength;

  // Sigmoid k=0.30 (recalibrée avec le nouvel éventail d'adversaires)
  let pWin  = sigmoid(delta, 0.30);
  let pLoss = sigmoid(-delta, 0.30);
  let pDraw = clamp(1 - pWin - pLoss, 0.03, 0.38);

  pWin  = clamp(pWin,  0.05, 0.96);
  pLoss = clamp(pLoss, 0.01, 0.80);
  pDraw = clamp(1 - pWin - pLoss, 0.03, 0.38);

  const total = pWin + pDraw + pLoss;
  pWin  /= total;
  pDraw /= total;
  pLoss /= total;

  const roll = rand();
  let result;
  if      (roll < pLoss)         result = 'L';
  else if (roll < pLoss + pDraw) result = 'D';
  else                            result = 'W';

  const { goalsFor, goalsAgainst } = generateScore(result, tss, oppStrength);
  return { result, goalsFor, goalsAgainst };
}

// ─── 4. Generate scoreline ────────────────────────────────
function generateScore(result, tss, opp) {
  // Goals for: based on TSS relative to league average (~68)
  const attackStrength = clamp((tss - 60) / 30, 0, 1);
  const defenceStrength = clamp((opp - 60) / 30, 0, 1);

  let goalsFor, goalsAgainst;

  if (result === 'W') {
    goalsFor     = weightedGoals([1, 2, 3, 4], [0.20, 0.42, 0.28, 0.10], attackStrength);
    goalsAgainst = weightedGoals([0, 1, 2],    [0.55, 0.35, 0.10], defenceStrength);
    if (goalsFor <= goalsAgainst) goalsFor = goalsAgainst + 1;
  } else if (result === 'D') {
    const base   = weightedGoals([0, 1, 2], [0.35, 0.45, 0.20]);
    goalsFor     = base;
    goalsAgainst = base;
  } else {
    goalsAgainst = weightedGoals([1, 2, 3], [0.38, 0.42, 0.20], defenceStrength);
    goalsFor     = weightedGoals([0, 1],    [0.60, 0.40], attackStrength);
    if (goalsFor >= goalsAgainst) goalsFor = Math.max(0, goalsAgainst - 1);
  }

  return { goalsFor, goalsAgainst };
}

// ─── 5. Compute season stats ──────────────────────────────
function computeSeasonStats(matches, xi) {
  let wins = 0, draws = 0, losses = 0, goalsFor = 0, goalsAgainst = 0;

  for (const m of matches) {
    if (m.result === 'W') wins++;
    else if (m.result === 'D') draws++;
    else losses++;
    goalsFor     += m.goalsFor;
    goalsAgainst += m.goalsAgainst;
  }

  // Distribute goals to players
  const goalTally   = {};   // playerId → goals
  const scoreTally  = {};   // playerId → performance score

  for (const pick of xi) {
    goalTally[pick.player.id]  = 0;
    scoreTally[pick.player.id] = 0;
  }

  // Normalised goal weight per position
  const totalGW = xi.reduce((s, p) => s + (GOAL_WEIGHTS[p.position] ?? 0.04), 0);

  for (const m of matches) {
    if (m.goalsFor === 0) continue;

    // Distribute each goal to a player based on position weight
    for (let g = 0; g < m.goalsFor; g++) {
      const scorer = weightedPickPlayer(xi, GOAL_WEIGHTS, totalGW);
      goalTally[scorer.player.id]++;
    }
  }

  // Performance score: goals + weighted overall + random form factor per match
  for (const pick of xi) {
    const goals      = goalTally[pick.player.id];
    const formFactor = rand() * 15;  // 0–15 random form variance across season
    scoreTally[pick.player.id] =
      goals * 3 +
      pick.player.overall_rating * 0.5 +
      formFactor;
  }

  // Top scorer
  const topScorerEntry = xi.reduce((best, pick) =>
    goalTally[pick.player.id] > goalTally[best.player.id] ? pick : best
  , xi[0]);

  // Best player
  const bestPlayerEntry = xi.reduce((best, pick) =>
    scoreTally[pick.player.id] > scoreTally[best.player.id] ? pick : best
  , xi[0]);

  return {
    wins, draws, losses, goalsFor, goalsAgainst,
    topScorer:  { player: topScorerEntry.player, goals: goalTally[topScorerEntry.player.id] },
    bestPlayer: { player: bestPlayerEntry.player, score: scoreTally[bestPlayerEntry.player.id] },
  };
}

// ─── 6. Estimate league position ──────────────────────────
function estimateLeaguePosition(wins, draws, losses) {
  const pts = wins * 3 + draws;
  // Rough Botola Pro benchmarks (16 teams, 30 matches):
  // Champion: 70+ pts, Top 4: 58+, Mid-table: 40–55, Relegation: <30
  if (pts >= 82) return 1;
  if (pts >= 72) return 2;
  if (pts >= 62) return 3;
  if (pts >= 55) return 4;
  if (pts >= 48) return Math.floor(rand() * 2) + 5;   // 5–6
  if (pts >= 40) return Math.floor(rand() * 4) + 7;   // 7–10
  if (pts >= 30) return Math.floor(rand() * 4) + 11;  // 11–14
  return Math.floor(rand() * 2) + 15;                 // 15–16 (relegation)
}

// ─── 7. Stream match rows to DOM ──────────────────────────
let _streamTimer  = null;
let _streamState  = null;   // { matches, idx, feed, onDone }

function streamMatches(matches, onDone) {
  const feed = document.getElementById('match-feed');
  feed.innerHTML = '';

  const BATCH       = 5;    // reveal N rows at a time
  const BATCH_DELAY = 380;  // ms between batches

  _streamState = { matches, idx: 0, feed, onDone };

  // Bouton "Voir le résultat" pour les impatients
  const skipBtn = document.getElementById('btn-skip-sim');
  if (skipBtn) {
    skipBtn.style.display = 'block';
    const fresh = skipBtn.cloneNode(true);
    skipBtn.parentNode.replaceChild(fresh, skipBtn);
    fresh.addEventListener('click', skipSimulation);
  }

  function renderBatch() {
    const { matches, feed } = _streamState;
    const end = Math.min(_streamState.idx + BATCH, matches.length);
    for (let i = _streamState.idx; i < end; i++) {
      feed.appendChild(buildMatchRow(matches[i]));
    }

    // Auto-scroll to bottom
    feed.scrollTop = feed.scrollHeight;
    _streamState.idx = end;

    if (_streamState.idx < matches.length) {
      _streamTimer = setTimeout(renderBatch, BATCH_DELAY);
    } else {
      finishStreaming();
    }
  }

  renderBatch();
}

function skipSimulation() {
  if (!_streamState) return;
  clearTimeout(_streamTimer);
  const { matches, feed } = _streamState;
  for (let i = _streamState.idx; i < matches.length; i++) {
    feed.appendChild(buildMatchRow(matches[i]));
  }
  feed.scrollTop = feed.scrollHeight;
  _streamState.idx = matches.length;
  finishStreaming();
}

function finishStreaming() {
  const skipBtn = document.getElementById('btn-skip-sim');
  if (skipBtn) skipBtn.style.display = 'none';
  const onDone = _streamState.onDone;
  _streamState = null;
  // All matches rendered — wait a beat then fire callback
  setTimeout(onDone, 600);
}

function buildMatchRow(m) {
  const row = document.createElement('div');
  row.className = `match-row ${m.result === 'W' ? 'win' : m.result === 'D' ? 'draw' : 'loss'}`;

  const label  = m.result === 'W' ? 'V' : m.result === 'D' ? 'N' : 'D';
  const oppStr = Math.round(m.oppStrength);

  row.innerHTML = `
    <span class="match-num">J${m.matchNum}</span>
    <span class="match-result ${m.result === 'W' ? 'win' : m.result === 'D' ? 'draw' : 'loss'}">${label}</span>
    <span class="match-score">${m.goalsFor} – ${m.goalsAgainst}</span>
    <span class="match-opp">Adv. ${oppStr}</span>
  `;
  return row;
}

// ─── Math helpers ─────────────────────────────────────────
function rand()            { return Math.random(); }
function clamp(v, lo, hi)  { return Math.max(lo, Math.min(hi, v)); }

function sigmoid(x, k) {
  return 1 / (1 + Math.exp(-k * x));
}

function weightedGoals(values, weights, strengthBias = 0) {
  // strengthBias nudges probabilities toward higher values slightly
  const adjusted = weights.map((w, i) => w + strengthBias * 0.05 * i);
  const total    = adjusted.reduce((a, b) => a + b, 0);
  let   roll     = rand() * total;
  for (let i = 0; i < values.length; i++) {
    roll -= adjusted[i];
    if (roll <= 0) return values[i];
  }
  return values[values.length - 1];
}

function weightedPickPlayer(xi, weights, totalWeight) {
  let roll = rand() * totalWeight;
  for (const pick of xi) {
    roll -= (weights[pick.position] ?? 0.04);
    if (roll <= 0) return pick;
  }
  return xi[xi.length - 1];
}
