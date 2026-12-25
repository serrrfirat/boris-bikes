# The lead character

**Rosie**, a young Londoner, invented. *Knows every shortcut in London and never takes one.* Mustard jacket with the hood down, black fine-ribbed crew-neck, dark jeans turned up over rust socks, white trainers with a tan heel, olive rucksack with leather straps, long honey-blonde hair to the upper chest (ash roots, golden lengths, light ends, parted near the middle, soft waves from the cheekbones down), a small gold hoop with a pearl drop at each ear, fair skin with light freckles, grey-blue eyes. No helmet in the film; `hero.helmet(true)` for the game.

Everything is made in code. There are no downloads, so there is nothing to credit.

| file | what |
|---|---|
| `src/hero.js` | class `Hero`, and `HERO` (name, line, colours of sleeve, cuff, hands: `glove: null` means bare) |
| `src/hero/rig.js` | the bones: name, parent, place in cm |
| `src/hero/body.js` | bends the skeleton: spine, arms, legs, fingers round a bar, face |
| `src/hero/acts.js` | what she does: riding pose and film actions, as plain functions of time; `blink` |
| `src/hero/smile.js` | her smile: two morphs (left and right half) worked out from the resting face when the meshes load |
| `src/hero/skin.js` | materials, eyes, helmet, loading; `handSkin` for the hands over the bars |
| `src/rider.js` | her bare hands, knitted cuffs and sleeves as the game shows them over the bars; `load()` fills them |
| `src/hero/finish.js` | wear and rain on the bike she rides (`wear(meshes)`); the bikes at the docks keep the plain materials |
| `src/hero/wet.js` | rain drops (GLSL), the tile of scratches, the tile of pores and threads |
| `tools/hero/grip.mjs`, `grip-bake.mjs` | the hand on the grip, sculpted -> `hero-grip.*` (45 s) |
| `tools/hero/sleeve-bake.mjs` | cloth settled on an arm, in two poses -> `hero-sleeve.*` (1 to 2 min; `--keep` only paints again) |
| `tools/hero/hold-bake.mjs` | her right arm out of `hero-film.json`, to hold the phone -> `hero-hold.json` (1 s) |
| `tools/hero/strands.mjs` | the picture of strands -> `hero-hair.webp` |
| `tools/hero/*.mjs` | the sculpt (distance functions), its colours and weights; `hairhull.mjs` is the bed of the hair with its ten long clumps, `curls.mjs` the locks and lashes on it and the room her coat takes up |
| `tools/hero-bake.mjs` | sculpt to `public/data/hero-*` (`--half` for a quick half size pass) |

## Use

```js
const hero = await new Hero(scene).load('play');   // 'film' for close shots; may be called again later to raise it
hero.attach(bike);                                 // the game: follows bike.pose, setView, rider and camera by herself
const at = hero.play('hire', t, { frame: { x, y, z, yaw }, eye: [x, y, z] });
hero.release();                                    // back to the game
```

`play` depends only on `t` (seconds), so it can be scrubbed, slowed or reversed. `frame` is where the bike stands when the action begins, yaw a compass bearing in radians. `eye` is whom she looks at, in that frame: x right of the bike, y up, z behind it. It moves the attached bike too and returns its place, so the next action can start there: `{ x, y, z, yaw, pitch, lean, steer, roll, crank, v, len }`.

| action | seconds | |
|---|---|---|
| `hire` | 12.5 | walks up from behind on the left (0 to 3.1), takes the bar and saddle (4.0), pulls the bike out backwards and round to `side` 1 right or -1 left (4.5 to 7.8), steps over (9.3), settles, looks at `eye` and smiles with closed lips (10.7 to 12) |
| `go` | 7 | follows `hire` with the same `frame` and options: pushes off, wobbles, stands on the pedals, sits, rides away at `speed` |
| `wheelie` | 3.9 | front wheel up .3 to .85, held to 2.75, lands at 3.1 and she laughs; `speed` |
| `wave`, `bell`, `ride`, `idle` | 3.2, 1.4, 8, 8 | `wave` works stopped or with a `speed`; `ride` takes `lean`, `steer`, `stand`, `look`, `brake` |

To cut the walk, start `hire` at t = 3. Each foot is set down once and stays.

Through her eyes: `hero.show(true); hero.eyes(true)`, put the camera at `hero.eye()` and hide `bike.hands` and `bike.arms`. Her arms, coat and legs stay, her head is left out. Look down about 35 degrees at a wide angle to see both hands.

## Face, hair and skin

- `face.smile` 0 to 1.15: up to .76 the lips stay shut, above it they part. The smile is a shape (`smile.js`), the lids, brows and lips are bones; `crook` (.07) lifts her left corner a little more.
- Blinks come every two to six seconds, about 18 a minute, some double, some halfway.
- Skin, hair and cloth take warm light part of the way back to white (`EYE_USED` in `skin.js`), as an eye does. Without it she turns orange at golden hour and under lamps.
- The wheelie has the wide smile (1.15), looking into the camera the calm one (.72). The lids stay open in both.
- At rest the upper lid covers the top of the iris (`lidUp` in `head.mjs`; the lashes follow it). The gap between the round eyeball and the inner corner is filled by a small patch in `eyeballs()` (`skin.js`), white turning to rose, fixed to the head.
- The film's finish tints pure black red, so the pupils are a cool near-black, not black.

## Long hair

- **Shape.** `CLUMPS` in `hairhull.mjs`: two before each shoulder, six behind over the hood and the top of the bag. Each is a line through the air; it is pushed clear of coat, hood, collar, bag and neck (`wear`) when it is made. Length, width and wave are numbers in that list. Locks (`curls.mjs`) run from the parting into a clump and down it.
- **Colour** follows `grown`: 0 at the parting, 1 at the longest tips. The three colours of the locks are in the `hair` material in `skin.js`, those of the bed in `LOOK` in `parts.mjs`. Change both.
- **Bones.** No extra ones: head above, chest where it lies on the coat, neck between (`carried`).
- **Movement** is in the vertex shader (`HAIR` in `skin.js`), a plain function of the pose and of `STIR`, so in the film of `t` alone. `hairFall`: hangs down when she leans, drapes on the bag, streams with speed. `hairOut`: keeps it out of coat, hood, collar and bag, by a small grid of distances baked into `hero-*.json` (`room`). The body, the locks and the shadow use the same lines.
- `hairOut` works in her own space, so it takes `bindMatrixInverse * bone`. Without the inverse all looks right in the studio, where she stands at nought, and fails in the street. **Check hair in the street too** (`street.mjs`, `game-stopped.png`).
- If the coat, hood or bag changes shape, bake again: the clumps and the grid follow.
- **Shade.** The hair must stay without `alphaToCoverage`, and ends with alpha -1, which tells `light/finish.js` to leave out most corner shade and all contact shadow: they show as dark blotches between the locks. It asks for its shadow 18 cm towards the sun (`DEEP`), so it is not shaded by itself. Locks cast no shadow, the bed under them does.
- The ear rings are part `hoop` (kind 3). The bed is hollowed round the lobe so that they show.

Triangles, body and locks: film 41 + 51.5 thousand, play 12.4 + 11.6 thousand, far 3 thousand.

## Measures

Height 1.78 m, a little more with hair. Hip to ankle .86, arm .54. On the saddle the hips sit at 1.158, .322 behind the crank line. When the bike stops she comes forward off the saddle with her left foot on the ground, as the saddle is too high to sit and reach.

The numbers for the bike are in `BIKE` in `acts.js`. **If the model of the bike changes its bars, pedals or saddle, change them there.**

## Checks

```
node tools/hero/check.mjs                                   # feet, hands, knees in numbers, no browser
node tools/hero.mjs turn film        node tools/hero.mjs face film
node tools/hero.mjs act film hire 12 1 9.6                  # 12 frames from two sides, from 1 s to 9.6 s
node tools/hero.mjs pose film ride 2 '{"stand":1}' "az,el,distance,x,y,z,fov"
node tools/hero.mjs look film .72 golden 2.3 name           # six sides of head and hair: smile, morning | golden | night, distance (.95 close). BED=1 hides the locks
CORES=5 node tools/hero-bake.mjs                            # sculpt again, about 25 s
node tools/hero/street.mjs                                  # in the real game, with draw calls and cost
```
Pictures go to `work/hero`.

## Seen from half a metre
- The hand is one sculpt, mirrored for the left. `thin` on each point says how much light comes through; the skin glows red there with the sun behind it.
- The sleeve blends between two settled cloths, `bike.arms.fold` (left, right): 0 bars straight, 1 arm drawn in. `folds()` in `src/bike.js` sets it from steering, braking, pedalling and bumps. Its relief sheet holds both poses, x y and x y.
- `model('boris_bike', -1)` is the fine version of the bike, for her alone and only at high quality: smooth tray, webbing with steel hooks, rounder tubes. `fine()` in `src/bike.js` picks it; medium and low get the ordinary shape with the same wear.
- Through her own eyes she has a body. `Hero.lap()` shows two extra meshes made by `parts()`: legs, coat hem and chest cut from the play body (drawn only when the view is turned down), and her whole far shape, unseen, that only casts the shadow. They hang on the bike's root, so whoever hides the bike hides them. `own()` in `acts.js` seats her a little further back for this view, puts the left foot down when stopped, and `stoop()` lets her shoulders sink below the lens; `OWN` has the measures.
- `inside()` watches the camera: while it is still on its way down from the map she is drawn whole, and the sleeves take over at 1.7 m. Looking over the shoulder, coat (1.45 rad) and sleeves (1.85 rad) are left out. In the film the game's bike is put away by layers; `inside()` must then keep her hidden too, or two Rosies stand in the shot.
- The sleeve goes on over the shoulder and down her back (`OVER` rings in `src/rider.js`), so looking down or aside never shows an open end.
- `vRim` in `skin.js` shades the wet edge of the lids, the inner corner of the eye and the line between the lips; they shone as bright threads.
- Hair: the length of `along` (0.3 to 1) says how near a lock's end is; its hairs stop there one by one. The red of the strand picture is light and dark, the blue tells strands apart.
