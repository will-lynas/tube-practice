import type { County } from './counties.ts';

export const paddington = ['940GZZLUPAC','940GZZLUPAH'] as const;

function isPaddington(code: string | null) {
  return paddington.some(member => member === code);
}

export function samePracticeAnswer(target: string, answer: string | null) {
  return target === answer || (isPaddington(target) && isPaddington(answer));
}

export function practiceName({ code, name }: County) {
  return isPaddington(code) ? 'Paddington' : name;
}

// Let either active Paddington location use both sets of aliases, without
// expanding which stations can be prompted or graded in the selected lines.
export function practiceSearchScope(allowed: ReadonlySet<string>) {
  return paddington.some(code => allowed.has(code)) ? new Set([...allowed, ...paddington]) : allowed;
}

export function activePracticeAnswer(code: string, allowed: ReadonlySet<string>) {
  return allowed.has(code) ? code : isPaddington(code) ? paddington.find(member => allowed.has(member)) : undefined;
}

export function uniquePracticeMatches(matches: readonly County[]) {
  let seenPaddington = false;
  return matches.filter(({ code }) => {
    if (!isPaddington(code)) return true;
    if (seenPaddington) return false;
    seenPaddington = true;
    return true;
  });
}
