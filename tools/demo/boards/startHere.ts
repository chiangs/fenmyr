// Board 1 of the demo project, Start here: the project's map. Each board is the question it answers, in the order to read
// them, with Myra's how-to note and her stamp, and the two notes that say how to try the demo's briefs and how to add or
// delete the demo. It points at the other boards by name, as the library lists them, since the only card that opens a board
// is a Canvas card.
import { IGNORE_TAG } from '../../../src/shared/ignoreTag.ts';
import type { StoredBoard } from '../../../src/shared/model.ts';
import { board, column, stored } from '../lay.ts';
import { noteH } from './kit.ts';

// the words of Myra's how-to note on the My first board template (src/web/model/boards.ts)
const HOW_TO =
  'Hi, I’m Myra! This is a board: a place for ideas to grow. When an idea in Unsorted is ready for your attention, drag it onto the board, then group the rest into a plan. Or ask me to do it with you.';

// each board of the project, with the question it answers; a brief says which board of explaining is inside it
const MAP = [
  {
    name: 'Grow an idea',
    colour: 'mint',
    ask: 'How does an idea grow from what people said to something worth building?',
  },
  { name: 'Colours', colour: 'mint', ask: 'Does colour carry the same meaning everywhere?' },
  {
    name: 'Booking flow',
    colour: 'sky',
    ask: 'Who hands off to whom, where do people wait, and what does each message promise?',
    inside: 'How process prototypes work',
  },
  {
    name: 'Booking screen',
    colour: 'sky',
    ask: 'What does a person need to know to decide, and what happens when the answer is no?',
    inside: 'How screen prototypes work',
  },
  {
    name: 'The feeling of the ripe week',
    colour: 'sky',
    ask: 'What should it feel like, before anyone can say what it is?',
  },
] as const;

const LEFT = 0,
  MAP_X = 420,
  MAP_W = 360;

export function startHere(): StoredBoard {
  const l = board('start');
  l.card('bigTitle', { x: LEFT, y: 0, w: 189, text: 'Start here' });
  const aside = (text: string, h: number) => l.card('note', { w: 340, h, body: text, tags: [IGNORE_TAG] });
  const intro = aside(
    'This project follows one idea, guided walks to pick cloudberries in the bog, from the first things people said to three briefs for a prototype. Read the boards in this order. Each answers one question.',
    190,
  );
  const howTo = l.card('note', {
    w: 260,
    h: 230,
    r: -1.5,
    title: 'Myra’s how-to',
    body: HOW_TO,
    color: 'butter',
    myra: true,
  });
  const repo = aside(
    'Prototype this on a brief asks to link a repo to this project. Every board of a linked project then lives in that repo. To keep your own repo clean, link a new one for trying the demo, or copy the brief into a project of your own first.',
    230,
  );
  const againWords =
    'Home offers Add the demo project again once the demo is deleted. Settings → About → Add the demo project adds another copy at any time. To delete it, right-click Demo project in the sidebar and choose Delete.';
  const again = aside(againWords, noteH(340, againWords));
  column([intro, howTo, repo, again], LEFT, 90, 32);
  l.card('stamp', { x: LEFT + 290, y: howTo.y + 20, src: 'stamps/myra-love.png', mv: 'pulse', r: 6 });

  const map = MAP.map(b => {
    // the line under a brief's question is small: italic, in a note whose words are written in the note dialect
    const inside = 'inside' in b ? `\n\n*Inside it: ${b.inside}.*` : '';
    return l.card('note', {
      w: MAP_W,
      h: inside ? 170 : 120,
      title: b.name,
      body: `${b.ask}${inside}`,
      color: b.colour,
      ...(inside ? { rich: true } : {}),
    });
  });
  column(map, MAP_X, 90, 24);
  const briefs = map.slice(2),
    top = Math.min(...briefs.map(c => c.y)),
    bottom = Math.max(...briefs.map(c => c.y + c.h));
  // a Big title, which follows the theme: a text card is drawn in a wireframe's dark ink, which a dark board hides
  l.card('bigTitle', {
    x: MAP_X + MAP_W + 32,
    y: Math.round((top + bottom) / 2 - 16),
    w: 287,
    h: 32,
    text: 'Three ways to start a prototype',
    fs: 0.5,
    font: 'Shantell Sans',
  });
  return stored(l, 'start-here', 'Start here', 'mint');
}
