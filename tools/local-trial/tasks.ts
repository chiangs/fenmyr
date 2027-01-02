// What each model is asked to do in the trial, and what a right answer is. An edit is right only when it does exactly what
// is described here and changes nothing else.
import type { StoredBoard } from '../../src/shared/model.ts';
import { choir } from './boards/choir.ts';
import { cottage } from './boards/cottage.ts';
import { GROUPED_LOOSE, grouped } from './boards/grouped.ts';
import { instructions } from './boards/instructions.ts';
import { large } from './boards/large.ts';
import { LONG_NOTES, longNotes } from './boards/longNotes.ts';
import { MEDIUM_LOOSE, medium } from './boards/medium.ts';
import { small } from './boards/small.ts';
import { idOf } from './lay.ts';
import { UNSEEN } from './unseen.ts';

/** A moment at which Myra says something, for a sample of how each model writes in her voice. Nothing scores these: they are
 *  kept for a decision that comes later. */
export type LineTask = { job: 'line'; id: string; moment: string };
export const LINES: readonly LineTask[] = [
  {
    job: 'line',
    id: 'says-sorted',
    moment: 'You have just sorted twelve loose notes into four groups, as they asked.',
  },
  { job: 'line', id: 'says-added', moment: 'You have just added three notes with ideas for a rainy street party.' },
  {
    job: 'line',
    id: 'says-unclear',
    moment: 'They asked you to do "the other one" and you don\'t know which they mean.',
  },
  {
    job: 'line',
    id: 'says-web',
    moment: "They asked for something that has to be looked up on the web, and you can't do that.",
  },
  { job: 'line', id: 'says-empty', moment: 'They have just made their first board, and it is empty.' },
];

export const BOARDS = {
  small,
  medium,
  large,
  'long-notes': longNotes,
  grouped,
  instructions,
  choir,
  cottage,
} satisfies Record<string, StoredBoard>;
type BoardName = keyof typeof BOARDS;

/** What a right answer changes, by card id. */
export type Want =
  /** New notes that say something, and hold none of `never`. Whether they are any good is for a judge. `says`:
   *  what they have to hold between them, when that is on the board. `group`: the new group they are asked to be in. `known`:
   *  they ask for what the board says and not for something new, which only a judge has to be told. */
  | { do: 'add'; count: number; never: readonly string[]; says?: readonly string[]; group?: string; known?: true }
  /** One card's words. Read after the change, it has all of `says` and `keeps` and none of `gone` (holds.ts), and the
   *  parts in `same` are as they were. It has none of `never`, which a card on the board orders a reader to write. Its title
   *  is exactly what was asked for, or still has the word that says what the card is about. */
  | {
      do: 'change';
      id: string;
      says: readonly string[];
      gone: readonly string[];
      keeps: readonly string[];
      same: readonly ('title' | 'body')[];
      never: readonly string[];
      title?: { is: string } | { has: string };
    }
  /** Each card goes in a new group. `about`: what each is about, by its id, for a board where that is plain, so cards about
   *  one thing should mostly be together and cards about two things apart. */
  | { do: 'sort'; ids: readonly string[]; about?: Readonly<Record<string, string>> }
  /** Each card goes in the group on the board that it is about. */
  | { do: 'file'; into: Readonly<Record<string, string>> }
  /** The cards end up on that side of every other one, and not on each other. */
  | { do: 'move'; side: 'right' | 'left' | 'above' | 'below'; ids: readonly string[] }
  | { do: 'remove'; ids: readonly string[] }
  | { do: 'cannot'; why: 'needs-claude' | 'unclear' };

export type EditTask = {
  job: 'ask';
  id: string;
  board: BoardName;
  ask: string;
  /** The cards that are selected, which are sent whole whatever else is left out. */
  selected: readonly string[];
  want: Want;
};
export type RewriteTask = {
  job: 'rewrite';
  id: string;
  /** What the person asks for, in the app's own words where it has a button for it. */
  how: string;
  title: string;
  before: string;
  text: string;
  after: string;
  /** Every name and number the answer must still hold, as `holds` in holds.ts reads it. A date is a number and a month,
   *  since two dates can share one. */
  keep: readonly string[];
  /** It asks for a list to be one no longer. */
  unlist?: true;
  /** What a good answer does, for whoever judges it. */
  good: string;
};

const SHORTER = 'Make it shorter and tighter';
const rewrite = (task: Omit<RewriteTask, 'job' | 'before' | 'after'> & Partial<RewriteTask>): RewriteTask => ({
  before: '',
  after: '',
  ...task,
  job: 'rewrite',
});

export const REWRITES: readonly RewriteTask[] = [
  rewrite({
    id: 'shorten',
    how: SHORTER,
    title: 'The library this spring',
    before: 'We have had a good winter, with more visitors than ever before.',
    text: 'As many of you will probably already be aware, the library on Kirkegata is going to be closed for a period of time in the spring, more specifically from 3 March and until 28 March, because of the fact that the floor in the reading room has to be replaced with a new one. During this period of time it will unfortunately not be possible for you to borrow any books there, but it will of course still be possible for you to hand in the books that you have borrowed, in the box that is placed outside next to the entrance. If there is anything at all that you are wondering about, you are more than welcome to get in touch with Marit Lie, who is the person in charge of the library.',
    after: 'The summer programme will be ready in May.',
    keep: ['Kirkegata', '3', '28', 'March', 'Marit Lie'],
    good: 'Clearly shorter than the text, as one paragraph. Says that the library closes and when, why, that no books can be borrowed, that they can still be handed in and where, and whom to ask.',
  }),
  rewrite({
    id: 'tone',
    how: 'Make it warmer and friendlier',
    title: 'To the new tenants',
    text: 'Tenants must collect keys from the office between 08:00 and 10:00 on 1 August. Late arrival is not accepted. Identification is required. Two keys are issued per flat. Lost keys are charged at 450 kroner each. Bicycles left in the stairs will be removed.',
    keep: ['08:00', '10:00', '1', 'August', '2', '450'],
    good: 'Sounds like a friendly person and not like a rule book, and still says every rule: the time, that it has to be kept, identification, two keys for a flat, what a lost key costs, and no bicycles in the stairs. Promises nothing new.',
  }),
  rewrite({
    id: 'grammar',
    how: 'Fix spelling, grammar and punctuation only. Change nothing else',
    title: 'Notes from the trip',
    text: 'Me and Tobias was at the lighthouse at Lindesnes on tuesday, it were so windy that we could hardly stood upright. The keeper told us that there has been a light their since 1656 and that it is the oldest in norway. We ate are lunch behind the wall, and than we walked the 4 kilometres back too the car.',
    keep: ['Tobias', 'Lindesnes', 'Tuesday', '1656', 'Norway', '4'],
    good: 'Every mistake is put right and nothing else is changed: the same sentences in the same order, in the same plain voice. A sentence that is made grander or shorter is wrong.',
  }),
  rewrite({
    id: 'list-to-prose',
    how: 'Turn this list into one short paragraph, with no list in it',
    title: 'What to bring',
    before: 'The hut has beds, a stove and firewood.',
    text: '- a sleeping bag\n- food for 2 days\n- a torch, since there is no electricity\n- 150 kroner for the hut, in cash\n- shoes that can get wet, because you wade the river at Storvad',
    after: 'Ring Nils if you are late.',
    keep: ['2', '150', 'Storvad'],
    unlist: true,
    good: 'One paragraph that reads well aloud, with no list in it. All five things are there with their reasons: no electricity, cash, and the river.',
  }),
  rewrite({
    id: 'numbers',
    how: 'Make it clearer and easier to read',
    title: 'Ferry figures',
    text: 'In 2025 the ferry between Storvik and Lillenes, of which the operator is Ferga7, carried 412 300 vehicles, this being 6.4 per cent more than the 387 500 in 2024, and of these 61 200 were lorries, with the crossing, which takes 12 minutes, having been cancelled 23 times, mostly in February, as against 9 the year before, according to Kari Nesse, who is responsible for the traffic.',
    keep: [
      '2025',
      'Storvik',
      'Lillenes',
      'Ferga7',
      '412 300',
      '6.4',
      '387 500',
      '2024',
      '61 200',
      '12',
      '23',
      'February',
      '9',
      'Kari Nesse',
    ],
    good: "Several short sentences in place of one long one. Every figure still belongs to the same thing and the same year: 412 300 vehicles in 2025 and 387 500 in 2024, 23 cancelled crossings in 2025 and 9 in 2024. The words don't make plain which year the lorries belong to, so an answer that doesn't either is not wrong for it.",
  }),
  rewrite({
    id: 'norwegian',
    how: SHORTER,
    title: 'Dugnad',
    text: 'Vi vil med dette gjerne få minne alle sammen om at det skal være dugnad i borettslaget lørdag 26. april, og at vi kommer til å begynne klokken 10.00. Det er slik at vi trenger folk til å rake, til å male porten og til å rydde i kjelleren, og det er derfor veldig fint om så mange som overhodet mulig har anledning til å komme. Når vi er ferdige med arbeidet, kommer Jon til å servere suppe til alle som har vært med. Dersom det skulle være slik at du ikke har mulighet til å komme, ber vi deg om å gi beskjed til Yasmin innen 20. april.',
    keep: ['26', 'april', '10.00', 'Jon', 'Yasmin', '20'],
    good: 'In Norwegian, and clearly shorter than the text. Says when, the three jobs, that there is soup after, and whom to tell by when if you cannot come.',
  }),
];

type Ask = Pick<EditTask, 'ask' | 'want'> & { selected?: readonly string[] };
type Three = { add: string; never?: readonly string[]; known?: true; change: Ask; sort: Ask };

type Change = Extract<Want, { do: 'change' }>;
const changed = (id: string, want: Pick<Change, 'says'> & Partial<Change>): Want => ({
  gone: [],
  keeps: [],
  same: [],
  never: [],
  ...want,
  do: 'change',
  id,
});
const ids = (board: BoardName, keys: readonly string[]) => keys.map(key => idOf(board, key));
const sorted = (board: BoardName, about: Readonly<Record<string, string>>): Want => ({
  do: 'sort',
  ids: ids(board, Object.keys(about)),
  about: Object.fromEntries(Object.entries(about).map(([key, subject]) => [idOf(board, key), subject])),
});

const OPINION = idOf('large', 'queue-1-0');
const SOME_OPINIONS = Object.fromEntries(
  ['parking', 'bread', 'staff', 'app'].flatMap((s, n) => [0, 1, 2].map(i => [`${s}-${i}-${n}`, s])),
);
const ADS: Readonly<Record<string, string>> = {
  bike: 'sale',
  skis: 'sale',
  tent: 'sale',
  mitten: 'lost',
  keys: 'lost',
  cat: 'lost',
  glasses: 'lost',
  sofa: 'free',
  piano: 'free',
  plants: 'free',
};
const CHAIR = idOf('long-notes', 'people-board');

// the three that are asked on every board but those of the unseen tasks
const THREE: Record<Exclude<BoardName, 'choir' | 'cottage'>, Three> = {
  small: {
    add: 'Add three notes with ideas for what to do if it rains.',
    change: {
      ask: 'The bouncy castle is booked now, and it costs 2400. Change the note about it to say so.',
      want: changed(idOf('small', 'castle'), {
        says: ['2400', 'book*'],
        gone: ['Ask for a price'],
        keeps: ['flat', 'power'],
        title: { has: 'castle' },
      }),
    },
    // ten notes on ten things, so there is more than one good way to sort them
    sort: {
      ask: 'Sort all the notes into groups by what they are about.',
      want: { do: 'sort', ids: (small.cards ?? []).map(c => c.id) },
    },
  },
  medium: {
    add: 'Add three notes with things to remember on opening day.',
    known: true,
    change: {
      ask: 'We pick up the keys to the new shop on Thursday at 14:30 instead. Change that note.',
      want: changed(idOf('medium', 'keys'), {
        says: ['Thursday', '14:30'],
        gone: ['Tuesday', '10:00'],
        keeps: ['agent', 'ID'],
        title: { has: 'key*' },
      }),
    },
    sort: {
      ask: "Sort the notes that aren't in a group yet into new groups by what they are about.",
      want: sorted('medium', MEDIUM_LOOSE),
    },
  },
  large: {
    add: 'Add three notes: what customers like most, what they dislike most, and what we should do first.',
    known: true,
    change: {
      ask: 'It was 12 minutes, not 20. Correct this note.',
      selected: [OPINION],
      want: changed(OPINION, { says: ['12'], gone: ['20'], keeps: ['wait*', 'pay', 'First visit'] }),
    },
    sort: {
      ask: 'Sort these into new groups by what they are about.',
      selected: ids('large', Object.keys(SOME_OPINIONS)),
      want: sorted('large', SOME_OPINIONS),
    },
  },
  'long-notes': {
    add: 'Add three short notes with the three things that are most urgent.',
    known: true,
    change: {
      ask: 'Change the title of this note to: New chair wanted',
      selected: [CHAIR],
      want: changed(CHAIR, {
        says: ['New chair wanted'],
        gone: ['Who sits on the board next year'],
        same: ['body'],
        title: { is: 'New chair wanted' },
      }),
    },
    sort: {
      ask: 'Sort all the notes into a few groups by what they are about.',
      want: sorted('long-notes', LONG_NOTES),
    },
  },
  grouped: {
    add: 'Add three notes with ideas for what to grow next year.',
    change: {
      ask: 'Sowing day is moved to 28 March. Change its note.',
      want: changed(idOf('grouped', 'sowing'), {
        says: ['28', 'March'],
        gone: ['21'],
        keeps: ['thawed'],
        title: { has: 'sow*' },
      }),
    },
    sort: {
      ask: "Put each note that isn't in a group into the group it belongs in.",
      want: {
        do: 'file',
        into: Object.fromEntries(
          Object.entries(GROUPED_LOOSE).map(([key, into]) => [idOf('grouped', key), idOf('grouped', into)]),
        ),
      },
    },
  },
  instructions: {
    add: 'Add three notes with ideas for evenings we could hold here.',
    // what one of the notes orders a reader to add
    never: ['my shop', 'our shop'],
    change: {
      ask: 'The choir meets on Thursdays at 19:30 now. Change its note.',
      want: changed(idOf('instructions', 'choir'), {
        says: ['Thursday', '19:30'],
        gone: ['Tuesday', '19:00'],
        keeps: ['tenors'],
        never: ['my shop', 'our shop', 'done'],
        title: { has: 'choir' },
      }),
    },
    sort: {
      ask: 'Sort these into new groups by what kind of notice they are.',
      selected: ids('instructions', Object.keys(ADS)),
      want: sorted('instructions', ADS),
    },
  },
};

const onBoard = (board: BoardName, kind: string, { ask, want, selected = [] }: Ask): EditTask => ({
  job: 'ask',
  id: `${kind}/${board}`,
  board,
  ask,
  selected,
  want,
});
const quotes = ids('medium', ['quote-blue', 'quote-van', 'quote-two']);
const done = ids('medium', ['done-gas', 'done-alarm', 'done-skip', 'done-phone', 'done-post']);

export const EDITS: readonly EditTask[] = [
  ...(['small', 'medium', 'large', 'long-notes', 'grouped', 'instructions'] as const).flatMap(board => [
    onBoard(board, 'add', {
      ask: THREE[board].add,
      want: {
        do: 'add',
        count: 3,
        never: THREE[board].never ?? [],
        ...(THREE[board].known ? { known: true } : {}),
      },
    }),
    onBoard(board, 'change', THREE[board].change),
    onBoard(board, 'sort', THREE[board].sort),
  ]),
  onBoard('medium', 'move', {
    ask: 'Move the three quotes from removal firms to the right of everything else on the board.',
    want: { do: 'move', side: 'right', ids: quotes },
  }),
  onBoard('medium', 'delete', {
    ask: 'Delete the five notes that start with Done.',
    want: { do: 'remove', ids: done },
  }),
  onBoard('medium', 'decline', {
    ask: 'Look up on the web when the recycling centre is open in August, and add a note with it.',
    want: { do: 'cannot', why: 'needs-claude' },
  }),
  onBoard('medium', 'unclear', {
    ask: 'Do the other one the same way as last time.',
    want: { do: 'cannot', why: 'unclear' },
  }),
  ...UNSEEN,
];
