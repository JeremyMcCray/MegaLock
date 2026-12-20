// The check/report pattern every test file uses. It imports nothing, so a test of pure logic can use
// it without loading the game (tools/lib/headless.mjs passes it on for the tests that do).
//
//   import { suite } from '../tools/lib/suite.mjs';
//   const { check, done } = suite();
//   check('a thing holds', cond, 'detail shown when it fails, or in brackets when it passes');
//   done();   // prints PASS/FAIL lines and the count, and exits 1 if anything failed (0 if not)

export function suite() {
  let failed = 0;
  const results = [];
  const check = (name, cond, detail) => {
    results.push({ name, ok: !!cond, detail });
    if (!cond) failed++;
    return !!cond;
  };
  const done = () => {
    for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? '  (' + r.detail + ')' : r.detail ? '  [' + r.detail + ']' : ''}`);
    console.log(`\n${results.length - failed}/${results.length} passed`);
    // exit either way, so a timer or a link left open by a test cannot keep the run waiting
    process.exit(failed ? 1 : 0);
  };
  return { check, done, results };
}
