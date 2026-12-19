# VoltYonder

How far will your e-bike or e-scooter battery take you? VoltYonder uses your GPS position, the map, the hills around you and the live weather to draw your range on the map, and tells you what battery you'll arrive with on any trip.

## What it does

- **Pick your ride.** About 3,831 models: 827 e-scooters from 98 brands and 3,004 e-bikes and electric dirt bikes from 195 brands (Segway-Ninebot, Xiaomi, Gotrax, Dualtron, Apollo, Phantomgogo, Rad Power Bikes, Aventon, Lectric, Super73, Trek, Specialized, Orbea, Merida, Focus, Haibike, Pedego, Gazelle, Decathlon and many more), plus electric dirt bikes and pit bikes (Surron, Talaria, Stark Varg, E Ride Pro, 79Bike, Altis, Yozma, EBOX and more). Anything not listed is covered by "pick by battery size" (the label on the battery, like 36V 10Ah) or your own specs.
- **Range halo.** A shape on the map showing how far you can ride one way (blue) and how far you can go and still get home (dashed). It bulges where it's downhill or downwind and shrinks toward hills and headwinds.
- **Where to?** Search any place, or tap the map. You get a bike route, the climb, the battery you'll arrive with, whether you can get back, a warning for climbs too steep for your motor, and a battery-and-elevation chart.
- **On the ride.** As your GPS moves along the route it updates "you'll arrive with ...". Set the battery slider to what your display shows.
- **Today's ride score.** A daily card scoring riding conditions out of 100 (temperature, wind, rain, daylight), the best hour still to come, sunrise or sunset (worked out on the device), and today's range.
- **Ride ideas.** Three loop rides from where you are (about 30%, 50% and 70% of your range), routed on bike-friendly streets, checked against your battery and hills, one tap to load with spoken directions.
- **Stats and badges.** Miles count while VoltYonder is open and you're moving at riding speed: totals, this week, streaks, best day, money and CO₂ saved versus driving, and 15 badges (`js/fun.js`; kept on the device).
- **Rider profiles.** Name, emoji avatar and colour theme; several riders can share a phone, each with their own vehicle, settings, stats, badges and rides (`js/profile.js` loads first and suffixes every saved key for riders after the first).
- **Levels, weekly goal and daily challenges.** 10 XP a mile, 50 per badge, plus three daily challenges (riding, exploring, directions, Ride mode, voices…); a weekly-miles ring, rider levels from Rookie to Legend, confetti on level-ups.
- **Drag-a-pin explorer.** The 🎯 map button drops a pin; drag it anywhere for an instant "you can make it / one way only / too far" estimate from the range halo, tap it for the exact route.
- **Ride mode.** A full-screen dashboard: live speed, a battery ring that drains as you ride, miles, time, average and top speed, and the next turn; afterwards a ride summary, an animated replay on the map, and a 1080×1350 picture card to share (Web Share, or save) (`js/play.js`).
- **Weather you can see** (`js/wx.js`). The live wind drifts across the map as streaks, and rain and snow fall on it when they're happening where you are (MET Norway forecast). A pill on the map shows the sky, wind and temperature (tap it to switch the effects off). The new default map, **Day & night**, follows the real sun: the street map by day, warm light around sunrise and sunset, the dark map at night. From December 1 to January 6 there are holiday lights on the panel, a ❄️ on the logo and gentle snow; and confetti on New Year's Day. Settings has switches for both. Effects are off for people who prefer less motion.
- **Leaderboard and weekly events** (`js/board.js`, server `/api/board`). Riders choose to join (nickname, 13+). The board ranks miles this week (Monday to Sunday, UTC) and best Range Run score, with riding streaks. Every week has a theme (Frost Miles, Hill Climbers, Night Owls…) and a community goal: last week's total plus a quarter, rounded (100 miles to start). When it's reached, everyone who rode a mile or more gets the 🤝 Team player badge. The server caps miles at what could really be ridden (45 mph since the last update, 700 a week). Rude nicknames can be reported (3 reports show "Rider"). The main panel shows a card with the goal bar, your rank and streak; the 🔥 streak is also next to your level, with a nudge when it's at risk.
- **Range Run** (3D). An original 3D lane-runner. `js/game.js` runs the menus, garage, missions, music, sounds, controls and scores; the 3D world is `src/game3d.js`, bundled with three.js (`vendor/three`, MIT) into `js/game3d.js` by `tools\build-game.cmd` (run it after editing `src/game3d.js`), and loaded only when the game opens.
  - Play: swipe or tap left/right (or ← →) to switch lanes, swipe up or ⤴ (↑ / Space) to jump, swipe down to drop; ramps launch you over cars (land for a trick bonus). Dodge cones, rocks, barriers, potholes, cars and squirrels; grab ⚡ (+12%), 🔋 (+30%), coins and power-ups (🧲 magnet, 🛡️ shield, 🚀 turbo that smashes through things). Eco or Sport; uphills drain, downhills regen. Pickups, tricks and close calls build a combo (up to ×5 coins).
  - Worlds change every 0.8 mi: city, forest (snowy woods in winter), beach, neon night, with real night, rain and snow where you are. Chiptune music per world (made on the device), sound effects, screen shake and flashes.
  - Garage: coins unlock 5 rides (e-skateboard to rocket scooter) and 6 trails; the Golden Volt ride and Aurora trail come with Plus. Three missions at a time pay coins and get harder.
  - Daily Run: the same road for everyone each day (seeded), +50 coins for the first run, its own board (`/api/daily`, riders on the leaderboard only). The weekly leaderboard's Range Run tab shows the best run of the week. XP, 2 daily challenges and 2 badges as before. It won't open during a ride or navigation.
- **Community (free for everyone).** A public feed of ride pictures: anyone can post a ride card or photo, like and comment; no Plus needed. It shows as a strip of the latest rides on the main panel, a 🌍 button in the top bar (with a red dot when there are new posts since you last looked), *Share it with the community* at the end of every ride, and Newest / Top this week tabs in the feed. Reports (3 hide a post or comment) and an admin page at `https://voltyonder-community.voltyonder-community.workers.dev/admin`. Server: `community/` (Cloudflare Worker + D1, free plan, on the isaiahf2012 Cloudflare account; deploy with `npx wrangler deploy` in `community/`). The admin token is in `community/.admin-token.txt` on the developer's PC only.
- **Live rider counter.** "● online now · riders" pill on the map, from the same server (each device counted once by a random ID).
- **Welcome page** for first-time visitors, and small animations (battery fill, range halo, counting numbers) that respect "reduce motion".
- **Spoken directions.** Every route has a turn-by-turn list with street names. Tap *Start directions* and VoltYonder speaks each turn ("In 500 feet, turn left onto 19th Street", then "Turn left onto 19th Street"), shows the next turn at the top of the map, follows you on the map, keeps the screen on, and finds a new route if you go off it. Turn hints come from BRouter (`timode=3`); street names from Photon's reverse lookup, fetched only when the list is opened or directions start (`js/nav.js`). Directions can be spoken in 53 languages (`js/navlang.js`) with any voice and accent the device has (Settings > Directions voice: tap a voice to hear it, or *Surprise me*); distances in miles/feet or metres/kilometres. Microsoft Edge on Windows offers 274 voices in all 53 languages and 117 accents; phones vary.
- Speed modes for scooters (Eco, Normal, Sport); pedal assist for e-bikes (Low, Medium, High, Throttle); ride modes for pedal-free electric dirt bikes like Surron (Eco, Normal, Sport at 45%, 62% and 80% of top speed).
- Settings: rider weight, cargo, reserve to keep, battery age, live weather on or off, and four map styles (street, hills, bike lanes, dark).

## VoltYonder Plus

Plus features live in `js/plus.js` and run entirely on the rider's device (saved in this browser):

- **My Real Range:** Start ride / End ride logs the GPS track; at the end the rider enters the battery % shown. VoltYonder compares what the ride really used with what the maths predicted for that exact route and hills, and after 2 rides over a mile it corrects every estimate for that vehicle (middle of the last 8 rides).
- **Live ride alerts:** spoken and vibrating warnings at 30, 20 and 10% (estimated) and "turn back now" when the battery left is about what it takes to get home (or back to the start) plus the reserve. Works while the app is open; the screen is kept awake during a ride.
- **Battery-saver routes:** asks the route server for up to 3 routes and picks the one that uses the least battery.
- **Charging spots:** every public charging station from OpenStreetMap: green for ones that suit e-bikes and scooters (marked for bikes/scooters, or with a wall socket), blue for car chargers. Each has its plugs, hours and fees, and a *Route here* button.
- **Saved places and commute check:** tap the map to set Home or Work; shows how many days of commuting a full charge covers.
- **Garage:** every vehicle you pick is kept; switch in one tap.
- **Ride planner:** your range at a chosen time in the next 7 days, using the hourly forecast.
- **Ride history and GPX export, battery health** (from 6 rides over 3 weeks).
- **Range coach** (`js/perks.js`): in Ride mode, compares the battery you'll arrive with in your current speed mode against Eco and says when switching makes the difference; spoken when it matters.
- **Rain alerts:** checks the MET Norway forecast every 10 minutes and warns (and speaks during a ride) before rain or snow in the next 3 hours.
- **Charge helper and reminders:** charger amps, target % and power price give time to full, ready-at time and cost; after a ride that leaves 35% or less, a reminder to plug in.
- **Monthly ride report** (in Stats): miles per week for 8 weeks, riding days, hours, best day, busiest weekday and savings.
- **Multi-stop trips and GPX routes:** up to 3 stops on the way (*＋ Add a stop*), or load a .gpx file and the route follows up to 9 of its points.
- **Plus status:** double XP on miles and challenges, a glowing ⚡ ring and Plus tag, 8 Plus-only avatars and 6 colours, and the ⭐ Founding Rider badge for everyone who turns Plus on during the beta (kept forever).

Free riders see a 🔒 peek at the right moment (coach in Ride mode, blurred report, stops on a trip, rain or low battery), each linking to the Plus screen. The Plus screen shows a yearly (best value, savings worked out from the prices) and monthly plan, grouped perks with *New* tags and a Free vs Plus table. Set `CFG.plus.checkoutUrlYearly` for a separate yearly checkout link.

**Payments are not switched on yet.** `CFG.plus` in `js/app.js` is in `mode: 'beta'`, so the Upgrade screen lets anyone turn Plus on for free. To charge for it:

1. Create a Stripe or Lemon Squeezy account (you must be 18+) and a $4.99/month and $34.99/year product.
2. Put its checkout link in `CFG.plus.checkoutUrl` and set `mode: 'paid'`.
3. The license check is built: in paid mode the Plus screen asks for the license key from the Lemon Squeezy receipt, the community server checks it with Lemon Squeezy (`/api/license`, re-checked every few days), and beta users without a key lose Plus. Optionally set `LS_STORE_ID` in `community/wrangler.toml` `[vars]` so only keys from your store count. The community stays free for everyone. (Lemon Squeezy: turn on license keys for the product.)
4. Every service in Data sources already allows paid apps, so nothing needs swapping first.

## How the range is worked out

Physics, not guesswork (see `js/model.js`): rolling resistance for your tyre size, air drag at your speed (with head or tail wind), climbing and descending, motor efficiency, regen braking, pedal help on e-bikes (capped at what a casual rider puts in), a stop-and-go allowance, cold-battery loss, battery age and the reserve you keep. Roads are taken as 25% longer than a straight line for the range halo; trips use the real route.

Example: a Phantomgogo Phantom A10 with a 165 lb rider on flat ground at 68°F gets about 26 mi in Eco, 21 mi in Normal and 17 mi in Sport (maker's claim: 28 mi).

## Run it

**Windows:** double-click `VoltYonder.cmd` (or the VoltYonder shortcut on your desktop). It starts a small server on this PC only and opens VoltYonder in its own window. Close the minimized "VoltYonder" window to quit. To add it to the Start menu, use Edge's menu: *Apps > Install VoltYonder*.

**Phone:** phones only share GPS with sites served over HTTPS, so VoltYonder has to be hosted online (GitHub Pages is free). Then open the link and use *Add to Home Screen*.

## Data sources

VoltYonder uses **only free services**, chosen so the app may charge for Plus: no bills, and no accounts or keys. They're set in one `CFG` block at the top of `js/app.js`. Terms checked 2026-12-18.

| What | Service | Paid apps allowed? | Credit / rules |
|---|---|---|---|
| Street and dark map | OpenStreetMap tiles (dark = the same tiles with colours flipped on the device) | Yes; usage policy, and access can be withdrawn | © OpenStreetMap contributors; no offline downloads |
| Hills map | OpenTopoMap | Yes (CC-BY-SA) | Credit; no mass downloads |
| Hill data | AWS Terrain Tiles (USGS 3DEP, SRTM, Copernicus EU-DEM and others) | Yes (open data) | Credit the sources (see the app's "Where the numbers come from") |
| Weather | MET Norway Locationforecast | Yes (CC BY 4.0) | "Data from MET Norway"; under 20 requests a second in total, otherwise a caching proxy is needed |
| Place search and street names for directions | Photon by komoot | Yes, fair use | One lookup per turn, only when directions are used |
| Charging spots | Overpass by Private.coffee, then mail.ru's public Overpass | Private.coffee: yes ("including commercial use"); mail.ru: no published terms | Private.coffee was down on 2026-12-19; mail.ru is slow and often briefly busy, so each server gets 3 tries |
| Bike routes | BRouter public server (brouter.de), trekking profile | No published terms, so nothing forbids it; the owner could still limit heavy use | One request at a time; Plus alternatives are fetched after the main route |

Removed because their terms bar paid apps: Open-Meteo (hills and weather), CARTO (dark map), CyclOSM (bike-lane map) and the FOSSGIS route and Overpass servers.

### Vehicle specs

Each model in `data/vehicles.json` links its source (`src`): manufacturer pages and manuals, retailers and review sites. Battery figures were spot-checked against their sources. About 30 early entries have no source and are labelled "typical figures" in the app; figures a maker doesn't publish are estimated and marked (flag `e`).

**Being replaced:** ERideHero's terms ban automated collection and commercial reuse of its data, so every model first taken from it is being re-checked against makers' own sites (183 done on 2026-12-18; 600 still to go, slowed by the makers' stores rate-limiting). Don't charge for VoltYonder until no `src` points at eridehero.com.

To change or add vehicles, edit `data/vehicles.json`, then run `python tools/build_vehicles.py`. It rejects impossible numbers and regenerates `js/vehicles.js`. `data/aliases.json` keeps riders' saved choices working when a model is renamed.

## Files

| Path | What's in it |
|---|---|
| `index.html`, `styles.css` | The page: map, range panel, setup and settings screens |
| `js/app.js` | Map, GPS, search, routes, elevation and weather lookups, all the screens |
| `js/model.js` | The range maths |
| `data/vehicles.json`, `data/aliases.json` | The vehicle list with a source for each model (edit these) |
| `js/vehicles.js`, `tools/build_vehicles.py` | The app's copy of the list, generated by the build script |
| `manifest.webmanifest`, `sw.js`, `icons/` | Install as an app, offline start-up, icons |
| `desktop/serve.ps1`, `VoltYonder.cmd` | Windows desktop launcher |
| `vendor/leaflet/` | Leaflet 1.9.4 map library |

## Copyright

© 2026 VoltYonder. All rights reserved. The code is public only so GitHub Pages can host it; it is **not** open source and may not be reused (see `LICENSE`). Third-party parts (Leaflet, map and weather data, vehicle specs) keep their own licences and credits.
