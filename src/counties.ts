import editDistance from 'damerau-levenshtein';
import { extraRows } from './network.ts';
import { stationRows } from './stations.ts';

// Internal compatibility name for a station location.
export interface County {
  readonly code: string;
  readonly name: string;
  readonly aliases: readonly string[];
}

const aliasesByCode: Readonly<Record<string, readonly string[] | undefined>> = {
  '940GZZLUBLG': ['Bethnal Green (Central line)'],
  '940GZZLUWHP': ['West Hampstead (Jubilee line)'],
  '940GZZLUERC': ['Edgware Road District', 'Edgware Road Hammersmith & City', 'Edgware Road H&C'],
  '940GZZLUHSC': ['Hammersmith Circle', 'Hammersmith Hammersmith & City', 'Hammersmith H&C'],
  '940GZZLUHSD': ['Hammersmith District', 'Hammersmith Piccadilly', 'Hammersmith Dist&Picc'],
  '940GZZLUHRC': [
    'Heathrow Terminal 2', 'Heathrow Terminal 3', 'Heathrow Terminal 2 & 3', 'Heathrow Terminals 2/3',
    'Heathrow 2', 'Heathrow 3', 'Heathrow 2/3', 'Heathrow T2', 'Heathrow T3',
    'Heathrow T2 & T3', 'Heathrow T2/T3', 'Heathrow T2/3', 'Heathrow Central',
  ],
  '940GZZLUHR4': ['Heathrow 4', 'Heathrow T4'],
  '940GZZLUHR5': ['Heathrow 5', 'Heathrow T5'],
  '940GZZLUHSK': ['High St Kensington'],
  '940GZZLUKOY': ['Olympia'],
  '940GZZLUKSX': ["King's Cross", 'St Pancras', "King's Cross & St Pancras"],
  '940GZZLUPAC': ['Paddington Bakerloo', 'Paddington District', 'Paddington (Bakerloo, Circle & District)'],
  '940GZZLUPAH': ['Paddington H&C'],
  '940GZZLUSBC': ["Shepherd's Bush Central"],
};

// Stable catalogue for search and display; new practice batches are shuffled separately.
const allRows = [...stationRows, ...extraRows];
const allCounties: readonly County[] = Object.freeze(allRows.map(([code, name, qualifier]) => Object.freeze({
  code,
  name: qualifier ? `${name} (${qualifier})` : name,
  aliases: Object.freeze(aliasesByCode[code] ?? []),
})));
export const counties = Object.freeze(allCounties.slice(0, stationRows.length));
const defaultCodes = new Set(counties.map(({ code }) => code));

// Only qualify the existing Tube name if another location could answer the prompt.
function display(station: County, allowed: ReadonlySet<string>): County {
  if ((station.code === '940GZZLUBLG' && allowed.has('910GBTHNLGR')) ||
      (station.code === '940GZZLUWHP' && (allowed.has('910GWHMDSTD') || allowed.has('910GWHMPSTM')))) {
    return { ...station, name: station.aliases[0] };
  }
  return station;
}

export function scopedCounties(allowed?: ReadonlySet<string>): readonly County[] {
  return allowed ? allCounties.filter(({ code }) => allowed.has(code)).map(c => display(c, allowed))
    .sort((a, b) => a.name.localeCompare(b.name, 'en')) : counties;
}

function normalize(text: string): string {
  return text.normalize('NFKD').toLowerCase()
    .replace(/[\p{M}'‘’ʼ]/gu, '')
    .replace(/&/gu, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\bsaint\b/gu, 'st')
    .replace(/\brd\b/gu, 'road')
    .replace(/ line$/u, '');
}

const searchIndex = allCounties.map((county, order) => {
  const name = normalize(county.name);
  const base = normalize(allRows[order][1]);
  const variants = new Set([base, ...county.aliases.map(normalize)]);
  variants.delete(name);
  return { county, order, name, base, variants };
});

// Some exact spellings name two station locations. Only a target-aware check
// can accept those without choosing a location on the learner's behalf.
const exactIndex = new Map<string, County[]>();
for (const { county, name, variants } of searchIndex) {
  for (const key of [name, ...variants]) {
    const matches = exactIndex.get(key);
    if (matches) matches.push(county);
    else exactIndex.set(key, [county]);
  }
}

function queryKey(query: unknown): string {
  return typeof query === 'string' && /[\p{L}\p{N}]/u.test(query) ? normalize(query) : '';
}

export function exactCountyMatches(query: unknown, allowed: ReadonlySet<string> = defaultCodes): County[] {
  return exactIndex.get(queryKey(query))?.filter(({ code }) => allowed.has(code)) ?? [];
}

export function resolveCounty(query: unknown, allowed?: ReadonlySet<string>): County | null {
  const matches = exactCountyMatches(query, allowed);
  return matches.length === 1 ? matches[0] : null;
}

// Use for typed Name it answers, not for explicit clicks on suggestions.
export function matchesStationName(code: string, value: string, allowed?: ReadonlySet<string>): boolean {
  return exactCountyMatches(value, allowed).some(station => station.code === code);
}

function matchRank(text: string, query: string, allowInfix: boolean): number {
  if (text === query) return 0;
  if (text.startsWith(query)) return 2;
  if (!allowInfix) return Infinity;
  if (text.includes(` ${query}`)) return 4;
  if (text.includes(query)) return 6;
  return Infinity;
}

export function searchCounties(query: unknown, allowed: ReadonlySet<string> = defaultCodes): { counties: County[]; typoOnly: boolean } {
  const needle = queryKey(query);
  if (!needle) return { counties: [], typoOnly: false };

  const matches = [];
  for (const entry of searchIndex) {
    // Line qualifiers are searchable after the station name, not as station names in their own right.
    if (!allowed.has(entry.county.code)) continue;
    const unqualified = entry.name === entry.base;
    let rank = matchRank(entry.name, needle, unqualified);
    for (const variant of entry.variants) {
      rank = Math.min(rank, matchRank(variant, needle, unqualified || variant === entry.base) + 1);
    }
    if (Number.isFinite(rank)) matches.push({ entry, rank });
  }
  matches.sort((a, b) => a.rank - b.rank || a.entry.order - b.entry.order);
  if (matches.length) return { counties: matches.map(({ entry }) => display(entry.county, allowed)), typoOnly: false };

  const similar = typoSuggestions(needle, allowed);
  return { counties: similar, typoOnly: similar.length > 0 };
}

function typoSuggestions(needle: string, allowed: ReadonlySet<string>): County[] {
  const letters = needle.replace(/[^\p{L}]/gu, '').length;
  if (letters < 4) return [];
  const digits = numberKey(needle);

  const matches = [];
  for (const entry of searchIndex) {
    let distance = Infinity;
    if (!allowed.has(entry.county.code)) continue;
    for (const text of [entry.name, ...entry.variants]) {
      if (text.length < 4) continue;
      // Only compare full names/aliases of similar length; short guesses get one edit.
      const limit = letters >= 8 && text.length >= 8 ? 2 : 1;
      if (Math.abs(text.length - needle.length) > limit) continue;
      // Never autocorrect Heathrow terminal numbers.
      if (numberKey(text) !== digits) continue;
      const { steps } = editDistance(needle, text);
      if (steps <= limit) distance = Math.min(distance, steps);
    }
    if (Number.isFinite(distance)) matches.push({ entry, distance });
  }
  matches.sort((a, b) => a.distance - b.distance || a.entry.order - b.entry.order);
  return matches.map(({ entry }) => display(entry.county, allowed));
}

function numberKey(text: string): string {
  return text.match(/[0-9]+/gu)?.join(' ') ?? '';
}
