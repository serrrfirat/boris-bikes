# The shared London

A small service that lets people see each other ride. Each game sends its rider's place ten times a second, and the server passes it on to the 30 nearest riders within 250 m. Everybody is in the same London. Riders within 40 m can talk to each other. They also see the same pedestrians, and when one rider knocks somebody over, the others see that person fall. Traffic is still each player's own.

## Knocking each other off, and tag

Ride into somebody at speed (4 m/s faster than they move away, about 9 mph) and they come off; you stay on, slower. Run into each other head on and both do. Slower than that, riders pass through one another, so nobody can block the way.

The game of whoever rams sees it first and says so (`knock`). The server checks that both are on their bikes, near enough and fair game, and tells the two of them; the other's own game then throws them (`src/spill.js`). Nobody can be hit, or hit anybody, while they are down or on foot, for 5 seconds after they are back on the bike, for 12 after they arrive, for 5 after a jump across the map, or while they look at the map, the menu or a dock. "Leave me be" in the menu switches it off for good, and tag with it.

**Tag** (`tag.mjs`): one rider is it, and passes it on by ramming somebody; a touch is enough then, and they are a little faster. When two riders meet head on it is passed on once, whichever of them the server hears first. Whoever is it after three minutes loses. A round starts when three or more riders have been within 60 m of each other for ten seconds, or when somebody knocks another off while neither is playing: whoever was hit is it. Riders who come within 100 m of whoever is it join in, and those who stay more than 250 m away drop out. If whoever is it leaves, the nearest player takes over. After a round there is a pause of 45 seconds.

Voices are off until a rider turns them on. They pass through the server as they are (Opus, about 3 kB/s for each listener) and are not kept or listened to; a rider can mute somebody, for themselves, in the menu. Whoever is off the street, at a dock for instance, neither hears nor is heard: the others could not see or mute them. Riding alone turns the microphone off.

Nothing about a ride is stored: no accounts, no addresses, no log of who rode where. When a rider leaves, the server forgets them. Only photos that riders post on Borisgram are kept. Riders can type a name of up to 20 letters and digits, which everybody sees; it is not checked for rude words. Until then the game makes one up. The city map shows everybody in London by name.

## Borisgram

Photos taken with the phone in the game can be posted for everybody to see (`gram.mjs`; requests are listed at the top of that file). They are kept in a Postgres database, with the name the rider goes by, the street, a caption from a fixed list, and a hash that lets the same browser delete them again. The newest 1,000 stay. Each has a public page, `/p/12`, whose picture X and others show as a card.

The server checks that a photo is an ordinary JPEG of a sensible size, but **not what is on it**: somebody who sets out to could post a picture that is not from the game. A photo is hidden once three riders have reported it, and whoever knows `GRAM_KEEPER` can delete any: `curl -X POST -H "x-keeper: $GRAM_KEEPER" https://your-server/gram/12/remove`. A rider can post 8 photos in ten minutes.

## Run it

`npm install && npm run together` in the main folder builds the game and serves it with the shared London on http://localhost:8080. Other computers on the same network can open it at that computer's address.

The `Dockerfile` in the main folder makes one image of both. It listens on `PORT` (8080), and its health path is `/healthz`.

**Run exactly one copy of it.** Two copies are two separate Londons, whose riders cannot see each other. The host must pass WebSockets through, on `/world`. If the line drops, as it does when a new version goes out, games connect again by themselves. Many hosts also cut every line after five minutes, so each game moves to a new one after about four, and the other riders notice nothing.

| Setting | What it does |
|---|---|
| `PORT` | 8080 unless set |
| `SITE` | Folder of the built game to serve. Without it only the WebSocket is there |
| `MAX_RIDERS` | 300 unless set (70 in the `Dockerfile`, because some hosts pass on only 80 requests at a time, and each rider holds one). More are turned away and ride alone |
| `IDLE` | 180 unless set: seconds after which a rider who sends no place, such as a tab left in the background, makes room for somebody else. The game comes back when somebody looks at that tab |
| `DATABASE_URL` | A Postgres database for Borisgram. Without it the app says that it is not open yet; the tables are made by themselves |
| `GRAM` | `memory` keeps the photos only until the server stops, for trying it out |
| `GRAM_KEEPER` | A password for deleting any photo. Without it only riders can delete their own |
| `HASTE` | 1 unless set. For the tests: makes the pauses and rounds of tag that many times shorter |
| `ORIGINS` | Addresses whose pages may connect, separated by commas. Unless set, only pages from the server's own address |

If the game is hosted elsewhere, build it with `WORLD_URL=wss://your-server/world` and put the game's address in `ORIGINS`. Without `WORLD_URL` the game is built for riding alone.

While developing: `ORIGINS=http://localhost:5199 node world/server.mjs`, `npm run dev`, then open http://localhost:5199/?world=ws://localhost:8080/world in two windows.

## Test it

`npm test` here plays the server with pretend riders. `node test.mjs load 300` puts 300 riders in one crowd, which is the worst case, and prints the cost: about 60% of one processor, 112 MB, and 23 kB/s to each rider, most of it pedestrians.

`node tools/ram.mjs` in the main folder plays the real game against a pretend rider: ramming, being rammed, tag, and "Leave me be". With a folder as its argument it also takes pictures, which without a graphics card is so slow that the round may run out in between.

`node tools/phone.mjs` in the main folder presses its way through the phone in the real game: an order, photos, Borisgram and sharing. Add `touch` for a phone's screen.

`node tools/shared.mjs` in the main folder opens the real game twice and checks that both riders see the same people and the same falls. It needs a game built with `WORLD_URL=/world`, and Chrome.

## Messages

Places are binary (`wire.mjs`); the rest is JSON. A place also says whether the rider has come off, is running back, and where the bike lies; the server adds whether they can be run into and whether they are it.

| From | Message | Meaning |
|---|---|---|
| game | `hello` `{key, name, coat, with}` | `key` is a secret of this tab, `with` the word from an invitation link. `people: 1` says that this game understands pedestrians |
| server | `welcome` `{id, code, at, friend, online}` | `code` goes in your own invitation link, `at` is where to start |
| server | `meet` `{id, name, coat}`, `part` `{id}` | somebody came near, or went |
| game | `name` `{name}` | a new name. The server passes it on with the rider's `id` |
| game | `map` | asks where everybody is; the answer is `map` `{all: [[id, name, x, z, off the bike]]}` |
| game | `ears` `{on}` | whether this rider wants to hear voices, and be heard |
| both | voice (binary) | a few pieces of Opus, 512 bytes at most. Passed on to at most 40 m, and nobody hears more than six at once |
| both | pedestrians (binary, first byte 254) | where the people are that this rider's game moves, five times a second, and now and then what they look like. Passed on to everybody who can see the rider |
| both | `fall` `{id, turn, x, z, yaw, v, ph, bx, bz, bh, bv, hl, hw, gx, gz}` | this rider has knocked somebody over: who, where, and where the bike was, or the car that slid into them. The server adds `by`, and drops what cannot be, such as a car of less than no length |
| game | `calm` `{on}` | this rider cannot be run into just now, or does not want to be |
| game | `knock` `{id, nx, nz}` | this rider has run into another, in that direction |
| server | `knock` `{by, id, vx, vz, nx, nz}` | it counts: `id` comes off. Sent to the two of them |
| server | `miss` `{id}` | it does not count |
| server | `tag` `{it, name, left, n}` | who is it, seconds to go, how many play. `it: 0` ends it, with `lost` (whose number) if time ran out or `alone` if nobody was left |
| both | `bell` | rung, and heard by those nearby |

A rider can still send false places if they set out to. They could turn up in odd spots, and could knock over riders close to where they claim to be, though no faster than twice a second and never somebody who is left alone. In the same way they could send false pedestrians near themselves, or knock over people within 70 m.
