// Rewrites each case's "out" in spec/ from the web code: run after changing a shared behaviour on purpose.
import { writeFileSync } from 'node:fs';

import { SPEC_DIR, readSpec, run, specFiles } from '../tests/spec-cases.mjs';

for (const file of specFiles()) {
  const spec = readSpec(file);
  spec.cases = spec.cases.map((c) => ({ ...c, out: run(c) }));
  writeFileSync(new URL(file, SPEC_DIR), JSON.stringify(spec, null, 2) + '\n');
}
