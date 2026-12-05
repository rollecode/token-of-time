import { listen } from './api.js';
import { loadCosts } from './costs/load.js';
import { renderCosts } from './costs/render.js';
import { accept } from './live.js';
import { load } from './load.js';
import { showView, viewOf } from './router.js';
import { set, state, subscribe } from './state.js';
import { renderFeed } from './views/feed.js';
import { renderHeader } from './views/header.js';
import { renderHero } from './views/hero.js';
import { renderLanes } from './views/lanes.js';
import { renderMachines } from './views/machines.js';
import { renderPlans } from './views/plans.js';
import { renderWeek } from './views/week.js';

const RESYNC = 5 * 60_000;

function renderUsage() {
  renderHero(state);
  renderWeek(state);
  renderLanes(state);
  renderPlans(state);
  renderMachines(state);
  renderFeed(state);
}

function render() {
  renderHeader(state);
  showView(state.view);
  if (state.view === 'costs') {
    renderCosts(state);
    return;
  }
  renderUsage();
}

function sync() {
  load().catch((e) => console.error(e));
  loadCosts().catch((e) => console.error(e));
}

subscribe(render);
render();
sync();
listen(accept);
addEventListener('hashchange', () => set({ view: viewOf() }));
setInterval(() => state.view === 'usage' && renderHero(state), 1000);
setInterval(sync, RESYNC);
