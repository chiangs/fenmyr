import { type CardType, sizeOf } from '../../shared/cardTypes.ts';
import { type Board, type Card, type CardOf, isCardOf, type Wire } from '../../shared/model.ts';
import { VIBE_NUDGE } from '../../shared/vibe.ts';
import { betaBoard } from '../content/betaBoard.ts';
import { workshopPlanning } from '../content/workshop.ts';
import { COLOR_NAMES, tilt, uid } from '../core/base.ts';
import { keysSpelt, OS } from '../platform/osWords.ts';
import { currentBuild, currentChannel } from '../settings/about.ts';
import { swimLanes } from './laneStarter.ts';
import { flowChart, orgChart } from './wireStarters.ts';

// the find bar next to Myra

// ---------- boards ----------
type Starter = { cards: Card[]; wires?: Wire[]; tray: Card[] };
export const TEMPLATES: Record<string, () => Starter> = {
  'Workshop planning': () => workshopPlanning(card),
  'Beta testing': () => keysSpelt(betaBoard(currentBuild(), currentChannel(), uid)),
  'Org chart': () => orgChart(card, uid),
  'Flow chart': () => flowChart(card, uid),
  'Swim lanes': () => swimLanes(card, uid),
  Moodboard: () => ({
    cards: [
      card('bigTitle', { x: 0, y: -40, text: 'Moodboard' }),
      card('note', {
        x: 0,
        y: 60,
        title: 'The feeling',
        body: 'Three words for how this should feel',
        color: 'butter',
      }),
      card('note', {
        x: 250,
        y: 60,
        title: 'Things I love',
        body: 'Drop images here, or paste them in ✦',
        color: 'pink',
      }),
      card('note', { x: 500, y: 60, title: 'Colours', body: 'Pull them straight from an image ✦', color: 'mint' }),
      card('colour', { x: 0, y: 260, hex: '#f0b04a', name: 'cloudberry' }),
      card('colour', { x: 130, y: 260, hex: '#7fb86a', name: 'moss' }),
      card('colour', { x: 260, y: 260, hex: '#6fa3d6', name: 'fjord' }),
      card('checklist', {
        x: 500,
        y: 240,
        title: 'Next',
        items: [
          { t: 'Find ten references', done: false },
          { t: 'Pick a pair of fonts', done: false },
          { t: 'Show someone', done: false },
          { t: VIBE_NUDGE, done: false },
        ],
      }),
      card('note', {
        x: 780,
        y: 60,
        w: 280,
        h: 230,
        r: 1.5,
        title: 'Myra’s how-to',
        body: 'Gather what feels right before you decide anything.\n\nDrop images in, pull colours from them, and write the feeling in three words. Then ask me to find what the images have in common.',
        color: 'white',
        myra: true,
      }),
    ],
    tray: [],
  }),
  'App plan': () => ({
    cards: [
      card('bigTitle', { x: 0, y: -40, text: 'App plan' }),
      card('note', {
        x: 0,
        y: 60,
        title: 'Who it’s for',
        body: 'The one kind of person you picture using it',
        color: 'sky',
      }),
      card('note', {
        x: 250,
        y: 60,
        title: 'The problem',
        body: 'What is hard for them right now, in their words?',
        color: 'pink',
      }),
      card('note', {
        x: 500,
        y: 60,
        title: 'The one thing',
        body: 'What it does better than anything else',
        color: 'butter',
      }),
      card('checklist', {
        x: 0,
        y: 260,
        title: 'Screens',
        items: [
          { t: 'First open', done: false },
          { t: 'Home', done: false },
          { t: 'Settings', done: false },
        ],
      }),
      card('note', {
        x: 280,
        y: 260,
        title: 'Others like it',
        body: 'What they do well, and what they miss',
        color: 'lilac',
      }),
      card('note', {
        x: 780,
        y: 60,
        w: 280,
        h: 230,
        r: 1.5,
        title: 'Myra’s how-to',
        body: 'Start with the person, then the problem, then the one thing. Keep the screens list short: just the ones someone sees in their first minute.\n\nWhen it feels right, turn each screen into a wireframe.',
        color: 'white',
        myra: true,
      }),
    ],
    tray: [],
  }),
  'OKRs and opportunities': () => {
    // a vision, the objective under it, key results, then one result opened up into an opportunity solution tree
    const how =
      'Start at the top: one sentence for where this is all going.\n\nUnder it, this quarter’s objective and three key results you can measure. Then pick ONE key result and grow its tree: the opportunities you heard from people, a few solutions for each, and a small test to run first.\n\nDrag from a card’s edge to draw more wires. Ask me to fill it in for your product and I’ll swap my examples for yours.';
    const C: Record<string, Card> = {},
      n = (key: string, o: Partial<CardOf<'note'>>) => (C[key] = card('note', { w: 220, ...o })),
      idOf = (key: string) => C[key]?.id ?? '';
    const cards = [
      card('bigTitle', { x: 120, y: -40, text: 'Vision to opportunities' }),
      n('v', {
        x: 450,
        y: 60,
        w: 300,
        h: 150,
        title: 'Vision',
        body: 'Anyone who loves picking berries can find their way back to the good spots, every season.',
        color: 'sky',
      }),
      n('o', {
        x: 450,
        y: 260,
        w: 300,
        h: 130,
        title: 'Objective · this quarter',
        body: 'Make the first trip with Bog Notes feel effortless',
        color: 'butter',
      }),
      n('k1', {
        x: 240,
        y: 450,
        title: 'Key result 1',
        body: '70% of new people save a spot on their first trip',
        color: 'mint',
      }),
      n('k2', { x: 480, y: 450, title: 'Key result 2', body: '8 in 10 say the first trip was easy', color: 'mint' }),
      n('k3', {
        x: 720,
        y: 450,
        title: 'Key result 3',
        body: 'Fewer than 5% give up when the signal drops',
        color: 'mint',
      }),
      n('p1', {
        x: 110,
        y: 690,
        title: 'Opportunity',
        body: '“My hands are full, I forget to save the spot”',
        color: 'lilac',
      }),
      n('p2', {
        x: 350,
        y: 690,
        title: 'Opportunity',
        body: '“I can’t tell if a spot is worth saving”',
        color: 'lilac',
      }),
      n('s1', { x: 0, y: 900, title: 'Solution', body: 'Save with one tap, or a shake', color: 'peach' }),
      n('s2', {
        x: 240,
        y: 900,
        title: 'Solution',
        body: 'Save automatically where you stop for a while',
        color: 'peach',
      }),
      n('s3', { x: 480, y: 900, title: 'Solution', body: 'Rate the spot after you pick', color: 'peach' }),
      n('e1', { x: 0, y: 1110, title: 'Test first', body: 'Try auto-save with 5 pickers this weekend', color: 'pink' }),
      card('note', {
        x: 900,
        y: 60,
        w: 280,
        h: 390,
        r: 1.5,
        title: 'Myra’s how-to',
        body: how,
        color: 'white',
        myra: true,
      }),
    ];
    const wires = [
      ['v', 'o'],
      ['o', 'k1'],
      ['o', 'k2'],
      ['o', 'k3'],
      ['k1', 'p1'],
      ['k1', 'p2'],
      ['p1', 's1'],
      ['p1', 's2'],
      ['p2', 's3'],
      ['s1', 'e1'],
    ].map(([x = '', y = '']) => ({ id: uid(), a: idOf(x), b: idOf(y), arrow: true }));
    return { cards, wires, tray: [] };
  },
  'Product kickoff': () => {
    // the questions a team answers together before building anything; the starter prompts are meant to be written over
    const how =
      'Fill the boxes together, one note per thought. Write over my prompts with your own words.\n\nThe top two rows say why this exists and who it’s for. The middle row sets the edges: what’s in, what’s out, and what could go wrong. The bottom row is how you’ll start.\n\nWhen something is unclear, put it in Decisions needed and give it an owner. Ask me to tidy it up or draft a first version from a few sentences.';
    const note = (x: number, y: number, title: string, body: string, color: string, o: Partial<CardOf<'note'>> = {}) =>
      card('note', { x, y, w: 230, title, body, color, ...o });
    const collection = (x: number, y: number, name: string, color: string, bodies: string[]) => {
      const kids = bodies.map(t => card('note', { body: t, color, r: 0 }));
      return [card('collection', { x, y, name, color, kids: kids.map(k => k.id), cols: 1, r: 0 }), ...kids];
    };
    const checklist = (x: number, y: number, title: string, items: string[]) =>
      card('checklist', { x, y, title, items: items.map(t => ({ t, done: false })) });
    const cards = [
      card('bigTitle', { x: 0, y: -40, text: 'Product kickoff' }),
      note(0, 60, 'Why now', 'What changed that makes this worth doing this quarter?', 'butter'),
      note(260, 60, 'The one-line pitch', 'For [who], who [need], [product] is a [what] that [benefit].', 'sky'),
      note(520, 60, 'What success looks like', 'In six months, what will be true that isn’t today?', 'mint'),
      note(0, 270, 'Who it’s for', 'The one kind of person this is really for.', 'lilac'),
      note(260, 270, 'The problem', 'In their words: what is hard or annoying right now?', 'pink'),
      note(520, 270, 'Goals', 'Three things we want, in order of importance.', 'mint'),
      note(780, 270, 'Not doing', 'What we are deliberately leaving out, and why.', 'peach'),
      ...collection(0, 500, 'In scope', 'mint', ['The smallest version that solves the problem']),
      ...collection(330, 500, 'Out of scope', 'pink', ['Everything we can add later']),
      ...collection(660, 500, 'Risks and open questions', 'butter', [
        'What could make this fail?',
        'What do we still not know?',
      ]),
      checklist(0, 800, 'Decisions needed', [
        'Name the owner for each open question',
        'Pick the date for the first review',
      ]),
      note(270, 800, 'Team and roles', 'Who does what, and who decides when we disagree?', 'white'),
      checklist(540, 800, 'Milestones', ['First clickable version', 'First test with real people', 'Launch']),
      checklist(810, 800, 'First tasks', ['Book the next meeting', 'Share this board with the team']),
      card('note', {
        x: 1090,
        y: 60,
        w: 280,
        h: 390,
        r: 1.5,
        title: 'Myra’s how-to',
        body: how,
        color: 'white',
        myra: true,
      }),
    ];
    return { cards, tray: [] };
  },
  // the first board: ideas ripening into a plan, with a few things to try. Short enough that nobody feels they must tidy it up.
  'My first board': () => {
    const n = (body: string, color: string, o: Partial<CardOf<'note'>> = {}) => card('note', { body, color, ...o }),
      raw = [
        n('A map of my favourite bogs', 'butter', { r: 0 }),
        n('Which boots stay dry?', 'butter', { r: 0 }),
        n('Photos of the first ripe berries', 'butter', { r: 0 }),
      ],
      ripe = [n('Plan the first trip with Bog Notes', 'mint', { r: 0 })];
    const todo = n('Scout the east bog', 'butter', { r: 0 }),
      doing = n('Mark last year’s good spots', 'sky', { r: 0 }),
      done = n('Pack boots and a mosquito net', 'mint', { r: 0 });
    const collection = (x: number, y: number, name: string, color: string, kids: Card[]) =>
      card('collection', { x, y, name, color, kids: kids.map(k => k.id), cols: 1, r: 0 });
    const kb = card('collection', {
      x: 300,
      y: 470,
      name: 'This week',
      color: 'white',
      kanban: true,
      kids: [todo.id, doing.id, done.id],
      colOf: { [todo.id]: 0, [doing.id]: 1, [done.id]: 2 },
      cols: 3,
      colNames: ['To do', 'Doing', 'Done'],
      colLimit: [0, 3, 0],
      r: 0,
    });
    return {
      cards: [
        card('bigTitle', { x: 0, y: -40, text: 'My first board' }),
        n(
          'Hi, I’m Myra! This is a board: a place for ideas to grow. When an idea in Unsorted is ready for your attention, drag it onto the board, then group the rest into a plan. Or ask me to do it with you.',
          'butter',
          { x: 0, y: 60, w: 260, h: 230, r: -1.5, title: 'Myra’s how-to', myra: true },
        ),
        collection(300, 60, 'Raw ideas', 'butter', raw),
        ...raw,
        collection(630, 60, 'Ripe', 'mint', ripe),
        ...ripe,
        card('stamp', { x: 905, y: 70, src: 'stamps/myra-love.png', mv: 'pulse', r: 6 }),
        n('Try me: open my chat and ask “Sort my unsorted ideas”.', 'sky', { x: 990, y: 60, title: 'Next', r: 1 }),
        n(
          `Try a template: Templates (${OS === 'mac' ? '⌥' : 'Alt+'}T) in the tools has thinking tools, a Kanban and starter boards. Right-click anything to save your own.`,
          'lilac',
          { x: 990, y: 240, title: 'Next', r: -1, h: 200 },
        ),
        kb,
        todo,
        doing,
        done,
      ],
      tray: [
        'call Sam about the east bog',
        'idea: berries by the season',
        'a name for the app?',
        'buy a bigger bucket',
        'plan the spring trip',
      ].map(t => card('note', { body: t })),
    };
  },
  'Brain dump': () => ({
    cards: [
      card('bigTitle', { x: 0, y: -40, text: 'Brain dump' }),
      card('note', {
        x: 0,
        y: 60,
        title: 'Myra’s how-to',
        body: `Empty your head into Unsorted with ${OS === 'mac' ? '⌘' : 'Ctrl+'}K: one thought each, no tidying.\n\nWhen you’re done, ask me to sort them into groups ✦`,
        color: 'butter',
        myra: true,
        w: 260,
        h: 210,
      }),
    ],
    tray: [
      'call the printer',
      'idea: a map of my favourite bogs',
      'that font from the cafe menu',
      'reply to Sam',
      'plan the spring trip',
    ].map(t => card('note', { body: t })),
  }),
};

// The fields a type can't do without get a default here, so a card made with only a type is still a whole card.
export function card<T extends CardType>(type: T, o: Partial<CardOf<T>> = {}): CardOf<T> {
  const [w, h] = sizeOf(type),
    made = {
      id: uid(),
      type,
      x: 0,
      y: 0,
      w,
      h,
      r: type === 'bigTitle' ? 0 : tilt(),
      color: 'white',
      ...(type === 'collection' ? { kids: [] } : {}),
      ...(type === 'colour' ? { hex: '#ffffff' } : {}),
      // a card made with corners remembers them, so Reset can give them back; a copy passes its own
      ...(typeof o.radius === 'number' ? { startRadius: o.radius } : {}),
      // a field passed as undefined leaves the default alone, as it would when not passed at all
      ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)),
    };
  if (!isCardOf(made, type)) throw new Error(`a ${type} card is missing a field it needs`);
  return made;
}

export function newBoard(name = 'Untitled board', tpl?: string): Board {
  const b: Board = {
    id: uid(),
    name,
    color: COLOR_NAMES[1 + Math.floor(Math.random() * 6)],
    cards: [],
    wires: [],
    tray: [],
    view: { x: 160, y: 140, z: 1 },
  };
  const make = tpl ? TEMPLATES[tpl] : undefined;
  if (tpl && make) {
    const t = make();
    b.cards = t.cards;
    b.wires = t.wires || [];
    b.tray = t.tray;
    b.name = tpl;
  }
  return b;
}

/** Takes everything off a board: its cards, its wires, and what waits in Unsorted with the wires between them. */
export function emptyBoard(b: Board) {
  b.cards = [];
  b.wires = [];
  b.tray = [];
  delete b.trayWires;
}
