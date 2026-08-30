// simulation.js — STEP 6: TSS, 30-match engine, scoring, top scorer, best player

const TOTAL_MATCHES = 30;

// ─── Difficulty tuning ────────────────────────────────────
// Calibrated by Monte Carlo (60k seasons per data point) against the TSS a
// real draft actually produces. Measured over 6k simulated drafts: with best
// play the median XI is TSS ~80, p90 ~82, and even a perfect draft tops out
// near 86. The old calibration quoted "TSS 90 → 11%", a score nobody can
// reach — at the TSS people actually get, 30-0-0 won ~0.00% of the time.
//
// Also note the two ceilings: P_WIN_CAP used to be 0.96 (0.96^30 = 29%, so a
// flawless XI could never beat ~29%) and P_DRAW_FLOOR 0.03 (0.97^30 = 40%,
// capping any team's odds of avoiding a draw). Both raised/lowered.
//
// Current curve — opponents 61–75, +0–4 after matchday 24:
//   TSS 78 (weak)   →  3%      TSS 82 (good)  → 20%   ← "1 win in 5"
//   TSS 80 (median) → 10%      TSS 86 (elite) → 36%
const OPPONENT_MIN      = 61;
const OPPONENT_SPREAD   = 14;
const LATE_SEASON_BONUS = 4;
const SIGMOID_K         = 0.30;
const P_WIN_CAP         = 0.99;
const P_DRAW_FLOOR      = 0.02;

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
    // Adversaires 61–75, fin de saison plus dure (+0–4). Voir le bloc de
    // calibration en haut de fichier pour la courbe de difficulté mesurée.
    const opponentBase = OPPONENT_MIN + rand() * OPPONENT_SPREAD;
    const lateBonus    = i > 24 ? rand() * LATE_SEASON_BONUS : 0;
    const opp          = opponentBase + lateBonus;

    const { result, goalsFor, goalsAgainst } = simulateMatch(tss, opp, i);

    matches.push({ matchNum: i, result, goalsFor, goalsAgainst, oppStrength: opp });
  }

  return matches;
}

// ─── 3. Simulate single match ─────────────────────────────
function simulateMatch(tss, oppStrength) {
  const delta = tss - oppStrength;

  let pWin  = sigmoid(delta, SIGMOID_K);
  let pLoss = sigmoid(-delta, SIGMOID_K);
  let pDraw = clamp(1 - pWin - pLoss, P_DRAW_FLOOR, 0.38);

  pWin  = clamp(pWin,  0.05, P_WIN_CAP);
  pLoss = clamp(pLoss, 0.01, 0.80);
  pDraw = clamp(1 - pWin - pLoss, P_DRAW_FLOOR, 0.38);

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
