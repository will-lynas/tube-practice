# Network facts

The index contains **26 lines and 537 distinct selectable locations**: the original 272 Tube locations and 265 new ones. The data modules do not import the app or geometry. `src/network-codes.ts` lists **all final canonical codes for each line**, sorted by code, not in running order. Print the complete list with:

```sh
node --input-type=module -e "import {lines} from './src/network.ts'; for (const {id,codes} of lines) console.log(id, codes.length, codes.join(' '));"
```

| Group | Counts by line (not additive across interchanges) |
| --- | --- |
| Underground | Bakerloo 25 · Central 49 · Circle 36 · District 60 · Hammersmith & City 29 · Jubilee 27 · Metropolitan 35 · Northern 52 · Piccadilly 53 · Victoria 16 · Waterloo & City 2 |
| Overground | Liberty 3 · Lioness 19 · Mildmay 28 · Suffragette 13 · Weaver 25 · Windrush 29 |
| Other rail | Elizabeth 41 · DLR 45 · Thameslink 65 · Trams 39 · Cable Car 2 |
| River | RB1 19 · RB4 2 · RB6 24 · Woolwich Ferry 2 (26 distinct piers across the four routes) |

## Sources and scope

- **Station IDs and memberships:** TfL Unified API [Line endpoint](https://api.tfl.gov.uk/swagger/ui/index.html#!/Line), `/Line/{id}/Route/Sequence/inbound`, `/Line/{id}/Route/Sequence/outbound`, and `/Line/{id}/StopPoints`. Use the station-level union of `stopPointSequences` (`stationId`, not a platform ID) and `orderedLineRoutes[].naptanIds`. StopPoints metadata supplies names and fare zones, not route membership: some Thameslink StopPoints never occur in its sequences, and tram and river StopPoints include individual platforms/berths. No parent hubs or platform codes become quiz locations.
- **Thameslink:** use named stops on TfL's [September 2026 standard map and station index](https://content.tfl.gov.uk/standard-tube-map.pdf), checked against the [large-print map](https://content.tfl.gov.uk/large-print-tube-map.pdf), not the system-wide rail map or a journey planner. Midland Main Line through Elstree & Borehamwood (including Brent Cross West); Great Northern through Finsbury Park, New Southgate, Oakleigh Park and New Barnet. Alexandra Palace and Harringay appear in the API but are not Thameslink dots on this map. The central tunnel serves King's Cross/St Pancras, Farringdon, City Thameslink and Blackfriars. South limits are the full Sutton/Wimbledon loop via Elephant & Castle, Coulsdon South via London Bridge and East Croydon, Orpington and Swanley via Denmark Hill and Bickley, and Dartford via Greenwich, Abbey Wood and Slade Green. The published "Towards" arrows do not add stations. `thameslinkMapScope` in the fixture lists each raw ID by branch, not track edges.
- **Elizabeth, DLR, Overground, tram, cable:** full Route/Sequence coverage, checked against the standard map: Reading, Shenfield, Abbey Wood and all three Heathrow terminal locations; all six named Overground lines, DLR services, tram branches and the town-centre loop, and both cable car terminals. Cross-mode rail and tram locations that have different names are not collapsed by proximity.
- **Rivers:** TfL [RB1](https://tfl.gov.uk/river-bus/route/rb1), [RB4](https://tfl.gov.uk/river-bus/route/rb4), [RB6](https://tfl.gov.uk/river-bus/route/rb6), [Woolwich Ferry](https://tfl.gov.uk/modes/river/woolwich-ferry), and operator [route map](https://www.thamesclippers.com/plan-your-journey/route-map) and [timetable effective 9 November 2026](https://www.thamesclippers.com/media/0bsihnsk/winter-timetable-from-9-november2026-v2.pdf). The listed TfL routes cover all 24 operator piers, plus both separate Woolwich Ferry terminals. The operator timetable footnotes separately confirm a Rotherhithe call on both weekday directions of RB1 and both weekend directions of RB6 (between Canary Wharf and Greenland (Surrey Quays)); use the same `930GNEL` as RB4. That adds one membership to each of RB1 and RB6 vs the supplied TfL sequences, not a new location. Selectable services follow the TfL River Bus API; other services do not add any piers. No sightseeing/special-event service or separate berth is included.
- **Zones:** every canonical code has an entry. The 272 Tube values come from the Unified API route sequences and were cross-checked against StopPoints. Others use `/StopPoints`' numeric `Zone` field; `+` and `/` remain distinct. An empty duplicate field does not override a measured one (e.g. Clapham Junction uses `2` from `910GCLPHMJC`; `910GCLPHMJ1` has no zone in the API). Blank means outside numbered zones (e.g. Reading and Shenfield) or special fare (e.g. Watford Junction, tram-only stops, cable car and river). Shared stations keep the rail zone; Heathrow keeps `6` even where mode-specific prices apply. These tags are not a fare calculator.

- **River practice overlay:** In the document view, the browser builds a temporary water mask in memory from the verified publisher PDF and connects the existing manually placed pier hit points through that mask in the factual service order from `src/river.ts`. No river vectors, sampled control points, or PDF artwork are bundled for this overlay; the computed paths are not persisted. The independent schematic uses its own original river geometry. Neither view is a navigational chart.

## Identity decisions

- The complete raw-to-canonical crosswalk is `mergedIds` in [`source/network-facts.json`](source/network-facts.json). It is explicit, never a case- or name-based join. Same-named Underground interchanges use existing exact Tube IDs, including Elizabeth Paddington → `940GZZLUPAC` (not `940GZZLUPAH`) and national rail King's Cross/St Pancras variants → `940GZZLUKSX`. Both original Paddingtons and all other original Tube locations and names are untouched.
- Explicit complex aliases: Clapham Junction → `910GCLPHMJ1`; Shadwell → `940GZZDLSHA`; Custom House → `940GZZDLCUS`; Abbey Wood → `910GABWDXR`; Woolwich Arsenal → `940GZZDLWLA`; Greenwich → `940GZZDLGRE`; Mitcham Junction → `910GMITCHMJ`; West/East Croydon → `910GWCROYDN` / `910GECROYDN`; Canary Wharf (Jubilee, Elizabeth, DLR) → `940GZZLUCYF`. Wimbledon merges with existing `940GZZLUWIM`. Two Mildmay raw Clapham Junction IDs and pairs of Elizabeth Paddington/Liverpool Street IDs are duplicates, not additional selectable locations.
- Distinct: Tube Bethnal Green and Weaver Bethnal Green `910GBTHNLGR`; Tube West Hampstead, Mildmay `910GWHMDSTD`, and Thameslink `910GWHMPSTM`. Qualifiers disambiguate the added rows without changing the existing Tube rows. Elizabeth Woolwich `910GWOLWXR` stays separate from Woolwich Arsenal and all Woolwich piers. North Greenwich (Tube) and Greenwich Peninsula (Cable Car) are separate, as are Royal Victoria and Royal Docks (Cable Car), and all piers are separate from rail. Don't merge Bow Road with Bow Church, Tower Hill with Tower Gateway, or Poplar with Canary Wharf. No fabricated IDs.

The only expansion beyond the supplied TfL route sequence memberships is the operator-confirmed Rotherhithe timing noted above. The compact offline fixture retains raw per-line membership (including all out-of-scope Thameslink IDs), scope decisions, operator additions, merges and source zone fields; the tests compare it with the independently frozen canonical index. The fixture has no coordinates, artwork, routing paths or other map exports.

```sh
node --test tests/network-data.test.ts
npm run typecheck
```
