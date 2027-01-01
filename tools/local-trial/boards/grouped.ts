import { group, notes, type Said, stored, wires } from '../lay.ts';

const B = 'grouped';

const BEDS: readonly Said[] = [
  ['bed-south', 'South bed', 'Tomatoes and basil. Gets sun all day.'],
  ['bed-north', 'North bed', 'Salad and spinach. Shade after 14:00.'],
  ['bed-herbs', 'Herb bed', 'Mint in a pot, or it takes over.'],
  ['bed-berries', 'Berry bushes', 'Six currants, planted last autumn.'],
  ['soil', 'New soil', 'Two cubic metres for the raised beds.'],
  ['compost', 'Compost', 'Turn it every other week.'],
  ['water', 'Watering', 'The tap is off until April.'],
];
const PEOPLE: readonly Said[] = [
  ['ingrid', 'Ingrid', 'Teaches year 5. Has the key to the shed.'],
  ['omar', 'Omar', 'Caretaker. Can lift the soil with the tractor.'],
  ['parents', 'Parents’ group', 'Eleven have signed up for spring.'],
  ['year5', 'Year 5', 'Sow in March.'],
  ['year7', 'Year 7', 'Build the benches.'],
  ['summer', 'Summer watch', 'Someone has to water in July.'],
  ['kitchen', 'School kitchen', 'Will cook what we grow.'],
];
const MONEY: readonly Said[] = [
  ['grant', 'Grant from the town', '15 000, and a report in December.'],
  ['budget', 'Budget', '22 000 for the year.'],
  ['seeds-cost', 'Cost of seeds', '900, if we save some of our own.'],
  ['timber', 'Cost of timber', '4 300 for three benches.'],
  ['stall', 'Market stall', 'Sold vegetables for 2 150 last year.'],
  ['tools-cost', 'Cost of tools', 'Ten small spades at 89 each.'],
  ['receipts', 'Receipts', 'In the red folder in the office.'],
];
const EVENTS: readonly Said[] = [
  ['sowing', 'Sowing day', '21 March, if the ground has thawed.'],
  ['workday', 'Work day', 'Saturday 26 April. Soup for everyone.'],
  ['openday', 'Open day', '12 June, with the choir.'],
  ['harvest', 'Harvest party', 'The last Friday in September.'],
  ['visit', 'Visit from the nursery', 'Twenty small children in May.'],
  ['talk', 'Talk about bees', 'A beekeeper comes on 8 May.'],
  ['photo', 'Photo day', 'The same spot, once a month.'],
];
// each in no group, and plainly about one of them
const LOOSE: readonly (readonly [into: string, ...Said])[] = [
  ['beds', 'bed-peas', 'Pea bed', 'Needs a net to climb, by the south bed.'],
  ['beds', 'bed-slugs', 'Slugs in the salad bed', 'Put out boards and pick them in the morning.'],
  ['people', 'lars', 'Lars', 'A retired gardener who wants to help on Mondays.'],
  ['people', 'year9', 'Year 9', 'Would like to help the younger pupils.'],
  ['money', 'net-cost', 'Cost of the net', '350 at the garden centre.'],
  ['money', 'raffle', 'Money from the raffle', '3 800, kept for next year.'],
  ['events', 'autumn', 'Autumn clear-up', 'A work day on 18 October.'],
  ['events', 'bulbs', 'Bulb planting day', '4 October, with year 1.'],
];

/** The notes in no group, and the group each is about, by key. */
export const GROUPED_LOOSE = Object.fromEntries(LOOSE.map(([into, key]) => [key, into]));

const PAIRS = [
  ['soil', 'bed-south'],
  ['soil', 'bed-north'],
  ['compost', 'soil'],
  ['water', 'summer'],
  ['bed-herbs', 'kitchen'],
  ['bed-berries', 'harvest'],
  ['bed-south', 'stall'],
  ['ingrid', 'year5'],
  ['ingrid', 'sowing'],
  ['omar', 'soil'],
  ['omar', 'workday'],
  ['parents', 'workday'],
  ['parents', 'summer'],
  ['year5', 'sowing'],
  ['year7', 'timber'],
  ['year7', 'workday'],
  ['kitchen', 'harvest'],
  ['grant', 'budget'],
  ['stall', 'budget'],
  ['seeds-cost', 'budget'],
  ['timber', 'budget'],
  ['tools-cost', 'budget'],
  ['receipts', 'grant'],
  ['openday', 'stall'],
  ['talk', 'bed-berries'],
] as const;

export const grouped = stored(
  B,
  'School garden',
  [
    ...group(B, { key: 'beds', name: 'Beds', notes: BEDS, cols: 2 }, { x: 0, y: 0 }),
    ...group(B, { key: 'people', name: 'People', notes: PEOPLE, cols: 2 }, { x: 560, y: 0 }),
    ...group(B, { key: 'money', name: 'Money', notes: MONEY, cols: 2 }, { x: 1120, y: 0 }),
    ...group(B, { key: 'events', name: 'Events', notes: EVENTS, cols: 2 }, { x: 1680, y: 0 }),
    ...notes(
      B,
      LOOSE.map(([, ...said]) => said),
      { x: 0, y: 760 },
      4,
    ),
  ],
  wires(B, PAIRS),
);
