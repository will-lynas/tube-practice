type Point = readonly [number, number];
type Stop = string | Point;
type Route = { readonly line: string; readonly stops: readonly Stop[] };

// Coordinates are original schematic placements relative to GRID.md. Keep the
// ferry landings and pier NaPTAN IDs separate from their nearby rail stations.
export const points: Readonly<Record<string, Point>> = {
  '930GPUT': [671, 902], // Putney
  '930GWRQ': [738, 930], // Wandsworth Riverside Quarter
  '930GPLW': [780, 946], // St Mary’s Wandsworth
  '930GCHP': [814, 946], // Chelsea Harbour
  '930GBSE': [843, 946], // Cadogan
  '930GBSP': [879, 949], // Battersea Power Station
  '930GSGW': [912, 904], // Vauxhall (St George Wharf)
  '930GMBK': [929, 850], // Millbank
  '930GWMR': [975, 831], // Westminster
  '930GWMP': [975, 856], // London Eye (Waterloo)
  '930GEMB': [1050, 831], // Embankment
  '930GBFR': [1152, 824], // Blackfriars
  '930GSWK': [1209, 810], // Bankside
  '930GLBR': [1259, 787], // London Bridge City
  '930GTMP': [1334, 795], // Tower
  '930GNEL': [1518, 910], // Rotherhithe (Nelson Dock)
  '930GCAW': [1538, 890], // Canary Wharf
  '930GGLP': [1518, 973], // Greenland (Surrey Quays)
  '930GMHT': [1564, 1053], // Masthouse Terrace
  '930GGNW': [1622, 1070], // Greenwich
  '930GMIL': [1756, 864], // North Greenwich
  '930GWRF': [1839, 923], // Royal Wharf
  '930GWWS': [1886, 998], // Woolwich Ferry South
  '930GWWC': [1908, 976], // Woolwich Ferry North
  '930GWAS': [1962, 1041], // Woolwich Arsenal
  '930GBRVS': [2104, 850], // Barking Riverside
};

// TfL outbound pattern plus the operator's occasional Rotherhithe calls.
const batterseaToBarking: readonly Stop[] = [
  '930GBSP', [912, 916], '930GSGW', [912, 867], '930GMBK', [948, 831], '930GWMR',
  '930GWMP', [1015, 856], [1040, 831], '930GEMB', [1080, 831], [1090, 841],
  [1135, 841], '930GBFR', [1195, 824], '930GSWK', [1232, 787], '930GLBR', [1288, 787], [1296, 779],
  [1318, 779], '930GTMP', [1350, 811], [1480, 811], [1538, 869], '930GCAW',
  '930GNEL', '930GGLP', [1518, 1007], '930GMHT', [1581, 1070],
  '930GGNW', [1636, 1070], [1684, 1022], [1684, 911], [1740, 855], [1747, 855],
  '930GMIL', [1780, 864], '930GWRF', [1947, 1031], [1952, 1031], '930GWAS',
  [1980, 1041], [2074, 947], [2074, 880], '930GBRVS',
];

export const routes: readonly Route[] = [
  { line: 'rb1', stops: batterseaToBarking },
  { line: 'rb4', stops: ['930GNEL', '930GCAW'] },
  { line: 'rb6', stops: [
    '930GPUT', [710, 902], '930GWRQ', [754, 946], '930GPLW', '930GCHP', '930GBSE', [876, 946],
    ...batterseaToBarking,
  ] },
  { line: 'woolwich-ferry', stops: ['930GWWS', '930GWWC'] },
];

// Original atlas waterway. Long horizontal/vertical/45° reaches meet with
// tangent-continuous quadratic bends. Both banks share this single spine.
const thames = [
  'M -38 1187 H 149 Q 178 1187 199 1166 L 311 1054 Q 325 1040 325 1020',
  'V 914 Q 325 890 342 873 L 363 852 Q 380 835 404 835 H 491 Q 516 835 534 853',
  'L 565 884 Q 583 902 608 902 H 685 Q 710 902 728 920 L 738 930 Q 754 946 777 946',
  'H 869 Q 885 946 897 934 L 900 931 Q 912 919 912 902 V 892 Q 912 872 926 858',
  'L 930 854 Q 943 841 963 841 H 1120 Q 1135 841 1146 830 Q 1152 824 1171 824',
  'H 1176 Q 1195 824 1209 810 L 1229 790 Q 1240 779 1258 779',
  'H 1288 Q 1308 779 1322 793 L 1326 797 Q 1340 811 1360 811 H 1458 Q 1480 811 1496 827',
  'L 1514 845 Q 1530 861 1530 883 V 983 Q 1530 1008 1548 1026 L 1564 1042 Q 1582 1060 1607 1060',
  'H 1608 Q 1632 1060 1649 1043 L 1667 1025 Q 1684 1008 1684 984 V 935 Q 1684 911 1701 894',
  'L 1724 871 Q 1750 845 1776 871 L 1918 1013 Q 1936 1031 1961 1031 H 1965 Q 1990 1031 2008 1013',
  'L 2057 964 Q 2074 947 2074 923 V 904 Q 2074 880 2091 863 L 2107 847 Q 2124 830 2148 830 H 2235',
].join(' ');

export function drawThames(world: SVGGElement): void {
  const svg = 'http://www.w3.org/2000/svg';
  const doc = world.ownerDocument;
  const group = doc.createElementNS(svg, 'g');
  group.setAttribute('data-geography-layer', 'thames');
  group.setAttribute('aria-hidden', 'true');
  group.setAttribute('pointer-events', 'none');

  const style = doc.createElementNS(svg, 'style');
  style.textContent = `@media (prefers-color-scheme: dark) {
    [data-geography-layer="thames"] {
      --atlas-thames-water: #243f54;
      --atlas-thames-edge: #36556a;
      --atlas-thames-ink: #b7d3de;
    }
  }`;
  group.append(style);

  for (const [main, stroke, width] of [
    [false, 'var(--atlas-thames-edge, #b9dbe9)', '46'],
    [true, 'var(--atlas-thames-water, #d4ebf6)', '42'],
  ] as const) {
    const bank = doc.createElementNS(svg, 'path');
    if (main) bank.setAttribute('data-river', 'thames');
    bank.setAttribute('d', thames);
    bank.setAttribute('fill', 'none');
    bank.setAttribute('stroke', stroke);
    bank.setAttribute('stroke-width', width);
    bank.setAttribute('stroke-linejoin', 'round');
    bank.setAttribute('stroke-linecap', 'round');
    group.append(bank);
  }

  for (const [x, y, angle] of [[244, 1114, -45], [1389.5, 804, 0]]) {
    const label = doc.createElementNS(svg, 'text');
    label.setAttribute('data-geography', 'river');
    label.setAttribute('x', String(x));
    label.setAttribute('y', String(y));
    if (angle) {
      label.setAttribute('transform', `rotate(${angle} ${x} ${y})`);
    } else {
      // Fits between the Tower pier and the north–south Windrush crossing.
      label.setAttribute('textLength', '86');
      label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('font-family', 'Georgia, serif');
    label.setAttribute('font-style', 'italic');
    label.setAttribute('font-size', angle ? '19' : '17');
    label.setAttribute('fill', 'var(--atlas-thames-ink, #43677d)');
    label.textContent = 'River Thames';
    group.append(label);
  }

  world.append(group);
}
