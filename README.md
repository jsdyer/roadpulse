# Road Pulse

Compare dated road reports in Alberta, British Columbia, Manitoba, New Brunswick and Ontario. Explore Washington roadwork, travel estimates and crossings into BC. Public app: **https://coolcode.ca/roadpulse/**. Source: https://github.com/jsdyer/roadpulse.

<!-- coolcode:guide -->
Compare November closure mentions for Highway 3 across the province. Open a date to check its reports and compare the same month in 2021 and 2025.

In BC highway history choose Highway 1 under Province-wide road labels, then 2025. Open “Which opening estimates kept moving?” and choose DBC-73417. Read the four updates in order. The 1 pm PST estimate appeared twice before moving to 2 pm and then 6 pm. Click any timestamp for that date’s report. The actual reopening remains unknown.

Open BC highway history and select Highway 3 across BC. Choose Closure mentions, then download the 2006–25 annual counts. In 2017, 98 different report IDs mentioned closures on 77 dates. A closure mention alone cannot tell you how long traffic stopped. Search by ID to follow a report. Camera links for the Coquihalla and Fraser Canyon open a separate current view in Highway Frame.

Choose one of five provinces. Quick searches show matching counts and adapt to the selected comparison, including reports that disappeared. Each province has its own capture dates, map and event history. Try Highway 1 in BC, HWY-2 in Alberta, HWY-10 in Manitoba, bridge restrictions in New Brunswick or QEW in Ontario. Select a road segment, point or list entry to inspect the report and its schedule. Compare with an earlier capture to see changes. A missing report cannot confirm reopening. Check the provincial road service before travel.

DriveBC supplies the BC archive. Alberta, Manitoba, New Brunswick and Ontario use provincial 511 layers republished by Esri Canada. Ontario includes construction projects and event points. Manitoba combines matching event points and lines. Coverage and publisher categories differ, so counts cannot rank provincial road safety. Other road services are linked separately.

Heading back to BC? Under Washington & BC border, compare Peace Arch and Pacific Highway in the same lane type. On December 19, 2026 at 1:25 pm Washington time, the general waits were 35 and 15 minutes. With 10 extra minutes of driving, Pacific Highway would have saved about 10 minutes. At 20 extra minutes the trips would tie. Pick a saved check to try your own estimate, or use Check WSDOT now for a new reading.

Try Tacoma under Travel times, select a trip and choose a second route. Compare the minutes above each route’s average. On the map, narrow I-5 to one direction and choose a date within a project’s span.
<!-- /coolcode:guide -->

## Finding a report

On a provincial page, type a road, place or event ID and press Enter to open a matching report. Select a quick search again to remove it. The search shows the chosen capture time and any additional filters. Where a comparison is active, matching reports include both sides of that comparison. Use Previous and Next to step through the filtered order, then Show in list to return to that event. Use the provincial service for current travel information.

## Washington State

The top switch keeps the current Canadian filters, selected comparison and Washington controls in the same tab. Opening Washington directly skips loading the Canadian archive. Dates in Washington views use the reporting state’s local clock.

- [BC border waits](https://coolcode.ca/roadpulse/?view=washington) shows WSDOT samples heading into Canada. Compare general-purpose, NEXUS, truck or FAST truck lanes separately. A missing reading is unknown. A queue estimate excludes the drive to the crossing. A fresh check on the [public lane layer](https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoBorderCrossingTimes/FeatureServer/0) can show a range or lane status instead of a number. The two feeds can report at different times. Use StateRouteID, BorderCrossingDescription and BorderReadingTime when matching records. The app keeps the saved series intact.
- [Is the detour worth it?](https://coolcode.ca/roadpulse/?view=washington&from=I5&to=SR543&extra=10) compares the general-purpose queues at Peace Arch on I-5 and Pacific Highway on SR 543. Try Lynden on SR 539 or Sumas on SR 9, or change the lane type. Enter the extra drive for your whole trip on both sides of the border, excluding the queue. The shorter wait must offset that extra time to make the detour worthwhile. There is no routing service or address lookup.
- A comparison uses the same source, same northbound lane type and two readings at most 15 minutes apart. Each reading must be at most one hour old at the check time, with a five-minute allowance for clocks ahead. These are Road Pulse filters. A closed lane, sensor problem or missing reading stops the comparison. A live check never fills gaps from saved data. For “Less Than 5 Min” we use a conservative 0–5 minute range. Bars show upper bounds. Check [official WSDOT waits](https://wsdot.com/travel/real-time/border-crossings) before travel.
- A saved comparison link carries the crossing pair, lane, extra minutes and check time. Older links show a warning when the check leaves the archive. Links from an on-demand request reopen the same inputs with the latest saved waits. No travel times you enter are sent to WSDOT.
- [Travel times](https://coolcode.ca/roadpulse/?view=routes) ranks WSDOT’s published route estimates against their own reported averages in minutes. Try Snoqualmie Pass in both directions or compare Tacoma trips. Some routes lack a current reading. The comparison uses a single saved check, and each estimate carries its own source time. The driving distance converts miles to kilometres. Avoid adding overlapping route estimates together.
- [Work zone map](https://coolcode.ca/roadpulse/?view=work-zones) uses the public [Washington Work Zone Data Exchange 4.2 feed](https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Records can cover the same project in different directions. Match by feature ID, road, direction, work window and geometry. A highway link opens the same road across the state, which can include projects far from the selected route. Map lines are approximate. A long project span alone cannot tell you when crews are present or a lane is closed. The date filter includes any day between the start and end dates in Pacific time.

The two Check WSDOT now controls contact the public Washington feeds on demand. The requests fetch the complete feed without sending typed searches or map selections. Browsing the map also requests background tiles from OpenStreetMap. The latest feed time is shown even when the source is delayed. No visitor lookup schedules collection or writes results to GitHub. Consult [WSDOT travel information](https://wsdot.com/Travel/Real-time/Map/) before travel. [WSDOT disclaimer](https://wsdot.wa.gov/about/policies/travel-information-disclaimer).

### Refresh and reuse

Set `WSDOT_ACCESS_CODE` in this repository’s GitHub Actions secrets. The main Pages workflow runs `python3 scripts/washington.py` alongside the six-hour provincial collection. For an immediate update, run Pages on main with `refresh_data` selected. The trusted job reads the [WSDOT Traveler Information API](https://apps.wsdot.wa.gov/traffic/api/) over HTTPS. It never follows a redirect with a key. Never publish a request URL containing an access code. The collector reads all provider routes automatically. To expand the four named border corridors, add the route and CrossingName prefix to `crossings` in `web/washington-model.mjs` and verify the live description mapping. Adjust `HISTORY` in `scripts/washington.py` to change the retained check limit.

- `BorderCrossings/BorderCrossingsREST.svc/GetBorderCrossingsAsJson` supplies CrossingName, Time and WaitTime.
- `TravelTimes/TravelTimesREST.svc/GetTravelTimesAsJson` supplies TravelTimeID, TimeUpdated, CurrentTime and AverageTime.
- [The archive](https://coolcode.ca/roadpulse/data/wa/archive.json) retains up to 120 checks, about 30 days at the normal cadence. Each sample stores UTC collection time plus wait arrays [source Unix seconds, minutes] and trip arrays [source Unix seconds, estimated minutes, average minutes]. Negative values become null. Times on the history bars identify the check, which may follow the original reading. The collector keeps the last verified travel archive and [work zone file](https://coolcode.ca/roadpulse/data/wa/work.json) independently on a failed refresh. Normal builds use saved files.

## Provincial coverage

- [Alberta](https://coolcode.ca/roadpulse/alberta/) adapts © Government of Alberta 511 event points and segments [via Esri Canada](https://www.arcgis.com/home/item.html?id=092290a24e14457fad68ca404f00b477) for public, non-commercial education. See the source terms before reuse. Its line layer omits road names. A matched point supplies the name. A segment without a matching point remains visible by event ID.
- [New Brunswick](https://coolcode.ca/roadpulse/new-brunswick/) summarizes Government of New Brunswick 511 facts [via Esri Canada](https://www.arcgis.com/home/item.html?id=06aee05706894b7cb370628662167e38). Point and line records with the same ID and road count once. Check [New Brunswick 511](https://511.gnb.ca/) for the original instructions, detours and schedules. Detailed prose and raw source rows are excluded from this archive. Consult the publisher for reuse terms.
- [British Columbia](https://coolcode.ca/roadpulse/) uses DriveBC Open511. ACTIVE includes planned work. ARCHIVED can mean obsolete or invalid.
- [Manitoba](https://coolcode.ca/roadpulse/manitoba/) uses [Manitoba 511 via Esri Canada](https://www.arcgis.com/home/item.html?id=0c86269e06024d67a753fd3337c00a02) under the [OpenMB Information and Data Use Licence](https://www.gov.mb.ca/asset_library/en/legal/OpenMB-Information-Data-Use-Licence.pdf). We count each event ID once. Where the point and line match by ID and road, the point supplies the report fields and a usable single line supplies the map geometry. Standalone lines remain searchable.
- [Ontario](https://coolcode.ca/roadpulse/ontario/) contains information licensed under the [Open Government Licence – Ontario](https://www.ontario.ca/page/open-government-licence-ontario). The [Ontario 511 service published by Esri Canada](https://www.arcgis.com/home/item.html?id=6982052d57d944cc9efa0378841fd10a) supplies event points and construction projects. IDs are scoped to their source layer.

The mirrors can lag the provincial services. Published means present in that layer at collection. Dates without times stay as supplied. Road Pulse adapts fields for search, retains publisher attributes in JSON except in the New Brunswick summary and leaves missing severity and location details unknown. The provincial feeds do not cover every municipal street or separate road-condition and camera layers. Sources may reuse IDs or revise data between page requests. A count change is a change in captured reports. Consult the linked official services for current travel information.

Append `?q=QEW` to the Ontario page or use another road, town or event ID on any province page. Each province keeps its own saved views and accepts its own capture imports. An event link searches the latest capture, so keep a JSON download for a dated receipt.

## Expand the tool

All roads in the configured feeds are searchable. The API filters and default searches below apply to BC. Edit the provincial shortcuts, map centres and source information in `web/provinces.json`. Edit [`web/config.json`](web/config.json), commit to `main`, and its publishing workflow refreshes the data automatically.

| Setting | What to change |
|---|---|
| `quickSearches` | Any array of text queries, e.g. `"Highway 16"`, `"Golden"`. Only suggestions with matches appear. Frequently reported roads fill empty slots. Road buttons set an exact filter such as `=Highway 1`, which excludes Highway 10. Remove the equals sign for a partial road search. Counts use the current comparison, including absent records. Shortcuts do not restrict the data. |
| `defaultFilters` | Initial `query`, `road`, `area`, `severity`, `type`, `status`, `since` (`YYYY-MM-DD`), `change`; empty means all. |
| `filters` | Collection scope sent to the API. Default `{"status":"ACTIVE"}` includes all currently published active/future BC events. Add `road_name`, `area_id`, `severity`, `event_type`, `event_subtype`, `bbox`, `created`, `updated` or `in_effect_on` using the official syntax. |
| `filters.bbox` | Optional `"-123.45,48.99,-122.45,49.49"` (west,south,east,north). Delete it to restore province-wide collection. |
| `pageSize` / `maxPages` | Default 500 records/page, 20 pages. Max page size is 500. Reaching the cap or any failed page aborts the entire refresh. |
| `retentionCaptures` | 120 published files by default (roughly 30 days at four/day). Increase up to 1,000 for a larger online archive. Older captures remain in Git commit history, though removed from the current Pages build. |
| `historyCaptureLimit` | 24 captures loaded per event history by default (up to 120 in the UI). Select or import older captures for further comparison. |
| `staleHours` | Warn when the newest capture is older than 12 hours. |
| `map.enabled` | Set `false` to disable the map while preserving the complete list and receipt features. |
| `map.tileUrl` | Default `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. Set an alternative provider's HTTPS XYZ template, or `""` for geometry without a basemap. Do not put a secret key in public config. |
| `map.attributionText` / `map.attributionUrl` | Required visible attribution for the chosen tile provider; keep the default OpenStreetMap credit when using its tiles. Text is rendered literally, never as HTML. |
| `map.maxZoom` / `map.fitMaxZoom` | Provider maximum zoom (18 default) and the maximum automatic results/selection zoom (12). Both are bounded to 1–19. |
| `map.initialCenter` / `map.initialZoom` | Fallback view for an empty result: `[latitude, longitude]`, e.g. `[54, -125]`, and zoom `5`. |

Collection scopes are stored with receipts. A scope change deliberately prevents misleading appeared/disappeared comparisons against the prior scope. For a completely different source, add an adapter and tests instead of replacing the DriveBC endpoint with an arbitrary URL.

## Collection and deployment

- GitHub Actions → **Road Pulse · Collect, check and publish** → **Run workflow** → leave `refresh_data` checked to collect immediately.
- Scheduled at minute 17 every six hours (UTC), subject to GitHub scheduling delays.
- A `web/config.json`, `web/provinces.json` or collector change on `main` also collects. Other pushes build the retained data.
- No API key or repository secret is needed. Pages uses GitHub Actions; workflows require repository Contents write permission to retain generated captures.
- DriveBC requests are sequential, with a one-second pause between pages, a 45-second timeout and a strict page cap. The complete response must validate before any published capture changes. Duplicate IDs across pages abort a refresh rather than silently imply missing records.
- On source failure, the workflow displays a warning and publishes the last good capture. Its old timestamp remains visible. Missing all data is a build failure.
- The data commit uses a normal fast-forward push. A competing edit causes a visible failure rather than overwriting it.
- A failed run does not create a capture; a successful empty **complete** feed is a real observation. No prior history is fabricated.

Run locally (no build-time network):

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
# Only when collecting fresh data:
python3 scripts/collect.py
python3 scripts/provincial.py mb
python3 scripts/provincial.py on
python3 scripts/provincial.py ab
python3 scripts/provincial.py nb
```

CI additionally runs the Playwright smoke test against the built Pages path. Browser tests use the real initial event fixture plus explicitly synthetic comparison variations, never published as observations.

The provincial adapter requests each layer in object-ID order and checks row counts before and after pagination. Incomplete responses and duplicate IDs fail that province independently. Each successful feed updates only its own index. BC uses `web/data/index.json`, Manitoba uses `web/data/mb/index.json` and Ontario uses `web/data/on/index.json`. Commit capture files and their matching index together when refreshing locally. The offline builder generates the province pages and sitemap.

## Evidence and limits

Official references: [DriveBC Open511 help](https://api.open511.gov.bc.ca/help), [BC API specification](https://github.com/bcgov/api-specs/tree/master/open511), [BC data catalogue](https://catalogue.data.gov.bc.ca/dataset/open511-drivebc-api), [Open Government Licence – BC](https://pub.data.gov.bc.ca/license/OGL-vbc2.0.pdf), and [API terms linked by DriveBC](https://www2.gov.bc.ca/gov/content?id=D1EE0A405E584363B205CD4353E02C88).

Contains information licensed under the Open Government Licence – British Columbia. Not an official government service and not endorsed by BC. Coverage is the configured feed, not all municipal roads or every real-world incident. Brief incidents can appear and disappear between six-hour captures. DriveBC can revise a record between pages. A missing record, expired estimate or old source timestamp is not evidence of a reopened road. Planned schedules are retained verbatim, including local values without timezone offsets; the UI does not turn them into purported UTC reopening times. Recurring schedules and raw fields remain inspectable. The embedded map draws each valid source Point or the full LineString, retaining every vertex. It does not infer a route or closure length from text. Unsupported or malformed geometry remains in the event list and is counted as unmapped. External OpenStreetMap links use a point or a line's first coordinate only. The map is a view of the selected dated capture, not a live traffic map.

No live DriveBC API calls or secrets run in the public page. The browser fetches the hosted captures and config; imports and filters remain local. When the map is visible, background tile requests go directly to its configured provider (OpenStreetMap by default), revealing the viewed area and normal browser request metadata. The app does not upload event JSON, search text, or imported files to that provider. CoolCode's shared first-party tool metrics may run when served on CoolCode. Source/map/GitHub links navigate to their respective providers when clicked. Browser error states preserve the last displayed capture.

## Map dependencies and tile service

[Leaflet 1.9.4](https://leafletjs.com/install.html), the stable 1.x release, is vendored locally in `web/vendor/leaflet/`. JavaScript and CSS were downloaded from the exact official-documented jsDelivr release URLs and checked against the SHA-256 SRI digests published by Leaflet. `PROVENANCE.json` records URLs and hashes; the BSD 2-Clause licence is included. The offline build does not contact a CDN. No additional npm dependency or API key is required.

The default basemap follows the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/): visible attribution, exact HTTPS tile URL, browser caching, an explicit `strict-origin-when-cross-origin` referrer policy, zero offscreen tile buffer, and no bulk download, offline tile export, prefetch or background map scans. The map's tile layer is paused outside the visible page area and in background tabs. Use a suitable alternative provider if traffic outgrows the community tile service. Map controls are not a directions engine.

CI substitutes a local blank tile response for **all** OSM tile requests. It checks point and line display, shared filtering, feature selection, hide/show, capture comparison and failed-tile fallback without contacting the community tile service. Node tests check full geometry preservation, malformed-coordinate handling, matching filtered IDs, bounds and absent-event semantics. No historical event data is changed by the map addition.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/roadpulse/actions) with the published timestamps in the [target list](https://github.com/jsdyer/jsdyer.github.io/blob/main/services/refresh-watchdog/targets.json).
<!-- /schedule-reliability -->

## BC highway history

[Compare the Coquihalla with the Fraser Canyon in 2025](https://coolcode.ca/roadpulse/?view=history&year=2025&road=5&kind=incident). These two corridors have 100 and 55 dates with incident updates, respectively. The calendar counts each date once. Each annual ID total counts a matching publisher ID once even across multiple dates. Raw row totals include every revision or duplicate in the selected daily groups. None of these counts measures closure duration or safety.

- [Compare BC Highways 1, 3 and 5 in 2025](https://coolcode.ca/roadpulse/?view=history&year=2025&road=route%3AHighway+3&kind=closed). Highway 3 has 91 dates with closure mentions across 81 IDs. The 502 underlying rows include revisions without closure language. Each figure covers all sections under the selected road label. Avoid adding road totals because one ID can occur on more than one road.
- [Follow the November 2021 Coquihalla mudslide](https://coolcode.ca/roadpulse/?view=history&year=2021&road=5&kind=closed&day=11-15&report=DBC-35063#hh-day-title). ID DBC-35063 has 16 update dates, including a change to “Washout” on November 17. Gaps leave the status unknown.
- [Check a March 1, 2025 Highway 1 opening estimate](https://coolcode.ca/roadpulse/?view=history&year=2025&road=route%3AHighway+1&kind=closed&day=03-01&report=DBC-73417#hh-day-title). In the [2025 source CSV](https://catalogue.data.gov.bc.ca/dataset/cdf6ab31-fa03-479a-b6e0-f9a0c71edf91/resource/e402a618-8368-4f2d-a376-88cfddbe0d2a/download/drivebc_events_hist_2025.csv), filter ID to `drivebc.ca/DBC-73417`, ROAD_NAME to Highway 1, sort UPDATED ascending and inspect DESCRIPTION. The estimates moved from 1 to 2 to 6 pm PST. The actual reopening time remains unknown.

### Opening estimates

[Explore Highway 1 estimates in 2025](https://coolcode.ca/roadpulse/?view=history&year=2025&road=route%3AHighway+1&estimate=DBC-73417#hh-estimates). The filter uses all categories on the chosen road and in the selected annual edition. The calendar filter stays independent. Two of the 41 IDs with opening extracts have at least two distinct revisions. DBC-73417 on March 1 has four extracts at 11:44:13, 12:21:48, 12:34:42 and 12:46:41. The second repeats the initial estimate. Change the minimum to one revision to inspect DBC-84732 and the gap between December 15 and 18. Choose **Any opening extract** to see cases with no comparable time.

The first usable estimate starts a series. A time previously seen in that series adds nothing. Two revisions require three distinct estimates. Each ID shows its maximum within a single series. The comparison accepts one explicit AM/PM time, optionally preceded by a short month and day. PST, PDT, MST and MDT offsets are accounted for when checking equality. Dated and undated estimates, explicit and omitted years, and clocks with and without zones are kept separate. Undated clocks can be compared only on one update day. Conflicting times at one timestamp, missing or ambiguous clocks, gaps of at least one full calendar date without an extract, and annual edition boundaries end the series. Earlier free text is particularly variable. The 2018 format change limits comparisons. Review the extracts against the linked full CSV. Revisions do not establish an actual opening time.

### Compare the same month across years

[November updates mentioning closures on Highway 3](https://coolcode.ca/roadpulse/?view=history&year=2025&road=route%3AHighway+3&kind=closed&season=11#hh-season) cover 13 dates and 13 IDs in 2021, then four dates and four IDs in 2025. Open the first matching date to read the receipts. Each year also links to its source. The selection counts dates with a matching update, never days closed. The bars share a 31-day scale. A zero requires at least one report for that road in the month. No provincial reports and no reports for this road are separate gaps.

The monthly download includes road and province coverage, distinct dates and IDs, the catalogue resource ID, creation and revision dates when supplied, the first matching calendar link and the source CSV. A resource creation date is a catalogue timestamp. Older observations can predate it. The annual count of distinct IDs can be lower than the sum of monthly counts when the same ID crosses month boundaries. The annual CSVs are the source of record. The extra 2006–12 KMZ resources are alternate formats for those years.

The archive rebuild also writes `months.json`. To rebuild only that summary, run `python3 scripts/monthly_history.py PATH/TO/cat.json` with the same reviewed catalogue response used for the annual files. A different resource list or catalogue edition requires a new build. Tests reconcile monthly dates to the annual figures for every filter and road.

### Coverage and method

The [Province of BC’s annual DriveBC CSV files](https://catalogue.data.gov.bc.ca/dataset/cdf6ab31-fa03-479a-b6e0-f9a0c71edf91) supply a fixed historical edition from 2006 to 2025 under the [Open Government Licence – British Columbia](https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc). All 20 annual files include province-wide roads and the two camera corridors. Together they contain 3,409,518 source rows, including repeated updates. The 2006 file has only 231 dates with provincial updates, and Highway 1 has sparse coverage in 2014–17. Reporting changed around the 2018–19 transition. A white date means no matching entry, a dash means no dated provincial records. An annual dash means the road label has no records in the file.

[Compare Highway 3 closure mentions](https://coolcode.ca/roadpulse/?view=history&year=2017&road=route%3AHighway+3&kind=closed) and choose **Download annual counts**. Each row includes provincial date coverage, matching dates, distinct IDs, the catalogue edition, the same view on Road Pulse and the provincial source. An empty count means the comparison is unavailable. A zero means the road appears but has no matches for that filter. In 2017, 98 distinct IDs appear across 77 dates. Several reports can share a date and one report can appear on multiple dates.

Each receipt groups a road, ID and update date in the file year. Earlier files use route, id and localupdatetime. From 2018 we use ROAD_NAME, ID and UPDATED. We keep the dates and times as written. A file can contain other years. For example, the 2025 file contains 25,378 rows dated in 2026 that are excluded from its counts. The most recent matching timestamp supplies the category, district and headline. For ties we take the lexicographically greatest tuple of category, headline, camera index and district to keep results independent of file order. A Closed trafficpattern or ROAD_STATE or a closure phrase on any same-day revision sets the independent mention flag. It can describe plans, diversions or past closures. Short extracts after phrases such as “estimated time of re-opening” may omit details or miss other wording. Check full text in the CSV before interpreting them.

The province-wide view groups labels after removing trailing “Both directions” and compass directions such as “Westbound”. It preserves suffixes like 5A. The two camera corridors use narrower boxes around the reported start point. Highway 5 uses latitudes 49.35–50.12 and longitudes −121.48 to −120.72. Highway 1 uses latitudes 49.40–50.24 and longitudes −121.60 to −121.27. Highway Frame links use the nearest listed camera by approximate straight-line distance. The current camera opens separately. Report searches run locally. Links include only public archive selections, and selecting a province-wide road requests that year’s compressed data from this site.

### Rebuild the historical files

Run `python3 scripts/highway_history.py` when the annual publisher adds a file. The download is about 2 GB, separate from current six-hour captures. To rerun against a local copy, provide `--cache PATH` containing cat.json and the annual files named YYYY.csv. To expand one year against the same source edition, run `python3 scripts/highway_history.py --year 2008 --cache PATH` with a writable cache directory. If the publisher times out or returns a server error, the script tries the same resource ID under the catalogue’s named dataset path. It checks the catalogue, source URLs, available file sizes and date coverage before replacing the saved output. Expand SEGMENTS and sites in the script and check the camera names against Highway Frame. Publish the regenerated web/data/highways directory after tests pass. The normal offline build generates comparison.json from the retained files.

Each yearly JSON keeps the camera corridors and compact per-road counts. Province-wide receipts use a separate gzip-compressed JSON file named YYYY.bin, loaded only when needed. Each receipt starts with month-day, shortened ID, category, final headline, closure mention and camera index. Expanded receipts add source row count, first and last recorded update times that day, district and any explicit opening estimates as time/text pairs.
