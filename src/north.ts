type Point = readonly [number, number];
type Route = { readonly line: string; readonly stops: readonly (string | Point)[] };

// Shared Tube and DLR locations resolve from their owning layers.
export const points: Readonly<Record<string, Point>> = {
  // Mildmay: both western arms and the cross-London arc.
  '910GSACTON': [486, 718], // South Acton
  '910GACTNCTL': [486, 611], // Acton Central
  '910GCLPHMJ1': [788, 1046], // Clapham Junction
  '910GCSEAH': [758, 855], // Imperial Wharf
  '910GKENR': [603, 439], // Kensal Rise
  '910GBRBYPK': [630, 412], // Brondesbury Park
  '910GBRBY': [666, 393], // Brondesbury, west of the Metropolitan crossing
  '910GWHMDSTD': [749, 393], // West Hampstead Overground, not the Tube or Thameslink
  '910GFNCHLYR': [791, 393], // Finchley Road & Frognal
  '910GHMPSTDH': [882, 377], // Hampstead Heath
  '910GGOSPLOK': [967, 377], // Gospel Oak, east of the Northern crossing
  '910GKNTSHTW': [1001, 411], // Kentish Town West
  '910GCMDNRD': [1039, 431], // Camden Road
  '910GCLDNNRB': [1156, 461], // Caledonian Road & Barnsbury, east of the Piccadilly crossing
  '910GCNNB': [1252, 461], // Canonbury
  '910GDALSKLD': [1390, 489], // Dalston Kingsland
  '910GHACKNYC': [1500, 489], // Hackney Central
  '910GHOMRTON': [1575, 489], // Homerton
  '910GHACKNYW': [1644, 489], // Hackney Wick

  // Windrush: East London spine, then southwest and southern branches.
  '910GDALS': [1372, 517], // Dalston Junction
  '910GHAGGERS': [1400, 541], // Haggerston
  '910GHOXTON': [1400, 566], // Hoxton
  '910GSHRDHST': [1408, 610], // Shoreditch High Street
  '910GWAPPING': [1440, 782], // Wapping
  '910GRTHERHI': [1440, 846], // Rotherhithe
  '910GSURREYQ': [1440, 935], // Surrey Quays
  '910GNWCRELL': [1492, 987], // New Cross (not New Cross Gate)
  '910GNEWXGTE': [1404, 1008], // New Cross Gate
  '910GBROCKLY': [1404, 1035], // Brockley
  '910GHONROPK': [1404, 1064], // Honor Oak Park
  '910GFORESTH': [1404, 1092], // Forest Hill
  '910GSYDENHM': [1404, 1120], // Sydenham
  '910GCRYSTLP': [1328, 1165], // Crystal Palace
  '910GPENEW': [1419, 1141], // Penge West
  '910GANERLEY': [1440, 1170], // Anerley
  '910GNORWDJ': [1440, 1192], // Norwood Junction
  '910GWCROYDN': [1440, 1242], // West Croydon
  '910GPCKHMQD': [1376, 999], // Queens Road Peckham
  '910GPCKHMRY': [1280, 1032], // Peckham Rye
  '910GDENMRKH': [1180, 1032], // Denmark Hill
  '910GCLPHHS': [983, 1046], // Clapham High Street
  '910GWNDSWRD': [902, 1046], // Wandsworth Road

  // Weaver: City approach, Lea Valley forks, and the Chingford arm.
  '910GBTHNLGR': [1500, 555], // Bethnal Green Overground, not Central line
  '910GCAMHTH': [1500, 533], // Cambridge Heath
  '910GLONFLDS': [1519, 506], // London Fields
  '910GHAKNYNM': [1500, 450], // Hackney Downs
  '910GRCTRYRD': [1450, 450], // Rectory Road
  '910GSTKNWNG': [1390, 435], // Stoke Newington
  '910GSTMFDHL': [1301, 396], // Stamford Hill
  '910GBRUCGRV': [1262, 279], // Bruce Grove
  '910GWHHRTLA': [1262, 244], // White Hart Lane
  '910GSIVRST': [1262, 209], // Silver Street
  '910GEDMNGRN': [1262, 172], // Edmonton Green
  '910GBHILLPK': [1262, 132], // Bush Hill Park
  '910GENFLDTN': [1262, 88], // Enfield Town
  '910GSBURY': [1292, 142], // Southbury
  '910GTURKYST': [1317, 117], // Turkey Street
  '910GTHBLDSG': [1328, 75], // Theobalds Grove
  '910GCHESHNT': [1328, 40], // Cheshunt
  '910GCLAPTON': [1519, 409], // Clapton
  '910GSTJMSST': [1506, 345], // St James Street
  '910GWDST': [1530, 269], // Wood Street
  '910GHGHMSPK': [1564, 186], // Highams Park
  '910GCHINGFD': [1564, 123], // Chingford

  // Suffragette: the north-east arc and Barking Riverside extension.
  '910GUPRHLWY': [985, 340], // Upper Holloway
  '910GCROUCHH': [1118, 319], // Crouch Hill
  '910GHRGYGL': [1216, 319], // Harringay Green Lanes
  '910GSTOTNHM': [1307, 347], // South Tottenham
  '910GWLTHQRD': [1463, 369], // Walthamstow Queens Road
  '910GLEYTNMR': [1641, 420], // Leyton Midland Road
  '910GLYTNSHR': [1780, 470], // Leytonstone High Road
  '910GWNSTDPK': [1845, 535], // Wanstead Park
  '910GWDGRNPK': [1908, 598], // Woodgrange Park
  '910GBARKRIV': [2030, 775], // Barking Riverside
};

// Draw each common corridor once; branch paths begin at their shared station.
// Bends between stations keep the legs horizontal, vertical, or at 45 degrees.
export const routes: readonly Route[] = [
  { line: 'mildmay', stops: [ // Richmond arm
    '940GZZLURMD', '940GZZLUKWG', '940GZZLUGBY', [486, 777],
    '910GSACTON', '910GACTNCTL', [486, 556], '940GZZLUWJN',
  ] },
  { line: 'mildmay', stops: [ // Clapham Junction arm
    '940GZZLUWJN', [576, 498], [576, 577], [589, 590], '940GZZLUSBC', [589, 658],
    '940GZZLUKOY', [637, 734], '940GZZLUWBN', '910GCSEAH', [758, 1004], [788, 1034], '910GCLPHMJ1',
  ] },
  { line: 'mildmay', stops: [ // Willesden Junction to Stratford
    '940GZZLUWJN', '910GKENR', '910GBRBYPK', [649, 393], '910GBRBY', '910GWHMDSTD',
    '910GFNCHLYR', [818, 393], [834, 377], '910GHMPSTDH', '910GGOSPLOK',
    '910GKNTSHTW', [1021, 431], '910GCMDNRD', [1069, 431], [1099, 461], '910GCLDNNRB',
    '940GZZLUHAI', '910GCNNB', [1320, 461], [1348, 489], '910GDALSKLD',
    '910GHACKNYC', '910GHOMRTON', '910GHACKNYW', '940GZZLUSTD',
  ] },
  { line: 'windrush', stops: [ // Highbury & Islington to West Croydon
    '940GZZLUHAI', '910GCNNB', [1270, 461], [1326, 517], '910GDALS', [1388, 517], [1400, 529],
    '910GHAGGERS', '910GHOXTON', [1400, 602], '910GSHRDHST', '940GZZLUWPL', '940GZZDLSHA',
    '910GWAPPING', '910GRTHERHI', '940GZZLUCWR', '910GSURREYQ', [1440, 956], [1404, 992],
    '910GNEWXGTE', '910GBROCKLY', '910GHONROPK', '910GFORESTH', '910GSYDENHM', [1404, 1126],
    '910GPENEW', [1440, 1162], '910GANERLEY', '910GNORWDJ', '910GWCROYDN',
  ] },
  { line: 'windrush', stops: [ // New Cross spur
    '910GSURREYQ', '910GNWCRELL',
  ] },
  { line: 'windrush', stops: [ // Crystal Palace spur
    '910GSYDENHM', [1359, 1165], '910GCRYSTLP',
  ] },
  { line: 'windrush', stops: [ // South London line to Clapham Junction
    '910GSURREYQ', '910GPCKHMQD', [1343, 1032], '910GPCKHMRY', '910GDENMRKH', [1072, 1032],
    [1058, 1046], '910GCLPHHS', '910GWNDSWRD', '910GCLPHMJ1',
  ] },
  { line: 'weaver', stops: [ // Liverpool Street to Enfield Town
    '940GZZLULVT', [1337, 585], [1481, 585], [1500, 566], '910GBTHNLGR', '910GCAMHTH',
    [1500, 525], '910GLONFLDS', [1539, 486], [1539, 467], [1522, 450], '910GHAKNYNM',
    '910GRCTRYRD', [1405, 450], '910GSTKNWNG', [1366, 411], [1316, 411], '910GSTMFDHL',
    [1262, 357], '940GZZLUSVS', '910GBRUCGRV', '910GWHHRTLA', '910GSIVRST',
    '910GEDMNGRN', '910GBHILLPK', '910GENFLDTN',
  ] },
  { line: 'weaver', stops: [ // Cheshunt arm
    '910GEDMNGRN', '910GSBURY', '910GTURKYST', [1328, 106], '910GTHBLDSG', '910GCHESHNT',
  ] },
  { line: 'weaver', stops: [ // Chingford arm
    '910GHAKNYNM', [1519, 431], '910GCLAPTON', [1519, 358], '910GSTJMSST', '940GZZLUWWL',
    '910GWDST', [1564, 235], '910GHGHMSPK', '910GCHINGFD',
  ] },
  { line: 'suffragette', stops: [
    '910GGOSPLOK', [967, 358], '910GUPRHLWY', [1006, 319], '910GCROUCHH', '910GHRGYGL', [1236, 319],
    [1264, 347], '910GSTOTNHM', [1373, 347], '940GZZLUBLR', [1451, 369], '910GWLTHQRD',
    [1554, 369], [1605, 420], '910GLEYTNMR', [1660, 420], [1677, 403], [1750, 403],
    [1760, 413], [1760, 450], '910GLYTNSHR', '910GWNSTDPK',
    '910GWDGRNPK', '940GZZLUBKG', [1952, 697], '910GBARKRIV',
  ] },
];
