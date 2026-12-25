# People who fall over

Ride into somebody at more than 1.6 m/s (`HIT` in `people.js`) and they are knocked off their stride. They try to keep their balance, and if they can't they fall, put out their arms, lie there a moment, get up and walk on. There is no fixed animation of the fall: it is worked out by physics, with muscles that pull towards a pose.

| File | What it does |
|---|---|
| `src/ragdoll/index.js` | Loads the physics engine and the recordings, 4 seconds into the ride |
| `src/ragdoll/falls.js` | **The bridge to the game**: who is down, the ground, walls, posts, cars and bike near them, and the bones in and out |
| `src/ragdoll/rig.js` | Turns one of the game's bodies into 22 parts with weights, shapes and joints |
| `src/ragdoll/ragdoll.js` | One person: the muscles, and which of the states they are in |
| `src/ragdoll/balance.js`, `fall.js`, `ground.js`, `getup.js`, `react.js`, `feet.js` | What they do in each state |
| `src/ragdoll/world.js` | The physics engine (Jolt), wrapped |
| `public/data/getups.json` | Nine recordings of people getting up and one of somebody standing |

The states: `balance` (stumbling), `fall`, `ground`, `getup`, `balance` again, and `anim` (standing still, about to be handed back to `people.js`).

## How it meets the crowd

- `People.update` starts a fall and keeps it on the person as `p.down`. While it is there, `walk()` and `solve()` leave that person alone: `lying()` looks after them and `falls.draw()` writes their bones. Afterwards `p.back` blends into the walk for 0.7 s (`mixPose`).
- At most 6 people are down at once, 3 on a phone. If there is no room, the bike just slows down, as it did before.
- People who push a pushchair are never knocked over. Somebody hit on a bench gets up and walks off, or stays standing there if no street is near. Whatever somebody holds stays in their hand.
- **Nobody sees a fast bike coming.** Above `HIT` people only step aside after the bell (`aware` in `people.js`). Those who cannot be knocked over still do: people with a pushchair, and everybody while there is no room for another fall or the physics has not loaded. For the old behaviour, set `aware` to true.
- Hitting somebody takes 45% off the bike's speed (`main.js`).
- Cars stop for people lying in the road, through `walkingOver`.

## When the rider comes off

`src/spill.js` runs this. A knock harder than `THROW` (6 m/s, about 13 mph) straight into a wall, a post or a vehicle throws Rosie off.

1. **`fall`**: `Falls.start(p, bones, how)` takes a speed and a spin, so she is thrown rather than tripped. Her own body, not a stand-in from the crowd, is drawn from the physics (`src/hero/limp.js` pairs her bones with the 22 parts). The bike is a loose thing in the same physics (`Falls.loose`) and slides off on its own. A car's bonnet is lower than its roof there, so she goes over it.
2. **`foot`**: she is up after about 5 seconds and the keys now move her: W, A, S and D as the camera sees it, Shift to sprint. A label marks the bike, on the street and on the round map. **Nothing brings her back by itself.**
3. **`mount`**: within 2 m of the bike, E picks it up and she gets on, with the movement from the opening film. R still puts her straight back on the bike.

While she is off it, `bike.pos` is where she is, so that traffic, people, the map and the other riders need not know, and `spill.lie` is where the bike lies.

`src/jar.js` makes a crash heavier: the world all but stops for up to 0.13 s and the picture is jolted. It only wraps the drawing, so the camera itself never drifts. People who asked their computer for less movement get no jolt.

Another rider can throw her off too (`world/README.md`). On the screen of whoever did it the other falls at once, before their own news arrives (`Together.ram`).

Other riders get her place, her launch and the bike's place in the same 16 bytes as ever (`world/wire.mjs`). Their own computer works out the tumble, so it looks a little different to each, and she then gets up where she says she is. To them she looks like one of the people on foot, and not yet like Rosie.

## Keep in mind

- The physics takes 240 steps a second and at most 10 for one picture. Below 24 pictures a second, falls go in slow motion instead of stalling the game.
- The recordings were made for a skeleton whose arms stand further from the body than those of the game's people. `makeRig` works out a turn for each bone (`fix`) that makes up for it. A new body in the cast needs nothing special.
- The engine is about 2 MB, fetched only once the ride is under way. If it does not load, nobody falls over and the game goes on.
