import type { ProgressData } from './engine.ts';

import { paddington as paddingtonCodes } from './practice.ts';
export { paddingtonCodes };
const [pac, pah] = paddingtonCodes;

// Project the study keys only. Keep the line selection, rendered map and saved
// schedules untouched. When both legacy keys already exist, neither is dropped.
export function studyCodes(scope: ReadonlySet<string>, cards: ProgressData['cards']): ReadonlySet<string> {
  const hasPAC = scope.has(pac), hasPAH = scope.has(pah);
  if (hasPAC && hasPAH) {
    if (cards[pac] && cards[pah]) return scope;
    const result = new Set(scope);
    result.delete(cards[pah] ? pac : pah);
    return result;
  }
  if (!hasPAC && !hasPAH) return scope;
  const visible = hasPAC ? pac : pah;
  const sibling = hasPAC ? pah : pac;
  if (cards[visible] || !cards[sibling]) return scope;
  const result = new Set(scope);
  result.delete(visible);
  result.add(sibling);
  return result;
}

// A projected card is answered against the actual stop shown on the selected
// lines, but is still graded under its original storage code.
export function visibleStudyCode(code: string, scope: ReadonlySet<string>): string {
  if (code === pac && !scope.has(pac) && scope.has(pah)) return pah;
  if (code === pah && !scope.has(pah) && scope.has(pac)) return pac;
  return code;
}
