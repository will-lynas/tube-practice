import { fareZones, lines } from './network.ts';
import { annualStationCounts } from './study-counts.ts';

// Through-route ends and map-scope edges from the route sources in NETWORK.md.
// This is an orientation aid, not a list of all possible short-turn services.
const terminals = new Set(`
  940GZZLUHAW 940GZZLUEAC 940GZZLUEPG 940GZZLUHLT 940GZZLUWRP 940GZZLUEBY
  940GZZLUERC 940GZZLUHSC 940GZZLUKOY 940GZZLURMD 940GZZLUUPM 940GZZLUWIM
  940GZZLUBKG 940GZZLUSTD 940GZZLUSTM 940GZZLUALD 940GZZLUAMS 940GZZLUCSM
  940GZZLUUXB 940GZZLUWAF 940GZZBPSUST 940GZZLUEGW 940GZZLUHBT 940GZZLUMDN
  940GZZLUMHL 940GZZLUCKS 940GZZLUHR4 940GZZLUHR5 940GZZLUBXN 940GZZLUWWL
  940GZZLUBNK 940GZZLUWLO
  910GROMFORD 910GWATFJDC 940GZZLUEUS 910GCLPHMJ1 910GBARKRIV 910GGOSPLOK
  910GCHESHNT 910GCHINGFD 910GENFLDTN 940GZZLULVT 910GCRYSTLP 910GNWCRELL
  910GWCROYDN 940GZZLUHAI 910GABWDXR 910GRDNGSTN 910GSHENFLD 940GZZLUHRC
  940GZZDLBEC 940GZZDLLEW 940GZZDLTWG 940GZZDLSIT 940GZZDLWLA 940GZZLUCGT
  910GELTR 910GNBARNET 910GSUTTON 910GORPNGTN 910GSWLY 910GCOLSDNS 910GDARTFD
  940GZZCRBEK 940GZZCRELM 940GZZCRNWA 940GZZALGWP 940GZZALRDK
`.trim().split(/\s+/));

// Useful landmarks/interchanges for which the workbook has no separate count.
const notable = new Set([
  '940GZZLUMMT', // Monument is included in Bank's figure, but is a separate card.
  '940GZZLUPAH', // The other Paddington has no separated workbook figure.
  '940GZZDLCUT', // Cutty Sark was closed in the count snapshot.
  '910GCTMSLNK', '910GECROYDN', '910GMITCHMJ', '910GBROMLYS',
  '940GZZDLLCA', '940GZZCRCEN', '940GZZCRCTR',
]);

// The workbook doesn't measure river trips. Use central destinations first,
// then other landmark/interchange piers, then endpoints and local piers.
const centralPiers = ['930GEMB', '930GLBR', '930GTMP', '930GWMP', '930GWMR'];
const landmarkPiers = ['930GBFR', '930GBSP', '930GCAW', '930GGNW', '930GMIL', '930GSWK'];
const pierEnds = ['930GBRVS', '930GNEL', '930GPUT', '930GWAS', '930GWWC', '930GWWS'];

const memberships = new Map<string, number>();
for (const { codes } of lines) for (const code of codes) {
  memberships.set(code, (memberships.get(code) ?? 0) + 1);
}

type RankedStop = { code: string; score: number };
const core: RankedStop[] = [], hubs: RankedStop[] = [], anchors: RankedStop[] = [], local: RankedStop[] = [];
const fixedPiers = new Set([...centralPiers, ...landmarkPiers, ...pierEnds]);
for (const [code, routes] of memberships) {
  if (fixedPiers.has(code)) continue;
  const zone = Number.parseInt(fareZones[code], 10) || 7;
  const usage = (annualStationCounts.get(code) ?? 0) / 1e6;
  // Use footfall alone for the busiest central locations. Else use it with a
  // modest boost for fare-zone centrality and transfer choices. The square root
  // keeps extra millions from overpowering all other learning signals.
  const score = Math.sqrt(usage) + Math.max(0, 5 - zone) * .55 + Math.min(routes - 1, 4) * .35;
  if (zone === 1 && usage >= 25) {
    core.push({ code, score: usage });
  } else if (usage >= 10 || ((zone === 1 || routes > 1) && usage >= 8) || notable.has(code)) {
    hubs.push({ code, score: notable.has(code) ? Math.max(score, 4) : score });
  } else if (terminals.has(code)) anchors.push({ code, score });
  else local.push({ code, score });
}

const bands = new Map<string, number>();
let nextBand = 0;
function fixed(codes: readonly string[]) {
  for (const code of codes) bands.set(code, nextBand);
  if (codes.length) nextBand++;
}
function ranked(stops: RankedStop[], size: number) {
  const ordered = stops.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code)).map(({ code }) => code);
  for (let i = 0; i < ordered.length; i += size) fixed(ordered.slice(i, i + size));
}

// Fixed boundaries: removing learned cards or changing scope must not let
// the shuffle bring forward more local stops from further down the course.
ranked(core, 12);
fixed(centralPiers);
ranked(hubs, 10);
fixed(landmarkPiers);
ranked(anchors, 10);
fixed(pierEnds);
const firstLocalBand = nextBand;
ranked(local, 10);

export function studyBand(code: string): number {
  return bands.get(code) ?? nextBand;
}

export function isPriorityStop(code: string): boolean {
  return studyBand(code) < firstLocalBand;
}
