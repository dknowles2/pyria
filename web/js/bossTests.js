// Boss phase "tests": a phase with variants runs the player's code once per
// test, each with different starting values (and sometimes a different arena
// layout). These helpers turn a phase + variant into what the arena draws and
// what the test tabs show, written the way Python would write the values.

// Writes a JSON value the way Python would show it: True, False, None, "text".
export function pyRepr(value) {
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (value === null || value === undefined) return 'None';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(pyRepr).join(', ')}]`;
  if (typeof value === 'object') {
    return `{${Object.entries(value)
      .map(([k, v]) => `${JSON.stringify(k)}: ${pyRepr(v)}`)
      .join(', ')}}`;
  }
  return String(value);
}

// The starting values a test runs with: the arena's envVars plus the variant's.
export function testVars(phase, variant = null) {
  const vars = { ...(phase?.arena?.envVars || {}) };
  if (variant) {
    Object.assign(vars, variant.envVars || {});
    for (const [k, v] of Object.entries(variant.overrides || {})) {
      if (k !== 'mockInputs') vars[k] = v;
    }
  }
  return vars;
}

// One `name = value` line per starting value, in Python.
export function formatTestVars(vars) {
  return Object.entries(vars || {}).map(([k, v]) => `${k} = ${pyRepr(v)}`);
}

// The arena a test is played in: the phase arena with the variant's layout and values.
export function arenaForTest(phase, variant = null) {
  const base = phase?.arena || {};
  if (!variant) return base;
  return { ...base, ...(variant.arena || {}), envVars: testVars(phase, variant) };
}

// Every test a phase runs, in order: the phase itself, then each variant.
export function phaseTests(phase) {
  const variants = Array.isArray(phase?.variants) ? phase.variants.filter((v) => v && typeof v === 'object') : [];
  if (variants.length === 0) return [];
  return [null, ...variants].map((variant, idx) => ({
    idx,
    variant,
    label: variant?.label || '',
    lines: formatTestVars(testVars(phase, variant)),
  }));
}

/**
 * Turns a boss run result into the list of test runs to play back, stopping
 * at the first test that failed (the sandbox stops there too). When the phase
 * has no variants, or Test 1 failed before the variants ran, this is one run.
 */
export function runsFromResult(result) {
  const actions = Array.isArray(result?.actions) ? result.actions : [];
  const vr = Array.isArray(result?.variantResults) ? result.variantResults : [];
  if (vr.length === 0) return [{ idx: 0, passed: Boolean(result?.passed), actions }];
  const runs = [];
  for (const v of vr) {
    const idx = Number(v.index) || 0;
    runs.push({
      idx,
      passed: Boolean(v.passed),
      actions: idx === 0 ? actions : Array.isArray(v.actions) ? v.actions : [],
    });
    if (!v.passed) break;
  }
  return runs;
}
