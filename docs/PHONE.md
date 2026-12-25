# The phone

`F`, or the Phone button, takes it out while the ride goes on. The number keys press what is on its screen. `src/phone/phone.js` draws it: each app is a function that writes its screen, and `tick()` changes the numbers on it in place.

## In her hand

Through her own eyes, her right hand comes off the bars and holds the phone up. The case, thumb and fingers are drawn in the world (`src/phone/held.js`); the page draws only the lit glass, so it stays sharp and can be pressed. Every frame `follow()` reads where the page has its phone and puts the hand behind it, so to move or resize the phone, change only `.phone.held` in `style.css`. How it lies in the hand is in `src/hero/grasp.js`. Her fingertips lie over the glass: the page is above the world and would hide them, so `uncover()` cuts the lit glass away there with a mask. The arm is cut from the film version of her by `tools/hero/hold-bake.mjs` (`hero-hold.json`); run that again after a new bake of her.

From outside she holds the same phone and looks at it (`texting()` in `src/hero/acts.js`), and the page shows its own phone beside her. Other riders do not see it.

## Scoff, the orders app

`src/phone/orders.js`; kitchens, dishes and customers are in `menu.js`, with their pictures (emoji, so there is nothing to load). All of them are made up, the streets are real. The screens follow what delivery apps look like, without anybody's name or logo. `chart()` draws the map of the way there.

1. Online, there are up to three orders from kitchens nearby, each for 75 seconds.
2. An accepted order becomes the game's job (`game.job.order`), so the beam, the route and the signpost work as for the errands. Stop within 11 m of the kitchen, slower than 3 m/s, to collect it. She must be on the bike.
3. The bag rides in the front tray. It is hot for as long as a gold medal ride would take, and stone cold after 2.4 times that. Bumps, landings and falls damage it (`jolt()`), and the bag gets squashed.
4. At the door: the fare is £2.40 and £2.20 a kilometre, a quarter more in the rain and £1 more at night. The tip, up to £1 and half the fare, is multiplied by heat and by how whole it is. One to five stars come from the same two.

Earnings, tips and the last twenty ratings are in `ui.saved.orders`. Ten deliveries unlock a bike colour.

## The camera

The game's photo mode, held up as a phone. What is inside the frame is kept in this browser (`roll.js`, IndexedDB, the newest 60), and the album works as before.

## Borisgram and X

`gram.js` here, `world/gram.mjs` on the server. The app is only there in a game built with `WORLD_URL`. See `world/README.md` for what is kept.

Share to X opens X's own page for a new post, with the caption and a link to the photo's page. X takes no picture that way; it shows the one on the linked page as a card. The rider presses Post there. So a photo has to be on Borisgram first, and the button says so.

## Test it

`node tools/test.mjs orders` rides orders in traffic. `node tools/phone.mjs` presses the buttons, and takes pictures if given a folder. `node world/test.mjs Borisgram` checks the server, with `DATABASE_URL` set to an empty test database if you have one.

Pictures taken with `DRY=1` or by `tools/phone.mjs` lack the soft light of the sky, so skin looks dark, cracked and orange in them. Do not judge looks by those.
