# The shared London

A small service that lets people see each other ride. Each game sends its rider's place ten times a second, and the server passes it on to the 30 nearest riders within 250 m. Everybody is in the same London. Riders within 40 m can talk to each other. They also see the same pedestrians, and when one rider knocks somebody over, the others see that person fall. Traffic is still each player's own.

Voices are off until a rider turns them on. They pass through the server as they are (Opus, about 3 kB/s for each listener) and are not kept or listened to; a rider can mute somebody, for themselves, in the menu.

Nothing is stored: no accounts, no addresses, no log of who rode where. When a rider leaves, the server forgets them. Riders can type a name of up to 20 letters and digits, which everybody sees; it is not checked for rude words. Until then the game makes one up. The city map shows everybody in London by name.

## Run it

`npm install && npm run together` in the main folder builds the game and serves it with the shared London on http://localhost:8080. Other computers on the same network can open it at that computer's address.

The `Dockerfile` in the main folder makes one image of both. It listens on `PORT` (8080), and its health path is `/healthz`.

**Run exactly one copy of it.** Two copies are two separate Londons, whose riders cannot see each other. The host must pass WebSockets through, on `/world`. If the line drops, as it does when a new version goes out, games connect again by themselves. Many hosts also cut every line after five minutes, so each game moves to a new one after about four, and the other riders notice nothing.

| Setting | What it does |
|---|---|
| `PORT` | 8080 unless set |
| `SITE` | Folder of the built game to serve. Without it only the WebSocket is there |
| `MAX_RIDERS` | 300 unless set (70 in the `Dockerfile`, because some hosts pass on only 80 requests at a time, and each rider holds one). More are turned away and ride alone |
| `ORIGINS` | Addresses whose pages may connect, separated by commas. Unless set, only pages from the server's own address |

If the game is hosted elsewhere, build it with `WORLD_URL=wss://your-server/world` and put the game's address in `ORIGINS`. Without `WORLD_URL` the game is built for riding alone.

While developing: `ORIGINS=http://localhost:5199 node world/server.mjs`, `npm run dev`, then open http://localhost:5199/?world=ws://localhost:8080/world in two windows.

## Test it

`npm test` here plays the server with pretend riders. `node test.mjs load 300` puts 300 riders in one crowd, which is the worst case, and prints the cost: about 60% of one processor, 112 MB, and 23 kB/s to each rider, most of it pedestrians.

`node tools/shared.mjs` in the main folder opens the real game twice and checks that both riders see the same people and the same falls. It needs a game built with `WORLD_URL=/world`, and Chrome.

## Messages

Places are binary (`wire.mjs`); the rest is JSON. A place also says whether the rider has come off, is running back, and where the bike lies.

| From | Message | Meaning |
|---|---|---|
| game | `hello` `{key, name, coat, with}` | `key` is a secret of this tab, `with` the word from an invitation link. `people: 1` says that this game understands pedestrians |
| server | `welcome` `{id, code, at, friend, online}` | `code` goes in your own invitation link, `at` is where to start |
| server | `meet` `{id, name, coat}`, `part` `{id}` | somebody came near, or went |
| game | `name` `{name}` | a new name. The server passes it on with the rider's `id` |
| game | `map` | asks where everybody is; the answer is `map` `{all: [[id, name, x, z, off the bike]]}` |
| game | `ears` `{on}` | whether this rider wants to hear voices, and be heard |
| both | voice (binary) | a few pieces of Opus. Passed on to at most 40 m, and nobody hears more than six at once |
| both | pedestrians (binary, first byte 254) | where the people are that this rider's game moves, five times a second, and now and then what they look like. Passed on to everybody who can see the rider |
| both | `fall` `{id, turn, x, z, yaw, v, ph, bx, bz, bh, bv, hl, hw, gx, gz}` | this rider has knocked somebody over: who, where, and where the bike was, or the car that slid into them. The server adds `by` |
| both | `bell` | rung, and heard by those nearby |

A rider can still send false places if they set out to. They could turn up in odd spots, but riders pass through one another, so they cannot get in anybody's way. In the same way they could send false pedestrians near themselves, or knock over people within 70 m.
