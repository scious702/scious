import {
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  runHeadlessCampaignFromWorld,
} from '../src/regional/index.ts';
import type { FactionId, RegionalWorldState } from '../src/regional/index.ts';

type Variant = {
  id: string;
  roleSymmetricDoctrine: boolean;
  rotateFactionOrderEachRound: boolean;
};

const VARIANTS: Variant[] = [
  {
    id: 'baseline_fixed',
    roleSymmetricDoctrine: false,
    rotateFactionOrderEachRound: false,
  },
  {
    id: 'baseline_cyclic',
    roleSymmetricDoctrine: false,
    rotateFactionOrderEachRound: true,
  },
  {
    id: 'role_symmetric_fixed',
    roleSymmetricDoctrine: true,
    rotateFactionOrderEachRound: false,
  },
  {
    id: 'role_symmetric_cyclic',
    roleSymmetricDoctrine: true,
    rotateFactionOrderEachRound: true,
  },
];

const applyRoleSymmetricDoctrine = (world: RegionalWorldState) => {
  for (const factionId of world.factionOrder) {
    world.commanders[`${factionId}_vanguard_commander`].doctrine = 'aggressive';
    world.commanders[`${factionId}_guard_commander`].doctrine = 'balanced';
  }
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
};

const isInitialTwoTwoTwo = (counts: Record<FactionId, number>): boolean =>
  counts.kingdom === 2 && counts.empire === 2 && counts.league === 2;

for (const variant of VARIANTS) {
  const winnerCounts: Record<FactionId, number> = {
    kingdom: 0,
    empire: 0,
    league: 0,
  };
  let victories = 0;
  let campaignsWithCapture = 0;
  let campaignsWithCounterattack = 0;
  let finalTwoTwoTwo = 0;
  let totalCaptures = 0;
  const round4Strengths: number[] = [];

  for (let seed = 1; seed <= 128; seed += 1) {
    const makeWorld = () => {
      const world = createFirstRegionalWorld(seed);
      if (variant.roleSymmetricDoctrine) applyRoleSymmetricDoctrine(world);
      return world;
    };

    const result = runHeadlessCampaignFromWorld(makeWorld(), 12, {
      rotateFactionOrderEachRound: variant.rotateFactionOrderEachRound,
    });
    const replay = runHeadlessCampaignFromWorld(makeWorld(), 12, {
      rotateFactionOrderEachRound: variant.rotateFactionOrderEachRound,
    });
    if (
      canonicalSerializeRegionalWorldState(result.world) !==
      canonicalSerializeRegionalWorldState(replay.world)
    ) {
      throw new Error(`${variant.id} seed ${seed} is not deterministic`);
    }

    if (result.summary.terminationReason === 'territorial_victory') {
      victories += 1;
      winnerCounts[result.summary.winnerFactionId!] += 1;
    }
    if (result.summary.captureCount > 0) campaignsWithCapture += 1;
    if (result.summary.counterattackCount > 0) campaignsWithCounterattack += 1;
    if (isInitialTwoTwoTwo(result.summary.territoryCounts)) finalTwoTwoTwo += 1;
    totalCaptures += result.summary.captureCount;

    const round4 = runHeadlessCampaignFromWorld(makeWorld(), 4, {
      rotateFactionOrderEachRound: variant.rotateFactionOrderEachRound,
    });
    round4Strengths.push(...Object.values(round4.world.forces).map(force => force.strength));
  }

  console.log(`\n[${variant.id}]`);
  console.log(`victories=${victories}/128`);
  console.log(`winnerCounts=${JSON.stringify(winnerCounts)}`);
  console.log(`captureCampaigns=${campaignsWithCapture}/128`);
  console.log(`counterattackCampaigns=${campaignsWithCounterattack}/128`);
  console.log(`finalTwoTwoTwo=${finalTwoTwoTwo}/128`);
  console.log(`totalCaptures=${totalCaptures}`);
  console.log(`round4MedianForceStrength=${median(round4Strengths)}`);
}
