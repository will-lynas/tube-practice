// Authored schematic coordinates: positions encode sequence and connections,
// not geographic distance. Suffixes are the exact NaPTAN station identifiers.
export type Point = readonly [x: number, y: number];
export const stationPoints: Readonly<Record<string, Point>> = {
  // Circle: broad, level south side; two connected Paddington complexes.
  ERC:[765,566], BST:[842,566], GPS:[905,566], ESQ:[947,566], KSX:[1092,566], FCN:[1142,616], BBN:[1181,642], MGT:[1225,642], LVT:[1280,642], ALD:[1326,688],
  TWH:[1358,732], MMT:[1280,732], CST:[1260,752], MSH:[1190,796], BKF:[1150,796], TMP:[1080,806], EMB:[1010,806], WSM:[936,806], SJP:[897,806], VIC:[858,806], SSQ:[817,806], SKS:[783,806], GTR:[750,806], HSK:[710,710], NHG:[710,652], BWT:[710,619], PAC:[710,587],
  PAH:[690,551], RYO:[633,582], WSP:[605,591], LAD:[585,611], LRD:[566,630], WLA:[566,666], SBM:[566,688], GHK:[566,710], HSC:[548,728],
  // Crossings and streets in the central area.
  QWY:[748,673], LGT:[779,673], MBA:[812,673], BND:[845,673], OXC:[919,673], TCR:[995,673], HBN:[1082,673], CHL:[1128,673], SPU:[1170,694], BNK:[1236,694],
  ERB:[750,620], MYB:[777,620], RGP:[880,634], PCC:[947,716], CHX:[995,755], GPK:[858,726], HPC:[831,753], KNB:[808,776], LSQ:[995,716], CGN:[1048,707], RSQ:[1082,619],
  EUS:[995,519], WRR:[995,605], GDG:[995,638], AGL:[1150,566], ODS:[1202,594], BOR:[1236,891], EAC:[1093,961], LNB:[1236,816], SWK:[1126,876], WLO:[1010,876],
  // Bakerloo northwest and its straight shared railway corridor.
  HAW:[560,244], KEN:[560,278], SKT:[560,337], NWY:[560,366], WYC:[560,395], SGP:[560,424], HSN:[560,453], WJN:[560,482], KSL:[560,513], QPS:[592,545], KPK:[615,545], MVL:[637,545], WKA:[676,574], LBN:[1052,918],
  // West Ruislip crosses the Uxbridge line without a stop or transfer.
  WRP:[224,155], RSG:[224,259], SRP:[224,321], NHT:[224,391], GFD:[257,465], PVL:[309,517], HGR:[361,569], NAN:[444,652], EAN:[493,652], WCY:[541,652], SBC:[589,652], HPK:[655,652], WTA:[340,652], EBY:[272,652],
  // West London branches, including the short Olympia spur.
  ECM:[370,714], ACT:[370,758], CWP:[413,734], TNG:[456,758], SFB:[497,758], RVP:[536,758], HSD:[598,758], BSC:[635,758], WKN:[671,785], ECT:[710,758], KOY:[637,706],
  GBY:[456,807], KWG:[399,864], RMD:[358,905], WBN:[710,807], FBY:[710,842], PSG:[710,877], PYB:[710,938], EPY:[710,972], SFS:[710,1005], WIP:[710,1038], WIM:[710,1070],
  SEA:[348,780], NFD:[326,802], BOS:[304,824], OSY:[282,846], HWE:[260,868], HWC:[238,890], HWT:[217,911], HNX:[196,932], HRC:[136,992], HR4:[185,1041], HR5:[78,1041],
  SHH:[346,284], SUH:[346,334], SUT:[346,386], ALP:[346,441], PKR:[346,500], NEN:[370,622],
  // Metropolitan arms: upper main line, north-facing forks, level Harrow trunk.
  AMS:[90,91], CSM:[147,48], CAL:[190,91], CYD:[231,91], RKW:[299,127], MPK:[334,162], NOW:[367,195], NWH:[399,227], PNR:[432,260], NHA:[455,283], HOH:[478,306], CXY:[384,112], WAF:[430,112],
  UXB:[96,205], HGD:[133,205], ICK:[169,205], RSP:[205,205], RSM:[260,205], EAE:[303,205], RYL:[346,248], WHW:[423,306], NKP:[530,306], PRD:[602,306], WYP:[646,306],
  STM:[646,160], CPK:[646,201], QBY:[646,243], KBY:[646,276], NDN:[680,311], DOH:[703,334], WIG:[720,374], KBN:[732,413], WHP:[749,430], FYR:[791,451], SWC:[791,495], SJW:[815,530],
  // Northern approaches and the Mill Hill East branch.
  EGW:[715,155], BTK:[751,191], CND:[787,227], HCL:[823,263], BTX:[859,299], GGN:[895,335], HTD:[922,362], BZP:[949,389], CFM:[973,413], CTN:[995,450], MTC:[970,485],
  HBT:[1100,110], TAW:[1100,141], WOP:[1100,172], WFN:[1100,203], FYC:[1100,234], EFY:[1100,265], HGT:[1100,296], ACY:[1100,327], TFP:[1089,356], KSH:[1066,379], MHL:[1046,234],
  // Southern Northern and Victoria approaches; the Morden arm is one diagonal.
  KNG:[1010,1000], UGST:[942,986], SUST:[799,986], OVL:[1007,1038], SKW:[970,1075], CPN:[948,1097], CPC:[926,1119], CPS:[905,1140], BLM:[884,1161], TBC:[863,1182], TBY:[842,1203], CSD:[821,1224], SWN:[800,1245], MDN:[778,1267],
  PCO:[858,886], VXL:[890,995], BXN:[1020,1125],
  // Northern Piccadilly and Victoria interchanges.
  HAI:[1190,461], FPK:[1190,391], SVS:[1262,319], TMH:[1335,319], BLR:[1401,319], WWL:[1480,319],
  CAR:[1111,470], HWY:[1134,447], ASL:[1160,421], MRH:[1190,357], TPN:[1190,323], WOG:[1190,288], BDS:[1190,253], ASG:[1190,218], SGT:[1190,183], OAK:[1190,156], CKS:[1226,113],
  // Central northeast: stacked eastern main line and compact Hainault loop.
  BLG:[1520,600], MED:[1610,642], STD:[1734,489], LYN:[1734,425], LYS:[1734,361], SNB:[1734,313], SWF:[1734,258], WOF:[1734,201], BKH:[1734,181], LGN:[1734,159], DBN:[1761,128], THB:[1784,105], EPG:[1790,67],
  RVY:[1778,201], CWL:[1843,201], GGH:[1888,223], HLT:[1920,264], FLP:[1920,287], BKE:[1920,309], NBP:[1869,361], GTH:[1847,361], RBG:[1811,361], WSD:[1775,361],
  // Eastbound District / H&C and the Jubilee's sweep around the docks.
  ADE:[1395,642], WPL:[1440,642], SGN:[1512,642], BWR:[1670,642], BBB:[1765,642], WHM:[1832,642], PLW:[1862,642], UPK:[1892,642], EHM:[1922,642], BKG:[1952,642], UPY:[1976,618], BEC:[2000,594], DGY:[2024,570], DGE:[2048,546], EPK:[2073,521], HCH:[2098,496], UPB:[2123,471], UPM:[2148,446],
  CGT:[1832,817], NGW:[1740,909], CYF:[1600,876], CWR:[1440,876], BMY:[1340,876],
};
