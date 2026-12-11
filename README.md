# HLL Weather Obs

An offline web app for recording aviation weather observations at field camps. It follows the
**Aviation Weather Record (TGC-2027-F09)** column by column and exports CSV.
High Latitude Logistics branding.

It runs in Chrome on Android, and you can install it to the home screen. After the first
load it works with no network.

## Put it on GitHub Pages

1. Create a repo and push the files in this folder to its root. `index.html` must be at the top level.
2. Open the repo's **Settings → Pages**. Under Source pick **Deploy from a branch**, then branch `main` and folder `/ (root)`.
3. Open `https://<user>.github.io/<repo>/` in **Chrome on the Android phone**.
4. Tap **⋮ → Add to Home screen → Install**. It then opens full screen like a normal app and works offline.

Open the app once while online so that it caches itself. After that, no network is needed.

## Before the season

Open the **Settings** tab and set:

- **Camp name / period** for other camps and seasons.
- **Location**: tap **Use phone GPS**, or type the latitude and longitude yourself (`S75 40`, `75°40'S` or `-75.6667` all work).
- **Skiway elevation** (ft or m). QNH can't be calculated without it. If GPS reports an altitude, **Use as elevation** copies it in. That figure is height above the WGS84 ellipsoid (Android), not above sea level, and the two can differ by tens of metres, so use a surveyed elevation when you have one.
- **Magnetic declination**: the default, **From location**, calculates it with the World Magnetic Model 2025 for the camp position and each ob's date. It gives +50.8° at Thwaites and +39.2° at Union Glacier, which match the cheat sheet's ≈ +51° and ≈ +40°. **Enter manually** if base gives you a figure. The model is valid until the end of 2029, and the app warns when a date falls outside that or the camp is near the magnetic pole.
- **Visibility reference points**: up to three landmarks with their distances.
- **Ob schedule**: Off, Hourly, 4 h, 6 h, 12 h or Daily, plus the UTC time the schedule is anchored to.
- **Notifications**: tap *Enable notifications*.

## What it records

| Form column | In the app |
|---|---|
| Date, Time UTC | Pre-filled with current UTC; the **Now** button refreshes them. Type `1500` and it becomes `15:00` |
| Wind Direc (M) / Speed / Gusts | Direction · Variable · Calm. The true direction is shown live |
| Visib. KM | `>10`, km, or metres when under 1 km |
| Present weather | Up to 3 dropdown entries, each with an intensity (light / moderate / heavy) where one applies: snow, rain, drizzle, rain and snow, freezing rain or drizzle, snow grains, ice pellets, snow pellets, snow or rain showers, drsn, blsn, ic, mist, fog, freezing fog. **Nil** for no weather, plus free text |
| Cloud | Up to 3 layers, lowest first: amount (octas), type, base ft, or SKC / VV. Warns if a base is outside the type's level band |
| Temp deg C | The **−/+** button sets the sign, because Android number keyboards often have no minus key |
| Station pressure mb | QNH is calculated from the skiway elevation (ISA) and stored too |
| Tend. | Set automatically by comparing with the ob 30–90 min earlier (±0.5 mb). Tap to override |
| Contr / Horiz | nil / poor / moderate / good |
| Remarks | Quick-insert chips for the cheat-sheet phrases |
| Initials | Remembered |

It also gives you:

- **Cheat sheet built in**: the **?** on each form section opens that column's guidance. The **Guide** tab holds the whole cheat sheet: observer tips, column by column, weather codes, cloud amount and level tables with the cloud photos, the worked example, your visibility reference points, conversions and skiway specs.

- A **10-min ob timer** that counts down the observation window and buzzes at the end.
- **Ob-due status bar**: a neon banner shows when the current scheduled ob hasn't been logged. An ob up to 15 min early counts for that slot.
- **Validation warnings**, for example gust ≤ mean, fog with vis > 1 km, layers out of order, `___` left in remarks, or a duplicate time. A warning doesn't block saving: tap Save again to keep the ob.
- **Draft autosave**: if the app is killed mid-entry, the draft comes back the next time you open it.

## CSV export

**Export** tab → pick a month or a date range → **Download** (saves to Downloads) or **Share**. Share opens Android's share sheet, so you can attach the file straight to an email for the meteorology department.

The CSV has **exactly the 15 columns of the paper form, in the same order**, with one header row:

`Date, Time UTC, Wind Direc (M), Wind Speed Knots, Wind Gusts, Visib. KM, Present Weather, Cloud, Temp deg C, Station Pressure mb, Tend., Contr, Horiz, Remarks, Initials`

Example row:
`2027-01-15,15:00,170,25,35,>10,drsn,"2/8 St 3000, 4/8 St 5000, 7/8 As 12000",-10,996,rising,poor,good,"Sun disk visible. ...",JD`

- Date is `YYYY-MM-DD`. Time is 24 h UTC with a colon (`15:00`). Wind direction is degrees magnetic, 3 digits.
- Visibility is in km, `>10`, or `600 m` when under 1 km.
- Calm wind is written `CALM` and variable direction `VAR`. Present weather is words plus codes, e.g. `light ra, blsn`.
- The Station Pressure column holds **raw station pressure**. QNH, true wind and position are shown in the app and kept in the JSON backup, but they aren't in the CSV.
- The file is UTF-8 with a BOM and CRLF line endings, so it opens correctly in Excel. Excel shows `15:00` as a time.

## Data and limits

- Everything is stored **only on the phone**, in browser storage. Use **Settings → Backup (JSON)** regularly. **Restore** merges a backup and skips records it already has.
- If you clear Chrome's site data or uninstall the app, the obs are deleted. Export first.
- **Reminder limitation:** web apps can't reliably wake themselves on a timer once Android has put them to sleep. Notifications fire while the app is open or was recently in use. The status bar is the dependable indicator.
- Each phone keeps its own log. To combine logs, export CSVs and merge them.

## Updating

Edit the files, then bump `CACHE` in `sw.js` (for example to `hll-wx-v1.0.1`) and `APP_VERSION` in `app.js`, and push. Phones pick up the new version the next time the app is opened online.

## Files

```
index.html  app.css  app.js         the app (no build step, no dependencies)
sw.js  manifest.webmanifest         offline cache + install metadata
icons/                              HLL icon in the sizes Android needs
fonts/                              Barlow + Barlow Condensed (SIL OFL, self-hosted for offline)
wmm.js  wmm-LICENSE.txt             WMM2025 declination (magvar 2.2.0, MIT; NOAA/BGS coefficients)
img/cloud-types.jpg                 cloud photo panel from the cheat sheet
```
