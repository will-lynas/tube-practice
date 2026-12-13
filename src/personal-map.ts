import { loadSourceDocument } from './document-load.ts';

export type PersonalPath = [d: string, fill: string, stroke: string, width: number, dash: string, cap: number, join: number, evenOdd: number];
export type ZoneNumber = { text: string; x: number; y: number };
export type PersonalMap = {
  version: 1;
  viewBox: [number, number, number, number];
  paths: PersonalPath[];
  zones?: ZoneNumber[];
  stops: Record<string, [number, number][]>;
  water: Record<string, string>;
};

let loaded: PersonalMap | undefined;

export function personalMap(): PersonalMap | undefined {
  return loaded;
}

export async function preparePersonalMap(): Promise<void> {
  loaded = await loadSourceDocument<PersonalMap>(async bytes => {
    const [{ documentPaths }, { stops, water }] = await Promise.all([import('./pdf-view.ts'), import('./annotations.ts')]);
    const zones: ZoneNumber[] = [];
    const paths = await documentPaths(bytes, zones);
    if (!paths.length) throw new Error('Empty source document map');
    return { version: 1, viewBox: [30, 76, 989, 692], paths, stops, water, ...(zones.length ? { zones } : {}) };
  });
}
