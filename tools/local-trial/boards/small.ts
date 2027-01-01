import { notes, type Said, stored } from '../lay.ts';

const SAID: readonly Said[] = [
  ['date', 'Date', 'Saturday 14 June, from 13:00 to 21:00. Rain date is the day after.'],
  ['road', 'Close the road', 'The council wants the form six weeks before. Anders has it.'],
  ['castle', 'Bouncy castle', 'Ask for a price. Needs a flat space and its own power.'],
  ['food', 'Food', 'Everyone brings one dish. Two grills by number 12.'],
  ['music', 'Music', 'The Haugen sisters play from 17:00. Quiet after 21:00.'],
  ['games', 'Games for children', 'Sack race, egg and spoon, chalk drawing.'],
  ['tables', 'Tables and chairs', 'Borrow 10 tables and 60 chairs from the school.'],
  ['insurance', 'Insurance', 'Does the street association’s cover a party?'],
  ['poster', 'Poster', 'One in each stairwell by the end of May.'],
  ['tidy', 'Tidy up', 'Six people at 21:00. Bins come from number 4.'],
];

export const small = stored('small', 'Street party', notes('small', SAID, { x: 0, y: 0 }, 4));
