export async function runWesternChecks(name: string, checks: Record<string, () => void | Promise<void>>) {
  let passed = 0;
  for (const [id, check] of Object.entries(checks)) {
    try { await check(); passed++; console.log(`${id}: PASS`); }
    catch (error) { console.error(`${id}: FAIL`, error); }
  }
  console.log(`${name}: ${passed}/${Object.keys(checks).length} PASS`);
  if (passed !== Object.keys(checks).length) process.exitCode = 1;
}
