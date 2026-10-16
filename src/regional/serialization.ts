import type { FactionKnowledge, RegionalWorldState } from './types.ts';
import { validateRegionalWorldState } from './validation.ts';

const stableCopy = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stableCopy);
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const next = source[key];
      if (next !== undefined) result[key] = stableCopy(next);
    }
    return result;
  }
  return value;
};

export function canonicalSerializeRegionalWorldState(world: RegionalWorldState): string {
  validateRegionalWorldState(world);
  return JSON.stringify(stableCopy(world));
}

export function serializeRegionalWorldState(world: RegionalWorldState): string {
  return canonicalSerializeRegionalWorldState(world);
}

export function deserializeRegionalWorldState(serialized: string): RegionalWorldState {
  const parsed = JSON.parse(serialized) as RegionalWorldState;
  // Version 1 saves predating territory observations carry no negative information.
  // Preserve that uncertainty; do not infer observations from hidden truth/history.
  // Timestamp-only observations also remain uncertain: only saved observedEmpty
  // evidence can claim emptiness, even when the current report map has no match.
  if (parsed?.version === 1 && parsed.knowledge && typeof parsed.knowledge === 'object') {
    for (const knowledge of Object.values(parsed.knowledge) as Partial<FactionKnowledge>[]) {
      if (knowledge && typeof knowledge === 'object' && !('territoryObservations' in knowledge)) {
        knowledge.territoryObservations = {};
      }
    }
  }
  validateRegionalWorldState(parsed);
  return parsed;
}
