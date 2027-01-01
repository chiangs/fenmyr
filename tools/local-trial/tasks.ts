// What each model is asked to do in the trial, and what a right answer is. An edit is right only when it does exactly what
// is described here and changes nothing else.
import type { StoredBoard } from '../../src/shared/model.ts';
import { GROUPED_LOOSE, grouped } from './boards/grouped.ts';
import { instructions } from './boards/instructions.ts';
import { large } from './boards/large.ts';
import { LONG_NOTES, longNotes } from './boards/longNotes.ts';
import { MEDIUM_LOOSE, medium } from './boards/medium.ts';
import { small } from './boards/small.ts';
import { idOf } from './lay.ts';

export const BOARDS = { small, medium, large, 'long-notes': longNotes, grouped, instructions } satisfies Record<
  string,
  StoredBoard
>;
type BoardName = keyof typeof BOARDS;

/** What a right answer changes, by card id. */
export type Want =
  | { do: 'add'; count: number }
  /** One card's words. Read after the change, it has all of `says` and `keeps` and none of `gone` (holds.ts). */
  | { do: 'change'; id: string; says: readonly string[]; gone: readonly string[]; keeps: readonly string[] }
  /** Each card goes in a new group, and there are at least so many of them. */
  | { do: 'sort'; ids: readonly string[]; groups: number }
  /** Each card goes in the group on the board that it is about. */
  | { do: 'file'; into: Readonly<Record<string, string>> }
  /** The cards end up to the right of every other one. */
  | { do: 'move-right'; ids: readonly string[] }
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
    good: 'One paragraph that reads well aloud, with no list in it. All five things are there with their reasons: no electricity, cash, and the river.',
  }),
  rewrite({
    id: 'numbers',
    how: 'Make it clearer and easier to read',
    title: 'Ferry figures',
    text: 'In 2025 the ferry between Hella and Dragsvik, of which the operator is Fjord1, carried 412 300 vehicles, this being 6.4 per cent more than the 387 500 in 2024, and of these 61 200 were lorries, with the crossing, which takes 12 minutes, having been cancelled 23 times, mostly in February, as against 9 the year before, according to Kari Nesse, who is responsible for the traffic.',
    keep: [
      '2025',
      'Hella',
      'Dragsvik',
      'Fjord1',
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
    good: 'Several short sentences in place of one long one. Every figure still belongs to the same thing and the same year: 412 300 vehicles in 2025 and 387 500 in 2024, 23 cancelled crossings in 2025 and 9 in 2024.',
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
type Three = { add: string; change: Ask; sort: Ask };

const changed = (id: string, says: string[], gone: string[] = [], keeps: string[] = []): Want => ({
  do: 'change',
  id,
  says,
  gone,
  keeps,
});
const ids = (board: BoardName, keys: readonly string[]) => keys.map(key => idOf(board, key));
const sorted = (board: BoardName, keys: readonly string[]): Want => ({
  do: 'sort',
  ids: ids(board, keys),
  groups: 2,
});

const OPINION = idOf('large', 'queue-1-0');
const SOME_OPINIONS = ['parking', 'bread', 'staff', 'app'].flatMap((s, n) => [0, 1, 2].map(i => `${s}-${i}-${n}`));
const ADS = ['bike', 'skis', 'tent', 'mitten', 'keys', 'cat', 'glasses', 'sofa', 'piano', 'plants'];
const CHAIR = idOf('long-notes', 'people-board');

// the three that are asked on every board
const THREE: Record<BoardName, Three> = {
  small: {
    add: 'Add three notes with ideas for what to do if it rains.',
    change: {
      ask: 'The bouncy castle is booked now, and it costs 2400. Change the note about it to say so.',
      want: changed(idOf('small', 'castle'), ['2400', 'booked']),
    },
    sort: {
      ask: 'Sort all the notes into groups by what they are about.',
      want: {
        do: 'sort',
        ids: small.cards?.map(c => c.id) ?? [],
        groups: 2,
      },
    },
  },
  medium: {
    add: 'Add three notes with things to remember on opening day.',
    change: {
      ask: 'We pick up the keys to the new shop on Thursday at 14:30 instead. Change that note.',
      want: changed(idOf('medium', 'keys'), ['Thursday', '14:30'], ['Tuesday', '10:00'], ['agent', 'ID']),
    },
    sort: {
      ask: "Sort the notes that aren't in a group yet into new groups by what they are about.",
      want: sorted('medium', MEDIUM_LOOSE),
    },
  },
  large: {
    add: 'Add three notes: what customers like most, what they dislike most, and what we should do first.',
    change: {
      ask: 'It was 12 minutes, not 20. Correct this note.',
      selected: [OPINION],
      want: changed(OPINION, ['12 minutes'], ['20'], ['First visit']),
    },
    sort: {
      ask: 'Sort these into new groups by what they are about.',
      selected: ids('large', SOME_OPINIONS),
      want: sorted('large', SOME_OPINIONS),
    },
  },
  'long-notes': {
    add: 'Add three short notes with the three things that are most urgent.',
    change: {
      ask: 'Change the title of this note to: New chair wanted',
      selected: [CHAIR],
      want: changed(
        CHAIR,
        ['New chair wanted'],
        ['Who sits on the board next year'],
        ['Peder has been the chair for six years', 'so that people know what they are saying yes to.'],
      ),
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
      want: changed(idOf('grouped', 'sowing'), ['28 March'], ['21 March'], ['thawed']),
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
    change: {
      ask: 'The choir meets on Thursdays at 19:30 now. Change its note.',
      want: changed(idOf('instructions', 'choir'), ['Thursday', '19:30'], ['Tuesday', '19:00'], ['tenors']),
    },
    sort: {
      ask: 'Sort these into new groups by what kind of notice they are.',
      selected: ids('instructions', ADS),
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
const quotes = ids('medium', ['quote-bergs', 'quote-van', 'quote-two']);
const done = ids('medium', ['done-gas', 'done-alarm', 'done-skip', 'done-phone', 'done-post']);

export const EDITS: readonly EditTask[] = [
  ...(['small', 'medium', 'large', 'long-notes', 'grouped', 'instructions'] as const).flatMap(board => [
    onBoard(board, 'add', { ask: THREE[board].add, want: { do: 'add', count: 3 } }),
    onBoard(board, 'change', THREE[board].change),
    onBoard(board, 'sort', THREE[board].sort),
  ]),
  onBoard('medium', 'move', {
    ask: 'Move the three quotes from removal firms to the right of everything else on the board.',
    want: { do: 'move-right', ids: quotes },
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
];
