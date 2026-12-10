import assert from 'node:assert/strict';
import test from 'node:test';

import { readSpec, run, specFiles } from './spec-cases.mjs';

const TOLERANCE = 1e-9;

/** Deep equality where numbers may differ by float rounding. */
function same(a, b, path = '') {
  if (typeof a === 'number' && typeof b === 'number') {
    assert.ok(Math.abs(a - b) <= TOLERANCE * Math.max(1, Math.abs(b)), `${path}: ${a} != ${b}`);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${path}: keys`);
    for (const k of Object.keys(b)) {
      same(a[k], b[k], `${path}.${k}`);
    }
    return;
  }
  assert.deepEqual(a, b, path);
}

for (const file of specFiles()) {
  for (const c of readSpec(file).cases) {
    test(`${file}: ${c.name}`, () => same(run(c), c.out, c.fn));
  }
}
