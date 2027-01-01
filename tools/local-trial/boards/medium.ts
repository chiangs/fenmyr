import { checklist, group, notes, type Said, stored } from '../lay.ts';

const B = 'medium';

const OLD: readonly Said[] = [
  ['lease', 'Lease ends', '31 August. The landlord wants it empty and swept.'],
  ['done-gas', 'Done: gas meter read', 'Sent to the supplier on 2 June.'],
  ['shelves', 'Oak shelves', 'They are ours and come with us. Unscrew from the wall.'],
  ['done-alarm', 'Done: alarm cancelled', 'Ends with the lease.'],
  ['floor', 'Scratched floor', 'By the till. Ask the landlord if it has to be sanded.'],
  ['done-skip', 'Done: skip ordered', 'Comes on 25 August.'],
  ['sign-old', 'Old sign', 'The hairdresser next door would like the frame.'],
  ['stock', 'Count the stock', 'Close at noon on the last Saturday and count everything.'],
  ['done-phone', 'Done: phone line moved', 'The number stays the same.'],
  ['cellar', 'Cellar', 'Forty boxes nobody has opened since 2019.'],
  ['fridge', 'Staff fridge', 'Too old to move. Give it away.'],
  ['done-post', 'Done: post redirected', 'From 1 September, for a year.'],
  ['window', 'Window display', 'Take it down last, so the shop looks open.'],
  ['keys-old', 'Old keys', 'Five sets. Maja has two of them.'],
];
const NEW: readonly Said[] = [
  ['keys', 'Keys to the new shop', 'Pick them up from the agent on Tuesday at 10:00. Bring ID.'],
  ['paint', 'Paint the walls', 'Warm white, two coats. Three days to dry.'],
  ['counter', 'Counter', 'The joiner is measuring on 12 July.'],
  ['lights', 'Lights', 'Twelve spots on rails. Ask about dimming.'],
  ['toilet', 'Customer toilet', 'The door is 78 cm wide. Is that enough for a wheelchair?'],
  ['ramp', 'Ramp', 'One step at the door. The council lends ramps.'],
  ['storeroom', 'Storeroom', 'Half the size of the old one, so less stock.'],
  ['delivery', 'Deliveries', 'The back gate is locked before 7:00.'],
  ['sign-new', 'New sign', 'Needs leave from the council. Takes four weeks.'],
  ['internet', 'Internet', 'Fibre is in the building. Order it now.'],
  ['till', 'Till', 'Test card payments the day before we open.'],
  ['plants', 'Plants', 'Two big ones by the window.'],
  ['noise', 'Noise', 'A music school upstairs, on weekday afternoons.'],
  ['heating', 'Heating', 'Shared with the building. Included in the rent.'],
  ['bikes', 'Bike rack', 'Room for six outside.'],
];
const PAPERS: readonly Said[] = [
  ['rent', 'New rent', '18 400 a month, the first month free.'],
  ['deposit', 'Deposit', 'Three months, due when we sign.'],
  ['budget', 'Budget', '120 000 for the whole move.'],
  ['loan', 'Loan', 'The bank answers within two weeks.'],
  ['insurance', 'Insurance', 'Both shops need cover in August.'],
  ['address', 'New address', 'Tell the tax office, the bank and our suppliers.'],
  ['permit', 'Food permit', 'For the coffee corner. Apply again at the new address.'],
  ['fire', 'Fire check', 'The inspector comes before we open.'],
  ['suppliers', 'Suppliers', 'Thirty-one of them. Eight send post by hand.'],
  ['website', 'Website', 'Change the map and the opening hours.'],
  ['cards', 'Business cards', 'Order 500 with the new address.'],
  ['receipts', 'Receipts', 'Keep every receipt from the move in the blue folder.'],
  ['grant', 'Grant', 'The town gives up to 30 000 to shops in empty premises.'],
  ['accountant', 'Accountant', 'Ask if the move can be written off this year.'],
];
// in no group: four subjects, three notes each
const LOOSE: readonly Said[] = [
  ['quote-blue', 'Quote: Big Blue Boxes', '14 900, with packing. Free on 28 August.'],
  ['quote-van', 'Quote: Van With a Bell', '8 200, and we pack it ourselves.'],
  ['quote-two', 'Quote: Two Strong People', '11 500, with insurance.'],
  ['letter', 'Letter to regulars', 'With a map, and a voucher for the first week.'],
  ['notice', 'Notice on the door', 'We are moving 400 metres, not closing.'],
  ['paper', 'Local paper', 'They write about new shops for free.'],
  ['opening', 'Opening day', 'Saturday 6 September. Coffee and cake.'],
  ['ribbon', 'Ribbon', 'Ask our oldest customer to cut it.'],
  ['band', 'School band', 'Plays outside for half an hour.'],
  ['rota', 'Rota for August', 'Everyone is needed in the last week.'],
  ['holiday', 'Holidays', 'Jonas is away until 20 August.'],
  ['training', 'Learn the new till', 'One evening, with pizza.'],
];

/** The loose notes, by key, and what each is about. */
export const MEDIUM_LOOSE = Object.fromEntries(
  LOOSE.map(([key], i) => [key, ['removal', 'telling', 'opening', 'staff'][Math.floor(i / 3)] ?? '']),
);

export const medium = stored(B, 'Moving the shop', [
  ...group(B, { key: 'old', name: 'Old shop', notes: OLD, cols: 3 }, { x: 0, y: 0 }),
  ...group(B, { key: 'new', name: 'New shop', notes: NEW, cols: 3 }, { x: 760, y: 0 }),
  ...group(B, { key: 'papers', name: 'Money and papers', notes: PAPERS, cols: 3 }, { x: 1520, y: 0 }),
  checklist(B, 'pack', 'Pack first', ['Cellar boxes', 'Winter stock', 'Spare bags', 'Books'], { x: 2280, y: 0 }),
  checklist(B, 'last-day', 'Last day', ['Sweep', 'Read the meter', 'Hand in the keys'], { x: 2280, y: 220 }),
  ...notes(B, LOOSE, { x: 0, y: 940 }, 6),
]);
