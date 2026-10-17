// Balance probe for the battle arena: win counts per enemy preset for a few
// fixed answer policies. Run before and after changing numbers:
//   npx tsx scripts/arena-balance.ts
import { createBattle, runHeadless, time, type Battle, type CrisisOption } from '../src/arena/sim.ts';
import { DEFAULT_PLAYER_PLAN, ENEMY_PRESETS } from '../src/arena/roster.ts';
const pickers: Record<string, (b: Battle, o: CrisisOption[]) => string> = {
  delegate: () => 'delegate',
  reserve: (b, o) => (o.find(x => x.id.startsWith('free:') && x.envoys <= b.envoys) ?? o.find(x => x.id.startsWith('ability:')) ?? o.find(x => x.id === 'deny') ?? o.at(-1)!).id,
  active: (b, o) => (o.find(x => x.id.startsWith('ability:')) ?? o.find(x => x.id.startsWith('free:') && x.envoys <= b.envoys) ?? o.find(x => x.id === 'deny') ?? o.at(-1)!).id,
};
for (const preset of ENEMY_PRESETS) {
  for (const [name, pick] of Object.entries(pickers)) {
    const rows: string[] = [];
    let wins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const b = runHeadless(createBattle(seed, DEFAULT_PLAYER_PLAN.map(p => ({ ...p })), preset.id), pick);
      if (b.result?.winner === 'player') wins++;
      rows.push(`${b.result?.winner[0]}${time(b.tick)}/${b.crisisSeq}`);
    }
    console.log(`${preset.id.padEnd(10)} ${name.padEnd(8)} win ${wins}/12  ${rows.join(' ')}`);
  }
}
