// Errands for a Boris bike. item: a model from the workshop, carried in the front tray.
export const JOBS = [
  { id: 'guards', item: 'teapot', scale: .52, name: 'Tea for the guard', a: ['Jermyn Street', 51.50865, -.13675], b: ['Buckingham Palace', 51.50165, -.13985], go: 'The guard has been standing since six. Take the tea before it goes cold.', end: 'The guard cannot smile on duty. You saw the moustache move.' },
  { id: 'supper', item: 'fish_and_chips', scale: .5, name: 'Supper at the Globe', a: ['Borough High Street', 51.50455, -.0905], b: ['Shakespeare’s Globe', 51.50765, -.0968], go: 'Hamlet is on in ten minutes and has not eaten.', end: 'To eat, or not to eat. He ate.' },
  { id: 'judge', item: 'cream_tea', scale: .44, name: 'Cream tea for the judge', a: ['Leather Lane', 51.5201, -.1093], b: ['Royal Courts of Justice', 51.51335, -.1130], go: 'The court is in recess. The scones are not to be jolted.', end: 'Verdict: jam first. No appeal.' },
  { id: 'corgi', item: 'corgi', scale: .62, name: 'One lost corgi', a: ['Soho Square', 51.5148, -.1318], b: ['Buckingham Palace', 51.50165, -.13985], go: 'Found outside a cheese shop. The collar says: return to the Palace.', end: 'Home. The Palace thanks you, and asks about the cheese.' },
  { id: 'raven', item: 'raven', scale: .75, name: 'The ravens are one short', a: ['Monument', 51.5104, -.0859], b: ['Tower of London', 51.5092, -.0781], go: 'If the ravens leave the Tower, the kingdom falls. No pressure.', end: 'All present. The kingdom stands.' },
  { id: 'member', item: 'fish_and_chips', scale: .5, name: 'Order, order', a: ['Strutton Ground', 51.4974, -.1332], b: ['Palace of Westminster', 51.50035, -.1262], go: 'A late vote and a hungry Member. Extra vinegar.', end: 'The ayes have it. The ayes have the chips.' },
  { id: 'interval', item: 'teapot', scale: .52, name: 'Interval tea', a: ['Seven Dials', 51.5137, -.1268], b: ['National Theatre', 51.5066, -.1137], go: 'The interval lasts twenty minutes. The kettle is on the wrong side of the river.', end: 'Curtain up. Cups down.' },
  { id: 'bell', item: 'golden_bell', scale: .5, name: 'A bell for Cheapside', a: ['Aldgate', 51.5138, -.0768], b: ['St Mary-le-Bow', 51.5139, -.0940], go: 'You are a true Cockney if you are born within the sound of these bells. They want one more.', end: 'Hung. Somewhere, a Cockney is born.' },
  { id: 'brolly', item: 'bowler_hat', scale: .5, name: 'Left on the London Eye', a: ['London Eye', 51.5028, -.1172], b: ['Savile Row', 51.5110, -.1403], go: 'One hat, one umbrella, capsule fourteen. The owner is a tailor, and it looks like rain.', end: 'It rained. The tailor was ready.' },
  { id: 'museum', item: 'cream_tea', scale: .44, name: 'Cake for the mummies', a: ['Marylebone High Street', 51.5185, -.1517], b: ['British Museum', 51.51855, -.1266], go: 'Staff only, they say. Four plates, though, and three staff.', end: 'One slice was left by the sarcophagus. It has gone.' },
  { id: 'city', item: 'bowler_hat', scale: .5, name: 'Business as usual', a: ['St James’s Street', 51.5066, -.1389], b: ['Bank of England', 51.51355, -.0889], go: 'From the hatter to the Bank, before the markets close.', end: 'The hat is up two points.' },
  { id: 'crown', item: 'royal_crown', scale: .5, name: 'The long way with the crown', a: ['Burlington Arcade', 51.5088, -.1405], b: ['Tower of London', 51.5092, -.0781], go: 'Back from the polishers. Right across London, and nobody must notice.', end: 'Under glass again. Nobody noticed. It was in a bike tray.' },
  { id: 'pensioners', item: 'cream_tea', scale: .44, name: 'Tea for the Pensioners', a: ['Sloane Square', 51.4921, -.1580], b: ['Royal Hospital', 51.4873, -.1602], go: 'Scarlet coats, medals, and nobody has put the kettle on. Mind the jam.', end: 'One lump or two? They have earned three.' },
  { id: 'encore', item: 'bowler_hat', scale: .5, name: 'Last night at the Hall', a: ['King’s Road', 51.4880, -.1680], b: ['Royal Albert Hall', 51.50165, -.1778], go: 'The conductor has lost a hat, and the audience is already waving flags.', end: 'Hats off. Then on. Then off again.' },
  { id: 'nightshift', item: 'fish_and_chips', scale: .5, name: 'Night at the museum', a: ['Pimlico', 51.4893, -.1400], b: ['Natural History Museum', 51.4953, -.1762], go: 'The night guard says something moved in the dinosaur hall. Bring extra chips.', end: 'All bones accounted for. The chips are not.' },
];
// Bikes to unlock. body, trim: colours that replace the blue and the red.
export const LIVERIES = [
  { id: 'blue', name: 'Blue and red', body: null, trim: null, why: '' },
  { id: 'red', name: 'Pillar box', body: 0xa8121b, trim: 0x17191c, why: 'Use 5 docks', got: s => s.docks.length >= 5 },
  { id: 'cab', name: 'Black cab', body: 0x111315, trim: 0xf0a51c, why: 'Photograph 10 things', got: s => Object.keys(s.album).length >= 10 },
  { id: 'green', name: 'Racing green', body: 0x0f3d2a, trim: 0xd9b45a, why: 'Finish 3 jobs', got: s => Object.keys(s.medals).length >= 3 },
  { id: 'plane', name: 'Plane tree', body: 0xb9ad86, trim: 0x5e7340, why: 'Find 20 sights', got: s => s.found.length >= 20 },
  { id: 'pink', name: 'Pedicab pink', body: 0xe0408c, trim: 0xf6e6ee, why: 'Win 6 gold medals', got: s => Object.values(s.medals).filter(m => m === 3).length >= 6 },
  { id: 'tube', name: 'Tube map', body: 0xf2efe6, trim: 0x10307a, why: 'Use 40 docks', got: s => s.docks.length >= 40 },
  { id: 'courier', name: 'Scoff green', body: 0x0f7a55, trim: 0xf7f5ee, why: 'Deliver 10 orders', got: s => (s.orders?.done || 0) >= 10 },
  { id: 'gold', name: 'Golden bell', body: 0xc79a2c, trim: 0x23262b, why: 'Find all 30 golden bells', got: s => s.bells.length >= 30 },
];
