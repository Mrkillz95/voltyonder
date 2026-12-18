# VoltYonder

How far will your e-bike or e-scooter battery take you? VoltYonder uses your GPS position, the map, the hills around you and the live weather to draw your range on the map, and tells you what battery you'll arrive with on any trip.

## What it does

- **Pick your ride.** 60+ e-scooters and 40+ e-bikes from major brands (Phantomgogo, Xiaomi, Segway-Ninebot, Rad Power Bikes, Aventon, Lectric, Specialized, Trek and more), or enter your own specs.
- **Range halo.** A shape on the map showing how far you can ride one way (blue) and how far you can go and still get home (dashed). It bulges where it's downhill or downwind and shrinks toward hills and headwinds.
- **Where to?** Search any place, or tap the map. You get a bike route, the climb, the battery you'll arrive with, whether you can get back, a warning for climbs too steep for your motor, and a battery-and-elevation chart.
- **On the ride.** As your GPS moves along the route it updates "you'll arrive with ...". Set the battery slider to what your display shows.
- Speed modes for scooters (Eco, Normal, Sport); pedal assist for e-bikes (Low, Medium, High, Throttle).
- Settings: rider weight, cargo, reserve to keep, battery age, live weather on or off, and four map styles (street, hills, bike lanes, dark).

## How the range is worked out

Physics, not guesswork (see `js/model.js`): rolling resistance for your tyre size, air drag at your speed (with head or tail wind), climbing and descending, motor efficiency, regen braking, pedal help on e-bikes (capped at what a casual rider puts in), a stop-and-go allowance, cold-battery loss, battery age and the reserve you keep. Roads are taken as 25% longer than a straight line for the range halo; trips use the real route.

Example: a Phantomgogo Phantom A10 with a 165 lb rider on flat ground at 68°F gets about 26 mi in Eco, 21 mi in Normal and 17 mi in Sport (maker's claim: 28 mi).

## Run it

**Windows:** double-click `VoltYonder.cmd` (or the VoltYonder shortcut on your desktop). It starts a small server on this PC only and opens VoltYonder in its own window. Close the minimized "VoltYonder" window to quit. To add it to the Start menu, use Edge's menu: *Apps > Install VoltYonder*.

**Phone:** phones only share GPS with sites served over HTTPS, so VoltYonder has to be hosted online (GitHub Pages is free). Then open the link and use *Add to Home Screen*.

## Data sources

All free and keyless, set in one `CFG` block at the top of `js/app.js`:

| What | Service | Free-tier note |
|---|---|---|
| Map tiles | OpenStreetMap, OpenTopoMap, CyclOSM, CARTO | Light use only; a commercial app needs a paid tile provider (e.g. MapTiler, Stadia, Thunderforest) |
| Bike routes | FOSSGIS OSRM (routing.openstreetmap.de) | Community server, not for commercial apps; paid options: GraphHopper, Mapbox, OpenRouteService |
| Elevation | Open-Meteo (Copernicus DEM) | Free for non-commercial use, 600 points/minute and 10,000/day per user |
| Weather | Open-Meteo | Free for non-commercial use |
| Place search | Photon by komoot | Fair use |

Before charging for VoltYonder (the planned Plus subscription), switch these to commercial plans.

## Files

| Path | What's in it |
|---|---|
| `index.html`, `styles.css` | The page: map, range panel, setup and settings screens |
| `js/app.js` | Map, GPS, search, routes, elevation and weather lookups, all the screens |
| `js/model.js` | The range maths |
| `js/vehicles.js` | Scooter and e-bike list (specs rounded from makers' listings) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Install as an app, offline start-up, icons |
| `desktop/serve.ps1`, `VoltYonder.cmd` | Windows desktop launcher |
| `vendor/leaflet/` | Leaflet 1.9.4 map library |
