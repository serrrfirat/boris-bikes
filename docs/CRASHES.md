# Cars that crash

A vehicle that is hit hard stops following its lane, slides and spins, knocks into what is there, waits a moment and drives back. `src/crash.js` does all of it; `v.loose` is there while it lasts, and only `crash.js` moves the vehicle then.

- **slide**: a free body on the ground with locked wheels. It meets other vehicles, walls, posts and trees, and the rows of parked cars. A driver who is hit at less than 2.4 m/s stays in the lane.
- **sit**: at rest, lights flashing, 0.9 to 2.3 s.
- **home**: steers back to the nearest lane, forwards and backwards by turns. After 6 s it ignores posts, after 13 s everything but people, so that no street stays blocked.

A bike must close in at 3.5 m/s or more. It counts as 420 kg, about four times too heavy, because a real one would hardly move a car. Buses and fire engines only brake. Mopeds and cyclists fall on their side. A sliding car knocks people over.

`traffic.hit(p, v)` sets `traffic.smash` for a hard hit: `{ car, v, nx, nz, cx, cz }`, the closing speed, the way out of the car and the car's velocity there. `traffic.crash.bangs` are the sounds to play.

Test: `node tools/test.mjs crashes [part/of]`. `DRY=1` in front leaves out all drawing, for a computer without a graphics card.

The method follows "Traffic collision handoff" of blueprintbin.com; the code is our own.
