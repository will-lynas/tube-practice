# Tube schematic and data

Powered by TfL Open Data  
Contains OS data © Crown copyright and database rights 2016  
Geomni UK Map data © and database rights [2019].

Station and route facts come from the [TfL Unified API](https://api.tfl.gov.uk/), under the [Transport Data Service terms](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service). This is an independent study tool, not an official TfL app or a journey planner.

## Data and design

- Source: `https://api.tfl.gov.uk/Line/{lineId}/Route/Sequence/{direction}` for all 11 Underground lines, inbound and outbound. The union of the `orderedLineRoutes[].naptanIds` and `stopPointSequences[].stopPoint[]` IDs gives 272 stations. Aggregated `stations` records are not used; the map preserves both Paddingtons, Hammersmiths and Edgware Roads, and separate Bank and Monument points. Nine Elms and Battersea Power Station retain their exact non-`LU` NaPTAN codes.
- The Underground has 379 consecutive-stop pairs, counted once per line regardless of direction. All 11 Underground lines are selected by default.
- In practice, one outline groups the symbols of a station. Paddington has two Underground stop IDs but one name on the diagram: any of its four symbols counts as Paddington. Bank and Monument remain separate answers.
- Optional routes cover the six London Overground lines, the Elizabeth line, DLR, the part of Thameslink shown on the London diagram, London Trams, London Cable Car, River Bus services and Woolwich Ferry. A pier is a separate location from a station of the same name. When selected lines share a station, it counts once.
- The built-in schematic uses an independent grid. Distances, zone boundaries and river bends are illustrative, not for fare calculations or navigation. A crossing without a station mark does not imply an interchange. Walking links are not railway lines.

## Practice with the PDF

The public site opens the [standard Tube map](https://content.tfl.gov.uk/standard-tube-map.pdf) directly from TfL by default. The document is © Transport for London, September 2026. The reader hides names for recall; coloured lines remain visible for context. Your line selection determines which locations you can practise. Pier positions are additional schematic annotations, not surveyed locations.

The site does not host a copy of the PDF or its artwork. The browser checks the edition before displaying it and may cache it locally. If that edition cannot be opened, practice continues on the independent schematic. [Website terms](https://tfl.gov.uk/corporate/terms-and-conditions/website) · [TfL map licensing](https://tfl.gov.uk/info-for/business-and-advertisers/map-licensing).

## Verification

The project includes compact TfL data snapshots for offline testing. The checks compare the station lists, routes and plotted positions with source facts. The app does not fetch station data or map tiles at runtime.
