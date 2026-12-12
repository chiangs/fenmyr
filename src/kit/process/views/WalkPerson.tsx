import type { Person } from '../engine/flow.ts';
import type { knowsAt, State } from '../engine/run.ts';
import { type FeedItem, feedOf } from './walkFeed.ts';
import { doingOf, isWaitedOn, knownLabels, runningOf, toldText } from './walkWords.ts';

type Know = ReturnType<typeof knowsAt>[string];

// the colours the people's initials come in, by their place in the flow
const TINTS = [
  'bg-blue-100 text-blue-900',
  'bg-orange-100 text-orange-900',
  'bg-green-100 text-green-900',
  'bg-violet-100 text-violet-900',
  'bg-amber-100 text-amber-900',
  'bg-pink-100 text-pink-900',
];

const small = 'text-xs text-slate-600';

type Props = {
  s: State;
  person: Person;
  // their place among the people, for the colour of their initial
  index: number;
  know: Know;
  choose: (step: string, choice: string) => void;
  carryOn: (step: string) => void;
};

// One person in the case: what they are doing, what they know and were last told, what reached them and what they did in
// the order it happened, and, while a step of theirs runs, its choices and, for a step with an optional path, Carry on.
export function WalkPerson({ s, person, index, know, choose, carryOn }: Props) {
  const doing = doingOf(s, person.id);
  const feed = feedOf(s, person.id);
  const labels = knownLabels(s, know.knows);
  const ring = isWaitedOn(s, person.id) ? 'border-2 border-orange-700 p-[13px]' : 'border border-slate-300 p-3.5';
  const tint = TINTS[index % TINTS.length];
  const nothing = labels.length === 0 && feed.length === 0 && doing.length === 0;
  const lines = doing.map(d => (
    <div key={d.text} className="grid gap-1 text-[12.5px] leading-[18px]">
      <span>{d.text}</span>
      {d.checks.map(c => (
        <span key={c.who} className="flex justify-between gap-3 pl-3 text-xs">
          <span>{c.who}</span>
          <span className={c.done ? 'text-green-700' : 'font-semibold text-orange-800'}>
            {c.done ? 'Done' : 'Waiting'}
          </span>
        </span>
      ))}
    </div>
  ));
  const knows = nothing ? (
    <p className={`m-0 ${small}`}>Knows nothing about this case yet</p>
  ) : (
    <div className={`flex flex-wrap items-center gap-1 ${small}`}>
      {labels.length === 0 ? 'Knows none of the fields yet' : 'Knows'}
      {labels.map(l => (
        <span key={l} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-900">
          {l}
        </span>
      ))}
    </div>
  );
  const items = feed.map((f, i) => <Item key={`${i}:${f.when}`} item={f} />);
  const pick = (own: boolean) =>
    `cursor-pointer rounded-lg px-3 py-1.5 text-[13px] ${own ? 'border-0 bg-white font-semibold text-slate-900' : 'border border-slate-500 bg-transparent text-white'}`;
  const boxes = runningOf(s, person.id).map(r => (
    <div key={r.step} className="grid gap-2 rounded-[10px] bg-slate-900 p-2.5 text-white">
      <span className="text-xs font-semibold">
        Waiting on {person.name} · {r.name}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {r.options.map(o => (
          <button key={o.choice} type="button" onClick={() => choose(r.step, o.choice)} className={pick(o.own)}>
            {o.choice}
            {o.optional && (
              <span className={`text-[11px] font-normal ${o.own ? 'text-slate-600' : 'text-slate-300'}`}>
                {' '}
                · optional
              </span>
            )}
            {o.own && <span className="text-[11px] font-normal text-slate-600"> · this case</span>}
          </button>
        ))}
        {r.carryOn && (
          <button
            type="button"
            title="Finish this step without taking an optional path"
            onClick={() => carryOn(r.step)}
            className={pick(r.carryOn.own)}
          >
            Carry on
            {r.carryOn.own && <span className="text-[11px] font-normal text-slate-600"> · this case</span>}
          </button>
        )}
      </div>
    </div>
  ));
  return (
    <article aria-label={person.name} className={`grid content-start gap-2.5 rounded-xl ${ring}`}>
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full text-xs font-bold ${tint}`}
        >
          {person.name.slice(0, 1)}
        </span>
        <span className="grid">
          <b className="text-sm">{person.name}</b>
          <span className={small}>{person.role}</span>
        </span>
      </div>
      {lines}
      {knows}
      <p className={`m-0 ${small}`}>{toldText(know.told)}</p>
      {items.length > 0 && <div className="grid gap-2 border-t border-slate-200 pt-2.5">{items}</div>}
      {boxes}
    </article>
  );
}

function Item({ item }: { item: FeedItem }) {
  if (item.kind === 'note')
    return (
      <p className="m-0 text-[12.5px] leading-[18px]">
        <span className="text-slate-600">{item.when}</span> · {item.text}
      </p>
    );
  const look = item.reminder ? 'border-orange-300 bg-orange-50' : 'border-slate-300 bg-slate-50';
  const tone = item.reminder ? 'text-orange-800' : 'text-slate-600';
  return (
    <div className={`grid gap-0.5 rounded-[10px] border p-2.5 text-[12.5px] leading-[18px] ${look}`}>
      <div className={`flex justify-between text-[11px] ${tone}`}>
        <span>{item.how}</span>
        <span>{item.when}</span>
      </div>
      <b className="font-semibold">{item.subject}</b>
      <span className="text-slate-700">{item.text}</span>
    </div>
  );
}
