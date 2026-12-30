// Everything the game says.
export const STORY = [
  'On a Tuesday, at ten past four, the ground hummed one low note.',
  'By five o\'clock the Risen were walking. Things as tall as towers, with nowhere in particular to go.',
  'Everybody ran indoors, shut the curtains, and waited to be fetched.',
  'Nobody came. The soldiers had gone. The buses had gone. The birds had their doubts.',
  'But the four o\'clock walking tour had only just begun, and its guide does not leave people behind.',
  'You have an orange umbrella, sensible shoes, and one old aircraft waiting at the meeting point.',
  'Please stay together, everyone. This way.'];
export const ENDING = [
  'The last aircraft lifts out of Aldermoor with its lamps on and its floor full of strangers.',
  'Somebody is sharing out biscuits. Somebody is asleep on a tuba.',
  'Far below, the Risen turn slowly in the empty streets, as if they had forgotten what they came for.',
  'The guide counts heads, twice, and writes the number down.',
  'Then folds the umbrella. For now.',
  'Three more places have been heard on the radio. The people you brought home will help you reach them.'];
export const BRIEF = {
  aubry: ['The first stop', 'Walk past the houses and people will come out and follow you. Lead the whole line back to the aircraft.'],
  calder: ['The harbour', 'The quays are open ground with no cover. Something is running up and down the streets behind them.'],
  veld: ['Canal town', 'Every bridge is a bottleneck, and the water is occupied.'],
  fosco: ['On the hill', 'The lanes are narrow and very quiet. Keep them that way.'],
  harrow: ['The grid', 'Wide avenues, long blocks, and something longer than a block going round them.'],
  ochava: ['Cut corners', 'Many doors are barred here. And some of the houses were not here last week.'],
  norrby: ['The north', 'Low sun, long shadows, and wings. Watch the end of your line.'],
  bahr: ['The old souk', 'A thousand flat roofs. Check each one through the heat glass before you knock.'],
  linden: ['The star fort', 'Three gates are blocked. Bring enough hands and they can be cleared.'],
  kumoi: ['After dark', 'The power is still on. Nobody knows who is paying for it.'],
  seren: ['The islands', 'Seven islands, eight bridges, and three things that swim.'],
  alder: ['The capital', 'Everyone who could not leave is here. So is the one that covers the sky.'],
  fair: ['Off the map', 'The fair was still running when everyone hid. Nobody thought to turn off the lights.'],
  field: ['Off the map', 'The passengers of eleven cancelled flights would like a word with somebody.'],
  belrose: ['Off the map', 'Two mazes, one palace, and the garden party that never went home.'] };
// name, what it notices, what to do about it
export const BEASTS = {
  stilt: ['Stilter', 'Strides over the roofs and sees whatever stands in its beam.', 'Put a tall house between you, or stay out of the light.'],
  lurcher: ['Lurcher', 'Patrols the streets. When it sees you it charges in a straight line.', 'Step round a corner. It cannot turn, and walls make it dizzy.'],
  trawler: ['Trawler', 'As long as a train, always on the same round. It never looks up.', 'Wait for the tail, then cross behind it.'],
  gloam: ['Gloam', 'Circles overhead and takes people from the end of a long line.', 'When it screeches, stop and huddle. It hates the umbrella.'],
  listener: ['Listener', 'Blind, but it hears running from a very long way off.', 'Walk. If it turns your way, walk somewhere else.'],
  lodger: ['Lodger', 'Wears a house. It wakes when you come close.', 'Through the heat glass its house is cold, with one blue ring.'],
  gulper: ['Gulper', 'Sits in the water. Its tongue is long, fast and perfectly straight.', 'Keep a house between you, or be somewhere else when it opens its mouth.'],
  overcast: ['Overcast', 'Too big to see whole. You will only meet its shadow.', 'When the shadow is over you, stand completely still.'] };
export const ITEMS = { tea: ['Hot tea', 'Your breath is back'], smoke: ['Smoke', 'Nothing can see you for eight seconds'], flare: ['Flare', 'The Risen will look at this instead'], clock: ['Clock', 'Half a minute more'], lift: ['Skyhook', 'Lifts your whole line straight home'] };
// shown once each, the first time they matter
export const HINTS = {
  move: 'Walk close to the houses. The people inside will come out and join your line.',
  back: 'That is a good number. Follow the orange arrow back to the aircraft.',
  map: 'Green dots on the map are people. Bigger dots, more people.',
  heat: 'Hold {heat} to look through the heat glass and see who is still indoors.',
  run: 'Hold {run} to run. It costs breath, and some things can hear it.',
  tight: 'Hold {tight} to huddle. The line closes up behind you, and flying things keep away.',
  ring: 'Walk right round a block until you meet your own line. Everyone inside comes out at once.',
  shut: 'These doors are barred. Lead your line in a full circle round the house to get them out.',
  item: 'Press {item} to use what you are carrying.',
  lift: 'That is enough to leave. Press {lift} at the aircraft to go, or stay and find more.',
  vip: 'Someone people have been asking about. Bring them home.',
  scatter: 'They have run indoors to hide. You can fetch them again.',
  gate: 'The gate is blocked. Bring {n} people and stand by it.' };
