# London Station Practice development

Use Node.js 26.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run test:browser
node --test tests/first-recall.browser.ts tests/tube-study-scope.browser.ts tests/stop-new.browser.ts
node --test tests/tube-line-stats.browser.ts
node --test tests/study-order.browser.ts
node --test tests/document-load.browser.ts
node --test tests/atlas-lines.browser.ts tests/lines-tour.browser.ts
npm run test:recovery
node --test tests/tube-tour.browser.ts
```

The Tube tour plays both directions for every Underground station and verifies Stats after reload. The Lines tour uses local `dist/` and an independent list of station IDs to verify each line, whole networks and mixed selections. The geometry tests use the compact TfL route snapshots and projections under `source/`; these are test inputs, not runtime requests. See [network facts](NETWORK.md) for merge rules and service boundaries.

The production build type-checks the project and bundles the standalone static site into `dist/`. Serve that directory at the origin root; route `/stats` to `index.html` (as in `vercel.json`). Use HTTPS or localhost for the Web Locks and browser storage used to save progress.

`npm test` runs `tests/*.test.ts` with Node’s test runner. The browser and recovery suites use Chrome; set `CHROMIUM_PATH` to use another Chrome or Chromium executable, or `TUBE_TEST_URL` to exercise a site already running at its origin root.

Practice data stays in browser storage, separately for each direction under `tube-trainer:`. Progress and pending saves live in localStorage; IndexedDB holds only revision markers, and mode-specific Web Locks serialise writers.

## Personal study documents

The normal build contains no source PDF, rail artwork, or embedded map fonts. The independent schematic works without the publisher or document reader. On the public site by default (or locally with `#map`), the browser checks a pinned URL and SHA-256, lazy-loads PDF.js and a same-origin worker, then overlays station hit areas. Only the verified PDF is cached locally, independently of grades. A timeout, missing document, or different edition falls back to the schematic without changing the learner's data.

`tests/document-load.browser.ts` uses a synthetic document and controlled network failures. `tests/pdf-view.test.ts` uses a real worker and a generated PDF. For an optional private visual regression, put the matching September 2026 `standard-tube-map.pdf` in the parent directory outside the project and run `PDF_VIEWER_FIXTURE=tfl node --test tests/pdf-view.test.ts`. Never include the PDF or captures in a release. On a new edition, recheck all anchors, linked marks, colour conversion, hidden labels, and fare digits against the new document before changing the pin. The compact PDF.js path format is version-specific; run the same checks after an upgrade.

## Scheduling

FSRS uses one 10-minute learning step, one 10-minute relearning step and 0.9 requested retention. Only due cards enter Practice; every submission grades the card (Good for correct, Again for a miss or skip) and appends one attributed attempt. Legacy `retryQueue` metadata stays readable, including in pending saves, but never affects which cards are shown. A legacy Learning card's obsolete step is normalized only when it is graded, without changing its stored due date on load.

## Learning order

Only new enrolments use the bands in `src/study-order.ts`. The busiest Zone 1 hubs come first, then other major stations (including busy outer hubs), then many line or branch ends, and then local stops. The counts, fare zones and route memberships are frozen at build time. Bands contain at most 12 locations; the learner only sees stations from the current line selection. Within each band, shuffle unseen-in-both first, then previously enrolled in the other mode, and last the other mode’s latest five enrolments or attributed attempts. The band boundaries never move as cards are removed, so a recently seen central hub cannot drop behind the outer course.

The 2025 workbook supplies the annualised `En/Ex` estimate (column S), not unique passengers or interchange movements. It includes some boarding/alighting estimates rather than gate entries/exits. For 420 app locations, `source/study-counts.py` resolves names against exact catalogue IDs and matches workbook modes to line memberships, with documented aliases for ambiguous names. It keeps the largest estimate where multiple rows map to the same location rather than adding potentially overlapping counts. For example, the workbook groups Bank and Monument; the figure is assigned to Bank, while Monument is ranked as a central interchange without an independent count. The other Paddington and Cutty Sark likewise have no numeric row assigned.[1]

The workbook does not cover Thameslink, trams, cable car or river; shared locations can still use their count from a covered service. Uncounted locations use fare zones, route connections and curated landmarks or route endpoints, not inferred passenger volumes. River bands start at central landmark piers, then other useful stops, route ends and local piers; see the route evidence in [Network facts](NETWORK.md#sources-and-scope).

To check the generated file without changing it (Python 3, Node 26 and curl; pass a local workbook as a positional argument to work offline):

```bash
set -o pipefail
python3 source/study-counts.py | cmp - src/study-counts.ts
```

## Sources

[1] Transport for London, [2025 annualised station entry and exit counts](https://crowding.data.tfl.gov.uk/Annual%20Station%20Counts/2025/AC2025_AnnualisedEntryExit_public.xlsx), sheet `AC25_v08.2_E9_annualised`, workbook version `v08.2 2026-07-06`, SHA-256 `041dcf60d6f2afb07e526e34bebfffb811839a609fc07286a2a5aa1c548b1fdb`.
