// The colours of the demo's bog, as Pull colours takes them from its pictures, and the one card colour that stands for each
// person of the booking flow. Colours, Booking flow, Booking screen and The feeling of the ripe week read them from here, so
// the key on Colours and the lanes of Booking flow can't part.

/** The colours pulled from the bog at dusk, by the names their Colour cards carry. */
export const BOG = [
  { hex: '#f2a541', name: 'Ripe berry' },
  { hex: '#7d9b4f', name: 'Bog moss' },
  { hex: '#5a4632', name: 'Peat' },
  { hex: '#3f5e7a', name: 'Bog pool' },
  { hex: '#f6d9b8', name: 'Dusk' },
  { hex: '#b689a8', name: 'Bell heather' },
  { hex: '#b8323a', name: 'Lingon red' },
] as const;

export type BogName = (typeof BOG)[number]['name'];
export const hexOf = (name: BogName) => BOG.find(c => c.name === name)?.hex ?? '#ffffff';

/** Each person of the booking flow, in the order of its lanes, and the card colour of their lane (tools/demo/lay.ts gives
 *  lanes these, top to bottom), with the name the app shows for it. */
export const PEOPLE = [
  { name: 'Walker', color: 'sky', called: 'Fjord' },
  { name: 'Booking site', color: 'butter', called: 'Cloudberry' },
  { name: 'Guide', color: 'mint', called: 'Moss' },
  { name: 'Office', color: 'lilac', called: 'Heather' },
  { name: 'Cabin cook', color: 'peach', called: 'Birch' },
] as const;

export type Person = (typeof PEOPLE)[number]['name'];
export const colourOf = (who: Person) => PEOPLE.find(p => p.name === who)?.color ?? 'white';
