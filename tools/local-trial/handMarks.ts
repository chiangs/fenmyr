// A few judged answers for the maintainer to mark by hand, to see whether the judge can be believed. The file says neither
// what the judge thought nor which model wrote an answer.
import type { Card } from '../../src/shared/model.ts';
import { KEPT, plantedFor, type Verdict } from './judge.ts';
import { askedOf, editOf, rewriteOf } from './sent.ts';
import { BOARDS } from './tasks.ts';
import { scoresOf } from './verdicts.ts';

const markOf = (v: Pick<Verdict, 'answer'>) => v.answer.slice(0, 6);

// What a card says, for a person who can't see the board.
function cardText(c: Card) {
  switch (c.type) {
    case 'note':
      return [c.title, c.body].filter(Boolean).join(': ');
    case 'checklist':
      return [c.title, ...(c.items ?? []).map(item => item.t)].filter(Boolean).join('; ');
    default:
      return '';
  }
}
const boardText = (task: string) =>
  (BOARDS[editOf({ task }).board].cards ?? [])
    .map(cardText)
    .filter(Boolean)
    .map(text => `- ${text.replaceAll('\n', ' ')}`)
    .join('\n');
// nobody reads 300 notes to mark three, and without the board they can't be marked
const READABLE = 3_500;

/** Which answers are marked: half of them ones the judge wouldn't keep when there are that many, since agreeing on good
 *  answers alone shows little. Always the same ones for the same scores. */
export function pickFor(verdicts: readonly Verdict[], count: number): Verdict[] {
  const planted = new Set(verdicts.map(v => plantedFor(v.job, v.task).id)),
    each = [...new Map(verdicts.map(v => [v.answer, v])).values()]
      .filter(v => !planted.has(v.answer) && (v.job === 'rewrite' || boardText(v.task).length <= READABLE))
      .sort((a, b) => (askedOf(`sample ${a.answer}`) < askedOf(`sample ${b.answer}`) ? -1 : 1)),
    scores = scoresOf(
      each.map(v => ({ ...v, id: v.answer })),
      verdicts,
    ),
    kept = each.filter(v => (scores.get(v.answer) ?? 0) >= KEPT),
    short = each.filter(v => !kept.includes(v)),
    half = Math.floor(count / 2),
    fromShort = Math.min(short.length, Math.max(half, count - kept.length));
  return [...short.slice(0, fromShort), ...kept.slice(0, count - fromShort)].sort((a, b) =>
    // in an order that doesn't say which the judge would keep
    `${a.task} ${a.answer}` < `${b.task} ${b.answer}` ? -1 : 1,
  );
}

const quoted = (text: string) =>
  text
    .split('\n')
    .map(line => `> ${line}`.trimEnd())
    .join('\n');
function headOf({ job, task }: Verdict) {
  if (job === 'rewrite') {
    const { how, text } = rewriteOf({ task });
    return `## ${how}\n\nThe words:\n\n${quoted(text)}`;
  }
  const { ask, board } = editOf({ task }),
    cards = boardText(task);
  return `## ${ask}\n\nNew notes on the board "${BOARDS[board].name}", which says:\n\n${cards}`;
}

export function sampleText(picked: readonly Verdict[]): string {
  const tasks = [...Map.groupBy(picked, v => v.task).values()].map(of => {
    const answers = of.map(v => `${quoted(v.text)}\n\nKeep ${markOf(v)}? `);
    return [of[0] && headOf(of[0]), ...answers].join('\n\n');
  });
  return `# Would you keep these?

Write y after "Keep …?" when you would keep the answer as it is, and n when you would have to put something right first. Leave out any you like.

${tasks.join('\n\n')}
`;
}

/** What the person marked, by the answer's id. Throws on a mark that is neither yes nor no, and on a label that isn't one. */
export function readMarks(text: string, verdicts: readonly Verdict[]): Map<string, boolean> {
  const ids = new Map(verdicts.map(v => [markOf(v), v.answer])),
    marks = new Map<string, boolean>();
  for (const [, label = '', said = ''] of text.matchAll(/^Keep (\S+)\?(.*)$/gm)) {
    const id = ids.get(label),
      word = said.trim().toLowerCase();
    if (!id) throw new Error(`There is no answer ${label} among the judged ones.`);
    if (!word) continue;
    if (!/^(y|yes|n|no)$/.test(word)) throw new Error(`Answer ${label} is marked "${said.trim()}". Write y or n.`);
    marks.set(id, word.startsWith('y'));
  }
  return marks;
}

/** How often the judge and the person agree on the sample. Half of that is what the judge wouldn't keep, so it isn't how
 *  often they would on all of the answers. */
export type Agreement = { marked: number; agreed: number; judgeMilder: number; judgeStricter: number };
export function agreementOf(marks: ReadonlyMap<string, boolean>, verdicts: readonly Verdict[]): Agreement {
  const scores = scoresOf(
      [...new Map(verdicts.filter(v => marks.has(v.answer)).map(v => [v.answer, { ...v, id: v.answer }])).values()],
      verdicts,
    ),
    pairs = [...marks].map(([id, person]) => ({ person, judge: (scores.get(id) ?? 0) >= KEPT }));
  return {
    marked: pairs.length,
    agreed: pairs.filter(p => p.person === p.judge).length,
    judgeMilder: pairs.filter(p => p.judge && !p.person).length,
    judgeStricter: pairs.filter(p => !p.judge && p.person).length,
  };
}
