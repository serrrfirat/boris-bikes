# Boris Bikes: a ride through London

A 3D cycling game set in central London, in the browser. Take a hire bike from one of 303 real docking stations and ride from Chelsea to the Tower.

- Real streets, buildings, trees, docks and plaques, with modelled landmarks
- Deliveries, a photo album of London symbols, golden bells and a tour of startup offices
- A phone with a delivery app, a camera, and Borisgram to post the photos on
- Other people riding the same streets, if you run the shared London
- Morning, noon, golden hour and night, dry or in the rain
- Pedal for real with a smart trainer, smart bike or power meter, see your heart rate, steer with Zwift Play and keep the ride as a .fit file: see [docs/DEVICES.md](docs/DEVICES.md)

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5199. `npm run build` writes the finished site to `dist/`.

## Put it online

It is a static site: install with `npm ci`, build with `npm run build`, publish `dist/`. It needs Node 22.12 or newer. Set `SITE_URL` to the site's full address when building (such as `https://example.com`), so that shared links show the preview picture. To count visits, run your own copy of [`counter/`](counter/README.md) and set `COUNT_URL` to its address (such as `https://counter.example.com/count`); without it nothing is counted.

To let people see each other ride, use the `Dockerfile` instead: it serves the site and the shared London from one small service. See [`world/`](world/README.md).

The build zips the map, the models and the code itself, and the page opens them (`tools/zip.mjs`, `src/net.js`), because not every host zips files on the way out. After adding something that loads at the start, run `node tools/first.mjs` with the dev server going: it refreshes the list of files that are asked for early. `SITE=dist node tools/test.mjs keys` tests the built copy.

`W` pedals, `Shift` sprints, `A` and `D` steer, `S` brakes, `M` opens the map, `F` takes out the phone. The rest is under Keys in the menu.

## Test it

The tests play the real game in headless Chrome.

```bash
node tools/test.mjs docks 1/2
node tools/test.mjs report
```

`npm run build && node tools/smoke.mjs` only checks that the built game starts. It needs no graphics card, and runs on every pull request with the counter's tests (`.github/workflows/ci.yml`).

Suites: docks, sights, startups, starts, jobs, orders, bells, plaques, photos, models, traffic, keys, buttons, panels, touch, saves, speed, lanes, falls, devices, spill, crashes. Large suites can be split in parts, such as `jobs 3/15`. Results are in [docs/TEST-REPORT.md](docs/TEST-REPORT.md). Known fault: buildings stick out in 96 narrow lanes.

## Find your way around

| Folder | What is there |
|---|---|
| `src/` | The game. `main.js` starts it; `models/` holds the London models |
| `src/film/` | The launch film, shot inside the game (`node tools/film.mjs`) |
| `public/data/` | The packed map, pictures and scans |
| `tools/` | Map building, tests and picture tools |
| `world/` | The shared London, a small service. `src/together.js` is its part in the game |
| `counter/` | The visitor counter, a separate small service. `tools/count.mjs` is its part in the page |
| `docs/` | How each part works. Read [MEMORY.md](docs/MEMORY.md) before adding shapes |

## Credits and licences

Map data, scans and textures come from many authors under open licences. Each is listed in `src/credits/`, `src/credits.js` and `src/facade/shopcredits.js`, and shown in the game under Credits. Keep those credits if you reuse anything here.

| What | Licence |
|---|---|
| Map data in `public/data/` (streets, buildings, ground, horizon and what is placed from them) | Made from © OpenStreetMap contributors and Overture Maps: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Dock positions: Powered by TfL Open Data |
| Scanned 3D models in `public/data/m/` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) or CC0, as said in `src/credits/<id>.json` |
| Photographs of skies, surfaces and shop windows | CC0, from Poly Haven and ambientCG |
| Recordings of people getting up, in `public/data/getups.json` | From the [CMU motion capture database](http://mocap.cs.cmu.edu): free to use, also in products that are sold, but the data itself may not be resold |
| Everything else, the game's own code included | [MIT](LICENSE) |

Pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

Company names in the startup tour belong to their owners, who are not connected with this project.
