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

- **Skiway elevation** (ft or m). QNH can't be calculated without it. This field starts empty on purpose.
- **Magnetic declination**. The default is +51° E, the approximate Thwaites figure from the cheat sheet. Confirm it with base.
- **Camp name / period** for other camps and seasons.
- **Ob schedule**: Off, Hourly, 4 h, 6 h, 12 h or Daily, plus the UTC time the schedule is anchored to.
- **Notifications**: tap *Enable notifications*.

## What it records

| Form column | In the app |
|---|---|
| Date, Time UTC | Pre-filled with current UTC; the **Now** button refreshes them |
| Wind Direc (M) / Speed / Gusts | Direction · Variable · Calm. The true direction is shown live |
| Visib. KM | `>10`, km, or metres when under 1 km |
| Present weather | nil, sn, drsn, blsn, ic, mist, fog, plus free text |
| Cloud | Up to 3 layers, lowest first: amount (octas), type, base ft, or SKC / VV. Warns if a base is outside the type's level band |
| Temp deg C | The **−/+** button sets the sign, because Android number keyboards often have no minus key |
| Station pressure mb | QNH is calculated from the skiway elevation (ISA) and stored too |
| Tend. | Set automatically by comparing with the ob 30–90 min earlier (±0.5 mb). Tap to override |
| Contr / Horiz | nil / poor / moderate / good |
| Remarks | Quick-insert chips for the cheat-sheet phrases |
| Initials | Remembered |

It also gives you:

- A **10-min ob timer** that counts down the observation window and buzzes at the end.
- **Ob-due status bar**: a neon banner shows when the current scheduled ob hasn't been logged. An ob up to 15 min early counts for that slot.
- **Validation warnings**, for example gust ≤ mean, fog with vis > 1 km, layers out of order, `___` left in remarks, or a duplicate time. A warning doesn't block saving: tap Save again to keep the ob.
- **Draft autosave**: if the app is killed mid-entry, the draft comes back the next time you open it.

## CSV export

**Export** tab → pick a month or a date range → **Download** (saves to Downloads) or **Share** (to email, Drive and so on).

The file is UTF-8 with a BOM and CRLF line endings, so it opens correctly in Excel.

Columns 1–15 match the paper form:
`Date, Time UTC, Wind Direc (M), Wind Speed Knots, Wind Gusts, Visib. KM, Present Weather, Cloud, Temp deg C, Station Pressure mb, Tend., Contr, Horiz, Remarks, Initials`

Optional extra columns follow:
`QNH hPa, Wind Direc (T), Declination deg E, Visibility m, Ceiling ft, Cloud 1–3 Amount/Type/Base ft, Camp, Skiway Elevation m, Record ID, Created UTC, Updated UTC`

Formatting conventions:

- The Cloud column uses the cheat-sheet style, e.g. `2/8 St 3000, 4/8 St 5000, 7/8 As 12000`.
- Calm wind is written `CALM` and variable direction `VAR`.
- Ceiling is the lowest BKN, OVC or VV base.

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
```
