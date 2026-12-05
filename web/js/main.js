import { listen } from './api.js';
import { accept } from './live.js';
import { load } from './load.js';
import { state, subscribe } from './state.js';
import { renderFeed } from './views/feed.js';
import { renderHeader } from './views/header.js';
import { renderHero } from './views/hero.js';
import { renderLanes } from './views/lanes.js';
import { renderMachines } from './views/machines.js';
import { renderPlans } from './views/plans.js';
import { renderWeek } from './views/week.js';

const RESYNC = 5 * 60_000;

function render() {
  renderHeader(state);
  renderHero(state);
  renderWeek(state);
  renderLanes(state);
  renderPlans(state);
  renderMachines(state);
  renderFeed(state);
}

subscribe(render);
render();
load().catch((e) => console.error(e));
listen(accept);
setInterval(() => renderHero(state), 1000);
setInterval(() => load().catch((e) => console.error(e)), RESYNC);
