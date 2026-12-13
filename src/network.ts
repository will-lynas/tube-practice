import { networkCodes } from './network-codes.ts';
import { surfaceRows, tubeFareZones } from './network-stations.ts';

export interface NetworkLine {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly color: string;
  readonly codes: readonly string[];
}

type Group = 'Underground' | 'Overground' | 'Other rail' | 'River';
function route(id: keyof typeof networkCodes, label: string, group: Group, color: string): NetworkLine {
  return { id, label, group, color, codes: networkCodes[id] };
}

// The quiz index is independent of route drawing and works offline.
export const lines: readonly NetworkLine[] = [
  route('bakerloo', 'Bakerloo', 'Underground', '#B36305'),
  route('central', 'Central', 'Underground', '#E32017'),
  route('circle', 'Circle', 'Underground', '#FFD300'),
  route('district', 'District', 'Underground', '#00782A'),
  route('hammersmith-city', 'Hammersmith & City', 'Underground', '#F3A9BB'),
  route('jubilee', 'Jubilee', 'Underground', '#A0A5A9'),
  route('metropolitan', 'Metropolitan', 'Underground', '#9B0056'),
  route('northern', 'Northern', 'Underground', '#000000'),
  route('piccadilly', 'Piccadilly', 'Underground', '#003688'),
  route('victoria', 'Victoria', 'Underground', '#0098D4'),
  route('waterloo-city', 'Waterloo & City', 'Underground', '#95CDBA'),
  route('liberty', 'Liberty', 'Overground', '#61686B'),
  route('lioness', 'Lioness', 'Overground', '#FAA61A'),
  route('mildmay', 'Mildmay', 'Overground', '#0077AD'),
  route('suffragette', 'Suffragette', 'Overground', '#5BBE7F'),
  route('weaver', 'Weaver', 'Overground', '#823A62'),
  route('windrush', 'Windrush', 'Overground', '#DC241F'),
  route('elizabeth', 'Elizabeth line', 'Other rail', '#6950A1'),
  route('dlr', 'DLR', 'Other rail', '#00A4A7'),
  route('thameslink', 'Thameslink', 'Other rail', '#CF7FA7'),
  route('tram', 'London Trams', 'Other rail', '#78B72A'),
  route('london-cable-car', 'London Cable Car', 'Other rail', '#E84E4A'),
  route('rb1', 'RB1', 'River', '#0087B1'),
  route('rb4', 'RB4', 'River', '#135D89'),
  route('rb6', 'RB6', 'River', '#00A4C0'),
  route('woolwich-ferry', 'Woolwich Ferry', 'River', '#24758C'),
];

export const tubeLines: readonly string[] = lines.filter(({ group }) => group === 'Underground').map(({ id }) => id);

export function codesFor(ids: ReadonlySet<string>): Set<string> {
  return new Set(lines.flatMap(({ id, codes }) => ids.has(id) ? codes : []));
}

export const extraRows: readonly (readonly [code: string, name: string, qualifier?: string])[] =
  surfaceRows.map(([code, name, , qualifier]) => qualifier === undefined ? [code, name] : [code, name, qualifier]);

export const fareZones: Readonly<Record<string, string>> = {
  ...tubeFareZones,
  ...Object.fromEntries(surfaceRows.map(([code, , zone]) => [code, zone])),
};
