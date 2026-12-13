// Independent schematic over the shared atlas grid. Tube interchange anchors live
// in the Tube layer; the similarly named cable terminals are separate places.
export const points: Readonly<Record<string, readonly [number, number]>> = {
  // City approaches and Poplar triangle
  '940GZZDLTWG': [1380, 756],
  '940GZZDLSHA': [1440, 744],
  '940GZZDLLIM': [1492, 744],
  '940GZZDLWFE': [1564, 782],
  '940GZZDLPOP': [1600, 795],
  '940GZZDLWIQ': [1578, 830],
  '940GZZDLBLA': [1670, 795],
  '940GZZDLEIN': [1730, 795],

  // Stratford's two southern approaches and International spur
  '940GZZDLALL': [1640, 729],
  '940GZZDLLDP': [1640, 701],
  '940GZZDLDEV': [1640, 673],
  '940GZZDLBOW': [1640, 623],
  '940GZZDLPUD': [1686, 556],
  '940GZZDLSIT': [1692, 447],
  '940GZZDLSHS': [1783, 513],
  '940GZZDLABR': [1818, 548],
  '940GZZDLSTL': [1808, 731],

  // Isle of Dogs and the Greenwich crossing
  '940GZZDLHEQ': [1600, 904],
  '940GZZDLSOQ': [1600, 930],
  '940GZZDLCLA': [1600, 956],
  '940GZZDLMUD': [1600, 992],
  '940GZZDLISL': [1600, 1034],
  '940GZZDLCUT': [1600, 1089],
  '940GZZDLGRE': [1600, 1120],
  '940GZZDLDEP': [1600, 1144],
  '940GZZDLELV': [1600, 1168],
  '940GZZDLLEW': [1600, 1192],

  // North dock, Beckton hook, and the south dock airport approach
  '940GZZDLRVC': [1890, 817],
  '940GZZDLCUS': [1955, 817],
  '940GZZDLPRE': [1990, 817],
  '940GZZDLRAL': [2025, 817],
  '940GZZDLBPK': [2060, 817],
  '940GZZDLCYP': [2095, 817],
  '940GZZDLGAL': [2138, 776],
  '940GZZDLBEC': [2138, 740],
  '940GZZDLWSV': [1872, 898],
  '940GZZDLPDK': [1919, 898],
  '940GZZDLLCA': [1970, 898],
  '940GZZDLKGV': [2010, 950],
  '940GZZDLWLA': [1904, 1120],
  '940GZZALRDK': [1868, 831],
  '940GZZALGWP': [1787, 912],
};

export const routes: readonly { readonly line: string; readonly stops: readonly (string | readonly [number, number])[] }[] = [
  // North dock through route, with the Tower Gateway turnback split at Shadwell.
  { line: 'dlr', stops: [
    '940GZZLUBNK', [1252, 710], [1360, 710], [1394, 744], '940GZZDLSHA', '940GZZDLLIM',
    [1526, 744], '940GZZDLWFE', [1577, 795], '940GZZDLPOP', '940GZZDLBLA',
    '940GZZDLEIN', [1787, 795], [1809, 817], '940GZZLUCGT', '940GZZDLRVC',
    '940GZZDLCUS', '940GZZDLPRE', '940GZZDLRAL', '940GZZDLBPK', '940GZZDLCYP',
    [2110, 817], [2138, 789], '940GZZDLGAL', '940GZZDLBEC',
  ] },
  { line: 'dlr', stops: ['940GZZDLTWG', [1428, 756], '940GZZDLSHA'] },

  // Poplar triangle: show the station sequence rather than a skip-stop service.
  { line: 'dlr', stops: [
    '940GZZDLWFE', [1564, 816], '940GZZDLWIQ', [1600, 852], '940GZZLUCYF', '940GZZDLHEQ',
    '940GZZDLSOQ', '940GZZDLCLA', '940GZZDLMUD', '940GZZDLISL', '940GZZDLCUT',
    '940GZZDLGRE', '940GZZDLDEP', '940GZZDLELV', '940GZZDLLEW',
  ] },
  { line: 'dlr', stops: ['940GZZDLPOP', [1600, 808], '940GZZDLWIQ'] },
  { line: 'dlr', stops: [
    '940GZZDLPOP', [1640, 755], '940GZZDLALL', '940GZZDLLDP', '940GZZDLDEV',
    '940GZZDLBOW', [1640, 602], '940GZZDLPUD', [1734, 508], '940GZZLUSTD',
  ] },

  // Offset from the Jubilee spine between Stratford, West Ham and Canning Town.
  { line: 'dlr', stops: [
    '940GZZDLSIT', '940GZZLUSTD', [1759, 489], '940GZZDLSHS', '940GZZDLABR',
    [1853, 583], [1853, 621], '940GZZLUWHM', [1808, 666], '940GZZDLSTL',
    [1808, 793], '940GZZLUCGT', [1832, 886], [1844, 898], '940GZZDLWSV',
    '940GZZDLPDK', '940GZZDLLCA', [1986, 898], [2010, 922], '940GZZDLKGV',
    [2010, 964], [1904, 1070],
    '940GZZDLWLA',
  ] },
  { line: 'london-cable-car', stops: ['940GZZALGWP', '940GZZALRDK'] },
];
