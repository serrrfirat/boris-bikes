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

## Keep in mind

- The physics takes 240 steps a second and at most 10 for one picture. Below 24 pictures a second, falls go in slow motion instead of stalling the game.
- The recordings were made for a skeleton whose arms stand further from the body than those of the game's people. `makeRig` works out a turn for each bone (`fix`) that makes up for it. A new body in the cast needs nothing special.
- The engine is about 2 MB, fetched only once the ride is under way. If it does not load, nobody falls over and the game goes on.
