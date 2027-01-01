import { notes, type Said, stored } from '../lay.ts';

const B = 'large';

// what the made-up customers say, four ways for each of fifteen subjects
const ABOUT: Readonly<Record<string, readonly [string, string, string, string]>> = {
  queue: [
    'The queue was too long',
    'I waited 20 minutes to pay',
    'Only one till was open',
    'The queue blocks the door',
  ],
  bread: [
    'The rye bread is the best in town',
    'Bread is sold out by noon',
    'I miss the seeded rolls',
    'The bread was warm',
  ],
  staff: ['The staff are kind', 'Somebody helped me to the car', 'Nobody said hello', 'They know my name here'],
  price: ['Cheese has become dear', 'Good value for fruit', 'Prices are hard to read', 'I like the half-price shelf'],
  parking: [
    'There is nowhere to park',
    'The parking machine is broken',
    'Free parking would help',
    'Bikes block the spaces',
  ],
  hours: [
    'Open earlier on Sundays',
    'Closing at eight is too early',
    'The opening hours online are wrong',
    'Open late on Fridays',
  ],
  toilet: [
    'The toilet was locked',
    'The toilet was clean',
    'There is no changing table',
    'I had to ask for the toilet key',
  ],
  signs: [
    'I could not find the eggs',
    'The signs are too high up',
    'Things move every month',
    'The map by the door helps',
  ],
  app: ['The app logs me out', 'I use the app for the offers', 'The app is slow', 'My points were missing in the app'],
  coffee: [
    'The coffee corner is lovely',
    'The coffee is weak',
    'Two more tables for coffee',
    'Coffee for a fair price',
  ],
  fruit: ['The apples were soft', 'Fruit from nearby farms', 'The berries were mouldy', 'The pears are always ripe'],
  waste: ['So much plastic', 'Let me bring my own jars', 'Good that you give food away', 'Bags should be paper'],
  sound: ['The music is too loud', 'A quiet hour would help my son', 'I like the radio', 'The freezers hum'],
  delivery: [
    'My delivery came late',
    'The driver was friendly',
    'Two eggs were broken on delivery',
    'Delivery is too dear',
  ],
  bottles: [
    'The bottle machine was full',
    'The bottle machine is fast now',
    'It smells by the bottle machine',
    'The bottle slip was lost',
  ],
};
const WHO = ['First visit.', 'Comes every week.', 'Shops for two.', 'Has shopped here for ten years.', 'Comes by bus.'];

const SUBJECTS = Object.entries(ABOUT);
// one subject after another, so no two notes side by side are about the same thing
const SAID: readonly Said[] = WHO.flatMap((who, w) =>
  [0, 1, 2, 3].flatMap(i => SUBJECTS.map(([subject, lines]): Said => [`${subject}-${i}-${w}`, lines[i] ?? '', who])),
);

export const large = stored(B, 'Customer survey', notes(B, SAID, { x: 0, y: 0 }, 20));
