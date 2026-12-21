import { useCardNames } from '../cardNames.ts';
import { runAnyway, sayRight, sayWrong } from '../checked.ts';
import type { Flow } from '../engine/flow.ts';
import { button, heading, muted } from './look.ts';
import { askedOf, checkedLine, introLine, type Reading, type ReadKind, type Said, uncheckedLine } from './readBack.ts';
import { fromWords } from './simFrom.ts';

// Before Simulate first runs a process, how the board was read: the order a case goes through the steps, who does each step,
// and each decision, join and rule in words, with where it came from, for the person to say Yes to or Not right. Simulate
// runs once every one has a yes, or at once with Run anyway, and then says above its figures how many it ran without. Not
// right puts the reading in Myra's chat for the person to say what it should be, so the next build fixes it.
const KINDS: { kind: ReadKind; title: string }[] = [
  { kind: 'path', title: 'Order' },
  { kind: 'person', title: 'Who does what' },
  { kind: 'decision', title: 'Decisions' },
  { kind: 'join', title: 'Waits' },
  { kind: 'rule', title: 'Rules' },
];

const toggle =
  'aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:font-semibold aria-pressed:text-white';

type Props = { flow: Flow; readings: Reading[]; said: Said };

export function ReadBack({ flow, readings, said }: Props) {
  const names = useCardNames();
  const asked = askedOf(readings, said);
  const groups = KINDS.flatMap(({ kind, title }) => {
    const these = asked.filter(r => r.kind === kind);
    if (these.length === 0) return [];
    const items = these.map((r, i) => (
      <Item key={`${r.key}:${i}`} reading={r} all={readings} said={said} from={fromWords(flow, r.cards, names)} />
    ));
    return [
      <section key={kind} aria-label={title} className="grid gap-2">
        <h3 className={`m-0 ${heading}`}>{title}</h3>
        <ul className="m-0 grid list-none gap-2 p-0">{items}</ul>
      </section>,
    ];
  });
  const count = checkedLine(asked, said);
  const intro = introLine(readings, asked);
  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1.5">
        <h2 className="m-0 text-xl font-bold leading-7">Check how the board was read</h2>
        <p className={`m-0 text-[13px] ${muted}`}>{intro}</p>
      </div>
      {groups}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="mr-auto text-[13px]">{count}</span>
        <button type="button" onClick={() => runAnyway(true)} className={button}>
          Run anyway
        </button>
        <span className={`text-xs ${muted}`}>The figures say they are unchecked.</span>
      </div>
    </div>
  );
}

function Item({ reading, all, said, from }: { reading: Reading; all: Reading[]; said: Said; from: string }) {
  const right = said.yes.has(reading.key);
  const wrong = said.wrong.has(reading.key);
  return (
    <li className="grid gap-1.5 rounded-[10px] border border-slate-300 p-3">
      <p className="m-0 text-[13px] leading-5">{reading.words}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className={`mr-auto text-xs ${muted}`}>{from}</span>
        <button
          type="button"
          aria-pressed={right}
          onClick={() => sayRight(reading, all, !right)}
          className={`${button} ${toggle}`}
        >
          Yes
        </button>
        <button
          type="button"
          aria-pressed={wrong}
          onClick={() => sayWrong(reading, all)}
          className={`${button} ${toggle}`}
        >
          Not right
        </button>
      </div>
      {wrong && <p className={`m-0 text-xs ${muted}`}>In Myra’s chat, for you to say what it should be.</p>}
    </li>
  );
}

/** Above a run made before every reading had a yes: how many it ran without, and the way back to them. */
export function Unchecked({ unchecked, of }: { unchecked: number; of: number }) {
  return (
    <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[13px] text-amber-900">
      {uncheckedLine(unchecked, of)}{' '}
      <button
        type="button"
        onClick={() => runAnyway(false)}
        className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-amber-900 underline"
      >
        Check them
      </button>
    </p>
  );
}
