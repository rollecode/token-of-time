import { api, listen } from './api.js';
import { loadCosts } from './costs/load.js';
import { renderCosts } from './costs/render.js';
import { applyOrder, initLayout } from './layout.js';
import { keepOrder } from './order.js';
import { accept } from './live.js';
import { ignite } from './fire.js';
import { load, loadReadings } from './load.js';
import { showView, tidyUrl, viewOf } from './router.js';
import { onGrow } from './roll.js';
import { renderCostsSkeleton, renderCronsSkeleton, renderUsageSkeleton } from './skeleton.js';
import { set, state, subscribe } from './state.js';
import { currentHour } from './time.js';
import { initTips } from './tooltip.js';
import { heardBuild } from './update.js';
import { renderFeed } from './views/feed.js';
import { renderCrons } from './views/crons.js';
import { initDrilldown, renderDiscovery } from './views/drilldown.js';
import { renderHeader } from './views/header.js';
import { renderHero } from './views/hero.js';
import { refreshLanes, renderLanes } from './views/lanes.js';
import { refreshCountdowns, renderCards } from './views/cards.js';
import { renderMachines } from './views/machines.js';
import { renderModels } from './views/models.js';
import { renderSessions } from './views/sessions.js';
import { renderProjects } from './views/projects.js';
import { refreshToday, renderWeek } from './views/week.js';

const RESYNC = 5 * 60_000;
let lastHour = currentHour();

function renderUsage() {
  applyOrder(state.layout);
  renderHero(state);
  renderWeek(state);
  renderLanes(state);
  renderCards(state);
  renderMachines(state);
  renderProjects(state);
  renderModels(state);
  renderSessions(state);
  renderFeed(state);
  renderDiscovery(state);
}

function render() {
  renderHeader(state);
  showView(state.view);
  if (state.view === 'costs') {
    if (!state.costsLoaded) {
      renderCostsSkeleton();
      return;
    }
    renderCosts(state);
    return;
  }
  if (state.view === 'crons') {
    if (!state.loaded) {
      renderCronsSkeleton();
      return;
    }
    renderCrons(state);
    return;
  }
  if (!state.loaded) {
    renderUsageSkeleton();
    return;
  }
  renderUsage();
}

function pulse() {
  if (state.view !== 'usage' || !state.loaded) return;
  renderHero(state);
  refreshToday(state);
  refreshLanes(state);
  refreshCountdowns();
  const hour = currentHour();
  if (hour === lastHour) return;
  lastHour = hour;
  renderHeader(state);
  renderWeek(state);
  renderLanes(state);
}

function sync() {
  load().catch((e) => console.error(e));
  loadCosts().catch((e) => console.error(e));
}

/** New plan readings or bills: reload them without the rest. */
function reread() {
  loadReadings().catch((e) => console.error(e));
  loadCosts().catch((e) => console.error(e));
}

let stream = listen(accept, sync, heardBuild, reread);

// Mobile browsers freeze a background tab and can leave its stream silently dead.
function resume() {
  stream.close();
  stream = listen(accept, sync, heardBuild, reread);
  sync();
}

initTips();
initDrilldown();
initLayout((order) => {
  set({ layout: order });
  keepOrder(order);
});
onGrow((digit) => ignite(digit));
tidyUrl();
subscribe(render);
render();
sync();
addEventListener('popstate', () => {
  tidyUrl();
  set({ view: viewOf() });
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    resume();
  }
});
addEventListener('pageshow', (e) => {
  if (e.persisted) {
    resume();
  }
});
setInterval(pulse, 1000);
setInterval(sync, RESYNC);
