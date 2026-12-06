import { h, mount } from './dom.js';

const BAR_HEIGHTS = [24, 52, 38, 76, 60, 92, 45, 30, 68, 84, 54, 40, 72, 95, 62, 48, 34, 80, 66, 44, 58, 88, 50, 36, 70, 82, 46, 28];
const LANE_HEIGHTS = [18, 42, 65, 30, 80, 50, 35, 72, 90, 44, 28, 60, 75, 38, 55, 84, 48, 25];

function skel(cls, style) {
  return h('span', { class: cls ? `skel ${cls}` : 'skel', style, 'aria-hidden': 'true' });
}

function listSkeleton(id) {
  const rows = Array.from({ length: 6 }, (_, i) => h('div', { class: 'skel-list-row' },
    h('div', { class: 'stack', style: { flex: '1', gap: '6px' } },
      skel('', { width: `${55 + ((i * 13) % 30)}%`, height: '14px' }),
      skel('', { width: `${32 + ((i * 9) % 25)}%`, height: '11px', animationDelay: `${(i % 3) * 0.12}s` })),
    skel('', { width: '58px', height: '14px' })));
  mount(id,
    h('div', { class: 'skel-list-col' },
      h('div', { class: 'skel-list-head' },
        skel('', { width: '84px', height: '16px' }),
        skel('', { width: '130px', height: '12px' })),
      rows));
}

export function renderUsageSkeleton() {
  mount('hero',
    h('div', {}, skel('skel-hero-label'), skel('skel-hero-num')),
    h('div', { class: 'hero-side' }, skel('skel-hero-rate'), skel('skel-hero-sub')));

  mount('week',
    h('div', { class: 'skel-chart' },
      h('div', { class: 'skel-chart-bars' },
        BAR_HEIGHTS.map((pct, i) => skel('', { height: `${pct}%`, animationDelay: `${(i % 6) * 0.1}s` }))),
      h('div', { class: 'skel-days' },
        Array.from({ length: 7 }, (_, i) => h('div', { class: 'skel-day' },
          skel('', { width: '62px', height: '12px', animationDelay: `${i * 0.08}s` }),
          skel('', { width: '82px', height: '16px', animationDelay: `${i * 0.08}s` }))))));

  mount('feed',
    h('div', { class: 'skel-feed' },
      skel('', { width: '110px', height: '16px', marginBottom: '10px' }),
      Array.from({ length: 4 }, (_, i) => h('div', { class: 'skel-feed-row' },
        skel('', { width: `${48 + ((i * 11) % 24)}%`, height: '14px', animationDelay: `${i * 0.1}s` }),
        skel('', { width: '76px', height: '14px', animationDelay: `${i * 0.1}s` })))));

  const laneRows = Array.from({ length: 3 }, (_, i) => h('div', { class: 'skel-lane' },
    h('div', { class: 'skel-lane-who' },
      skel('', { width: '22px', height: '22px' }),
      h('div', { class: 'stack', style: { gap: '6px', flex: '1' } },
        skel('', { width: '96px', height: '15px' }),
        skel('', { width: '68px', height: '12px' }))),
    h('div', { class: 'skel-lane-bars' },
      LANE_HEIGHTS.map((pct, j) => skel('', { height: `${pct}%`, animationDelay: `${((i + j) % 5) * 0.1}s` }))),
    h('div', { class: 'lane-total' },
      skel('', { width: '74px', height: '19px' }),
      skel('', { width: '56px', height: '12px', marginTop: '4px' }))));

  const statCells = Array.from({ length: 6 }, (_, i) => h('div', { class: 'stat-cell' },
    skel('', { width: '68%', height: '12px' }),
    skel('', { width: '48%', height: '24px', marginTop: '4px', animationDelay: `${(i % 3) * 0.12}s` }),
    skel('', { width: '56%', height: '12px', marginTop: '4px' })));

  mount('lanes',
    h('div', { class: 'lanes-grid' },
      h('div', { class: 'lanes-main' },
        h('div', { class: 'lane-head' }, skel('', { width: '64px', height: '12px' }), skel('', { width: '90px', height: '12px' })),
        laneRows),
      h('aside', { class: 'lane-stats' },
        h('div', { class: 'lane-head' }, skel('', { width: '44px', height: '12px' }), skel('', { width: '54px', height: '12px' })),
        h('div', { class: 'stats-grid' }, statCells))));

  mount('cards',
    h('div', { class: 'cards' },
      Array.from({ length: 4 }, (_, i) => h('div', { class: 'skel-card' },
        skel('', { width: '120px', height: '15px' }),
        skel('skel-card-chart', { animationDelay: `${i * 0.12}s` }),
        skel('', { width: '78%', height: '13px' }),
        skel('', { width: '54%', height: '13px' })))));

  listSkeleton('machines');
  listSkeleton('models');
  listSkeleton('platforms');
  listSkeleton('projects');
}

export function renderCostsSkeleton() {
  mount('costs-hero',
    h('div', {}, skel('skel-hero-label'), skel('', { width: '240px', height: '72px', marginTop: '10px' })),
    h('div', { class: 'figures' },
      Array.from({ length: 3 }, (_, i) => h('div', { class: 'figure' },
        skel('', { width: '96px', height: '12px' }),
        skel('', { width: '82px', height: '18px', marginTop: '4px', animationDelay: `${i * 0.1}s` })))));
  mount('costs-months',
    h('div', { class: 'skel-chart' },
      h('div', { class: 'skel-chart-bars', style: { height: '120px' } },
        BAR_HEIGHTS.slice(0, 12).map((pct, i) => skel('', { height: `${pct}%`, animationDelay: `${i * 0.08}s` })))));
  mount('costs-list',
    Array.from({ length: 6 }, (_, i) => h('div', { class: 'skel-list-row' },
      skel('', { width: `${40 + ((i * 11) % 30)}%`, height: '15px' }),
      skel('', { width: '84px', height: '15px' }))));
}

export function renderCronsSkeleton() {
  mount('crons-list',
    h('div', { class: 'crons-hero' },
      h('div', {}, skel('skel-hero-label'), skel('', { width: '90px', height: '64px', marginTop: '10px' }))),
    h('div', { class: 'cron-grid' },
      Array.from({ length: 4 }, (_, i) => h('article', { class: 'cron-card' },
        skel('', { width: '48%', height: '16px' }),
        skel('', { width: '66%', height: '12px' }),
        skel('', { width: '100%', height: '84px', marginTop: '8px', animationDelay: `${i * 0.12}s` })))));
}

export function drilldownSkeleton() {
  return h('div', { class: 'skel-drill' },
    h('div', { class: 'drill-summary' },
      Array.from({ length: 3 }, (_, i) => h('div', {},
        skel('', { width: '60px', height: '12px' }),
        skel('', { width: '96px', height: '22px', marginTop: '6px', animationDelay: `${i * 0.1}s` })))),
    h('div', { class: 'skel-drill-bars' },
      BAR_HEIGHTS.slice(0, 16).map((pct, i) => skel('', { height: `${pct}%`, animationDelay: `${(i % 5) * 0.1}s` }))),
    h('div', { class: 'drill-cols' },
      Array.from({ length: 2 }, () => h('div', { class: 'drill-group' },
        skel('', { width: '74px', height: '13px', marginBottom: '8px' }),
        Array.from({ length: 4 }, (_, i) => h('div', { class: 'skel-list-row' },
          skel('', { width: `${55 + ((i * 12) % 30)}%`, height: '13px' }),
          skel('', { width: '58px', height: '13px' })))))));
}
