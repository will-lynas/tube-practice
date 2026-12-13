import type { Point } from './layout-stations.ts';

// A trail lists consecutive adjacent stops, not services. Repeated edges in the
// TfL journeys are collapsed; every geometry edge below is drawn exactly once.
// Line hues evoke the familiar Underground palette, adjusted for the warm canvas.
export const lineDesign = {
  metropolitan: {color:'#832652', trails:[
    'UXB HGD ICK RSP RSM EAE RYL WHW HOH NKP PRD WYP FYR BST GPS ESQ KSX FCN BBN MGT LVT ALD',
    'AMS CAL CYD RKW MPK NOW NWH PNR NHA HOH', 'CSM CAL', 'MPK CXY WAF', 'WYP WIG FYR',
  ]},
  'hammersmith-city': {color:'#c06c8b', trails:[
    'HSC GHK SBM WLA LRD LAD WSP RYO PAH ERC BST GPS ESQ KSX FCN BBN MGT LVT ADE WPL SGN MED BWR BBB WHM PLW UPK EHM BKG',
  ]},
  circle: {color:'#b48800', trails:[
    'ERC BST GPS ESQ KSX FCN BBN MGT LVT ALD TWH MMT CST MSH BKF TMP EMB WSM SJP VIC SSQ SKS GTR HSK NHG BWT PAC ERC',
    'HSC GHK SBM WLA LRD LAD WSP RYO PAH ERC',
  ]},
  district: {color:'#16845a', trails:[
    'UPM UPB HCH EPK DGE DGY BEC UPY BKG EHM UPK PLW WHM BBB BWR MED SGN WPL ADE TWH MMT CST MSH BKF TMP EMB WSM SJP VIC SSQ SKS GTR ECT WKN BSC HSD RVP SFB TNG GBY KWG RMD',
    'ERC PAC BWT NHG HSK ECT WBN FBY PSG PYB EPY SFS WIP WIM', 'ECT KOY', 'EBY ECM ACT CWP TNG',
  ]},
  piccadilly: {color:'#25428c', trails:[
    'CKS OAK SGT ASG BDS WOG TPN MRH FPK ASL HWY CAR KSX RSQ HBN CGN LSQ PCC GPK HPC KNB SKS GTR ECT BSC HSD TNG ACT SEA NFD BOS OSY HWE HWC HWT HNX HRC HR5',
    'ACT ECM NEN PKR ALP SUT SUH SHH RYL EAE RSM RSP ICK HGD UXB', 'HNX HR4 HRC',
  ]},
  bakerloo: {color:'#97562f', trails:[
    'HAW KEN SKT NWY WYC SGP HSN WJN KSL QPS KPK MVL WKA PAC ERB MYB BST RGP OXC PCC CHX EMB WLO LBN EAC',
  ]},
  central: {color:'#d73737', trails:[
    'WRP RSG SRP NHT GFD PVL HGR NAN EAN WCY SBC HPK NHG QWY LGT MBA BND OXC TCR HBN CHL SPU BNK LVT BLG MED STD LYN LYS SNB SWF WOF BKH LGN DBN THB EPG',
    'EBY WTA NAN', 'LYS WSD RBG GTH NBP BKE FLP HLT GGH CWL RVY WOF',
  ]},
  jubilee: {color:'#78858d', trails:[
    'STM CPK QBY KBY WYP NDN DOH WIG KBN WHP FYR SWC SJW BST BND GPK WSM WLO SWK LNB BMY CWR CYF NGW CGT WHM STD',
  ]},
  northern: {color:'#242a2e', trails:[
    'EGW BTK CND HCL BTX GGN HTD BZP CFM CTN MTC EUS WRR GDG TCR LSQ CHX EMB WLO KNG OVL SKW CPN CPC CPS BLM TBC TBY CSD SWN MDN',
    'HBT TAW WOP WFN FYC EFY HGT ACY TFP KSH CTN EUS KSX AGL ODS MGT BNK LNB BOR EAC KNG UGST SUST', 'MHL FYC',
  ]},
  victoria: {color:'#138dc2', trails:[
    'WWL BLR TMH SVS FPK HAI KSX EUS WRR OXC GPK VIC PCO VXL SKW BXN',
  ]},
  'waterloo-city': {color:'#319e8f', trails:['BNK WLO']},
} as const;

// Authored bends (in the order of the key). The named station joins and these
// virtual vertices use the same 45°/90° grid. No bend is a service stop.
export const corners: Readonly<Record<string, readonly Point[]>> = {
  // Northwest approach and the three distinct paths between Wembley and Finchley.
  'CYD-RKW':[[263,91]],
  'RYL-WHW':[[404,306]], 'WYP-FYR':[[646,349],[748,451]],
  'WYP-WIG':[[652,306]], 'WIG-FYR':[[791,445]],
  'WYP-NDN':[[675,306]], 'WIG-KBN':[[720,401]],
  'FYR-BST':[[842,502]], 'SWC-SJW':[[791,506]], 'SJW-BST':[[842,557]],
  'WSP-RYO':[[614,582]], 'RYO-PAH':[[642,582],[673,551]],
  'PAH-ERC':[[750,551]], 'PAC-ERC':[[744,587]],
  // West London and the airport loop.
  'NHT-GFD':[[224,432]], 'PKR-NEN':[[346,598]],
  'EBY-ECM':[[272,679],[307,714]], 'ACT-CWP':[[394,734]], 'CWP-TNG':[[432,734]],
  'HSD-TNG':[[573,783],[481,783]],
  'BSC-WKN':[[644,758]], 'WKN-ECT':[[683,785]], 'ECT-KOY':[[658,706]],
  'HSK-GTR':[[734,734],[734,790]], 'ECT-GTR':[[750,798]],
  'HR4-HRC':[[151,1041],[136,1026]], 'HNX-HR4':[[196,1030]], 'HRC-HR5':[[87,1041]],
  // Bakerloo and Jubilee through the West End.
  'KSL-QPS':[[560,521],[584,545]], 'MVL-WKA':[[647,545]], 'WKA-PAC':[[697,574]], 'PAC-ERB':[[710,597],[733,620]],
  'MYB-BST':[[788,620]], 'BST-RGP':[[880,604]],
  'OXC-PCC':[[919,688]], 'PCC-CHX':[[956,716]], 'CHX-EMB':[[995,791]],
  'BST-BND':[[842,626],[845,629]], 'BND-GPK':[[845,713]], 'GPK-WSM':[[936,804]],
  // Inner loop and City: avoid false stops on the long non-serving links.
  'NHG-QWY':[[731,673]], 'FCN-BBN':[[1168,642]],
  'TWH-ADE':[[1358,679]], 'TWH-ALD':[[1358,720]], 'CST-MSH':[[1216,796]],
  'BKF-TMP':[[1132,796],[1122,806]], 'CHL-SPU':[[1149,673]], 'BNK-LVT':[[1280,650]],
  'LVT-BLG':[[1322,600]], 'BLG-MED':[[1568,600]],
  'MED-STD':[[1610,613]], 'WHM-STD':[[1832,587]],
  'BNK-WLO':[[1192,738],[1174,738],[1046,866],[1020,866]],
  // Northern approaches and the twin West End / City alignments.
  'CFM-CTN':[[995,435]], 'CTN-MTC':[[970,475]], 'MTC-EUS':[[970,494]],
  'EUS-KSX':[[1045,519]],
  'AGL-ODS':[[1174,566]], 'ODS-MGT':[[1225,617]],
  'MGT-BNK':[[1225,683]],
  'BOR-EAC':[[1236,904],[1179,961]], 'EAC-KNG':[[1054,1000]],
  'KNG-OVL':[[1007,1003]], 'KNG-UGST':[[996,986]],
  'SUST-UGST':[[829,1016],[912,1016]],
  // Crossings north of King's Cross and the long Victoria diagonals.
  'CAR-KSX':[[1092,489]], 'OAK-CKS':[[1190,149]],
  'HAI-KSX':[[1190,478],[1102,566]], 'KSX-RSQ':[[1092,587],[1082,597]],
  'CGN-LSQ':[[1039,716]],
  'PCC-GPK':[[868,716]], 'KNB-SKS':[[783,801]],
  'WRR-OXC':[[987,605]], 'OXC-GPK':[[866,726]],
  'PCO-VXL':[[858,963]],
  // Thames and Docklands.
  'WSM-WLO':[[940,806]], 'SWK-LNB':[[1144,876],[1204,816]], 'LNB-BMY':[[1296,876]],
  'CYF-NGW':[[1651,876],[1702,927],[1722,927]],
  'LGN-DBN':[[1734,155]], 'THB-EPG':[[1790,99]],
  'CWL-GGH':[[1866,201]], 'GGH-HLT':[[1920,255]], 'BKE-NBP':[[1920,320],[1879,361]],
};

