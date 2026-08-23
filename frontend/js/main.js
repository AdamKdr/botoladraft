import { initFormationScreen } from './modules/formation.js';
import { initWheelScreen }     from './modules/wheel.js';
import { initXIScreen }        from './modules/squad.js';
import { runSimulation, computeTSS } from './modules/simulation.js';
import { showResults, showScreen }   from './modules/ui.js';

// ─── Global game state ───────────────────────────────
export const state = {
  formation:     null,   // { id, name, slots: { GK:1, CB:2, ... } }
  xi:            [],     // [{ player, position, season_id, team_name }]
  usedPlayerIds: new Set(),
  usedPlayerNames: new Set(),  // verrou global par PERSONNE (multi-saisons)
  simulationResult: null,
};

// ─── Screen routing ──────────────────────────────────
document.getElementById('btn-start').addEventListener('click', () => {
  showScreen('screen-formation');

  initFormationScreen(() => {
    showScreen('screen-wheel');

    initWheelScreen(() => {
      showScreen('screen-xi');

      initXIScreen(() => {
        showScreen('screen-simulation');

        // Show TSS label before simulation starts
        const tssLabel = document.getElementById('sim-tss-label');
        if (tssLabel) {
          const tss = computeTSS(state.xi, state.formation);
          tssLabel.textContent = `Force équipe : ${tss.toFixed(1)} · 30 matchs`;
        }

        runSimulation(state, (result) => {
          state.simulationResult = result;
          showScreen('screen-results');
          showResults(result, state);
        });
      });
    });
  });
});

document.getElementById('btn-restart').addEventListener('click', () => {
  state.formation     = null;
  state.xi            = [];
  state.usedPlayerIds = new Set();
  state.usedPlayerNames = new Set();
  state.simulationResult = null;
  showScreen('screen-landing');
});