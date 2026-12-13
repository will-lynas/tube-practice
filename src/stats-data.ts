import { scopedCounties } from './counties.ts';
import type { County } from './counties.ts';
import { getRecallNow } from './engine.ts';
import type { ProgressData } from './engine.ts';
import { lines } from './network.ts';
import { paddingtonCodes, studyCodes, visibleStudyCode } from './study-scope.ts';

export const statuses = Object.freeze(['Not started', 'Learning', 'Learnt'] as const);

type Status = (typeof statuses)[number];
type CountyRow = { county: County; difficulty: number | null; recall: number | null } & (
  | { status: 'Not started'; due: null }
  | { status: 'Learning' | 'Learnt'; due: Date }
);

export function getStats(state: Pick<ProgressData, 'cards'>, now = new Date(), allowed?: ReadonlySet<string>) {
  const counties = new Map(scopedCounties(allowed).map(county => [county.code, county]));
  const scope = allowed ?? new Set(counties.keys());
  const [pac, pah] = paddingtonCodes;
  const grouped = scope.has(pac) && scope.has(pah) && !(state.cards[pac]?.last_review && state.cards[pah]?.last_review);
  const codes = studyCodes(scope, state.cards);
  // Two independently reviewed legacy schedules remain separately inspectable.
  // Otherwise the grouped row follows the existing (preferably reviewed) card.
  const representative = codes.has(pah) && (!codes.has(pac) || state.cards[pah]?.last_review) ? pah : pac;
  const rows = [...codes].flatMap((code): CountyRow[] => {
    const visible = counties.get(visibleStudyCode(code, scope));
    if (!visible) return [];
    const paddington = grouped && (code === pac || code === pah);
    if (paddington && code !== representative) return [];
    const county = paddington ? { ...visible, name: 'Paddington' } : visible;
    const card = state.cards[code];
    if (!card?.last_review) return [{ county, status: 'Not started', due: null, difficulty: null, recall: null }];
    const { difficulty } = card;
    return [{
      county, status: card.scheduled_days >= 14 ? 'Learnt' : 'Learning', due: card.due,
      difficulty: difficulty >= 1 && difficulty <= 10 ? difficulty : null,
      recall: getRecallNow(card, now),
    }];
  }).sort((a, b) => a.county.name.localeCompare(b.county.name, 'en'));
  const counts: Record<Status, number> = { 'Not started': 0, Learning: 0, Learnt: 0 };
  let dueNow = 0;
  for (const row of rows) {
    counts[row.status]++;
    if (row.due && row.due <= now) dueNow++;
  }
  return { rows, counts, total: rows.length, dueNow };
}

export function getLineStats(state: Pick<ProgressData, 'cards'>, selectedLines: ReadonlySet<string>, now = new Date()) {
  return lines.filter(({ id }) => selectedLines.has(id)).map(line => {
    // Each line is a separate scope, including the usual Paddington projection.
    const { counts, total } = getStats(state, now, new Set(line.codes));
    return { line, counts, total };
  });
}
