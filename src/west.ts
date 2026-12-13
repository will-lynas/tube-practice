type Point = readonly [number, number];
type Route = { readonly line: string; readonly stops: readonly (string | Point)[] };

// Only the extra stations owned here; Tube and Custom House anchors are shared.
export const points: Readonly<Record<string, Point>> = {
  // Liberty and its Romford interchange with Elizabeth.
  '910GROMFORD': [2014, 418],
  '910GEMRSPKH': [2104, 446],

  // Lioness north of the Bakerloo corridor, then east of Queen's Park.
  '910GWATFJDC': [560, 30],
  '910GWATFDHS': [560, 66],
  '910GBUSHYDC': [560, 102],
  '910GCRPNDPK': [560, 138],
  '910GHTCHEND': [560, 174],
  '910GHEDSTNL': [560, 210],
  '910GKLBRNHR': [681, 519],
  '910GSHMPSTD': [767, 519],

  // Elizabeth's long west approach and short Ealing–Acton section.
  '910GRDNGSTN': [45, 325],
  '910GTWYFORD': [45, 365],
  '910GMDNHEAD': [45, 405],
  '910GTAPLOW': [45, 445],
  '910GBNHAM': [45, 485],
  '910GSLOUGH': [45, 525],
  '910GLANGLEY': [45, 565],
  '910GIVER': [45, 605],
  '910GWDRYTON': [104, 652],
  '910GHAYESAH': [159, 652],
  '910GSTHALL': [187, 652],
  '910GHANWELL': [215, 652],
  '910GWEALING': [244, 652],
  '910GACTONML': [411, 590],

  // Elizabeth beyond Stratford; Romford is shared with Liberty above.
  '910GMRYLAND': [1790, 433],
  '910GFRSTGT': [1822, 418],
  '910GMANRPK': [1854, 418],
  '910GILFORD': [1886, 418],
  '910GSVNKNGS': [1918, 418],
  '910GGODMAYS': [1950, 418],
  '910GCHDWLHT': [1982, 418],
  '910GGIDEAPK': [2050, 382],
  '910GHRLDWOD': [2086, 346],
  '910GBRTWOOD': [2122, 310],
  '910GSHENFLD': [2160, 244],

  // Woolwich is distinct from Woolwich Arsenal. Abbey Wood is shared with Thameslink.
  '910GWOLWXR': [1955, 1080],
  '910GABWDXR': [2018, 1120],
};

// Each edge of a branching line is drawn exactly once.
export const routes: readonly Route[] = [
  {
    line: 'liberty',
    stops: ['910GROMFORD', [2052, 418], [2080, 446], '910GEMRSPKH', '940GZZLUUPM'],
  },
  {
    line: 'lioness',
    stops: [
      '910GWATFJDC', '910GWATFDHS', '910GBUSHYDC', '910GCRPNDPK', '910GHTCHEND', '910GHEDSTNL',
      // Use the physical Tube anchors throughout; the renderer supplies the parallel offset.
      '940GZZLUHAW', '940GZZLUKEN', '940GZZLUSKT', '940GZZLUNWY', '940GZZLUWYC', '940GZZLUSGP',
      '940GZZLUHSN', '940GZZLUWJN', '940GZZLUKSL', '940GZZLUQPS', [618, 519],
      '910GKLBRNHR', '910GSHMPSTD', '940GZZLUEUS',
    ],
  },
  {
    line: 'elizabeth', // Reading through Whitechapel. The branch routes start at their junctions.
    stops: [
      '910GRDNGSTN', '910GTWYFORD', '910GMDNHEAD', '910GTAPLOW', '910GBNHAM', '910GSLOUGH',
      '910GLANGLEY', '910GIVER', [45, 627], [70, 652], '910GWDRYTON', '910GHAYESAH',
      '910GSTHALL', '910GHANWELL', '910GWEALING', '940GZZLUEBY', [334, 590], '910GACTONML',
      [540, 590], [567, 563], [640, 563], [664, 587], '940GZZLUPAC',
      // Take the corridor south of the Bakerloo stops, north of the Central line.
      [728, 605], [728, 629], [745, 646], [818, 646], '940GZZLUBND',
      [865, 653], [975, 653], '940GZZLUTCR', [1052, 616], '940GZZLUFCN',
      [1164, 594], [1232, 594], '940GZZLULVT', [1324, 598], [1396, 598], '940GZZLUWPL',
    ],
  },
  {
    line: 'elizabeth', // Airport stem and Terminal 4; splay the two tracks beside Piccadilly.
    stops: ['910GHAYESAH', [159, 956], [136, 979], '940GZZLUHRC', [155, 992], [185, 1022], '940GZZLUHR4'],
  },
  {
    line: 'elizabeth',
    stops: ['940GZZLUHRC', [136, 1011], [106, 1041], '940GZZLUHR5'],
  },
  {
    line: 'elizabeth', // The northeast branch flattens out toward Romford.
    stops: [
      '940GZZLUWPL', [1460, 622], [1548, 622], [1658, 512], [1711, 512], '940GZZLUSTD',
      '910GMRYLAND', [1805, 418], '910GFRSTGT', '910GMANRPK', '910GILFORD', '910GSVNKNGS',
      '910GGODMAYS', '910GCHDWLHT', '910GROMFORD', '910GGIDEAPK', '910GHRLDWOD', '910GBRTWOOD',
      [2160, 272], '910GSHENFLD',
    ],
  },
  {
    line: 'elizabeth', // Run south of the DLR dock corridor, then turn at Custom House.
    stops: [
      '940GZZLUWPL', [1542, 744], [1542, 818], '940GZZLUCYF', [1680, 876],
      [1711, 845], [1927, 845], '940GZZDLCUS', '910GWOLWXR', [1955, 1097], [1978, 1120], '910GABWDXR',
    ],
  },
];
