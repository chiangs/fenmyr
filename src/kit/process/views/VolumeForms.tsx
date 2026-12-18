import { useId, useMemo, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import { applyTries, type Try, tryText } from '../engine/tries.ts';
import { Choose, Shell, Typed } from './FormParts.tsx';
import { caption, input, muted } from './look.ts';
import { chosen } from './tryOptions.ts';
import {
  LIMIT_KINDS,
  type LimitBoxes,
  limitBoxes,
  limitFrom,
  limitKind,
  limitPeople,
  percentBox,
  percentFrom,
  routeFrom,
  routeOf,
  routeSteps,
  routeTo,
  shareOptions,
  shareWords,
} from './volumeOptions.ts';

// The three forms for a simulation of many cases: what a person can take on, how often a choice is made, and a shorter way for
// some of the cases. Each adds one try when it is sent and nothing when it is cancelled.
type Props = { flow: Flow; add: (t: Try) => void; cancel: () => void };

// why the engine would leave the try out, which the form says in place of what it does and doesn't let it be sent
const whyNot = (flow: Flow, t: Try | undefined): string | undefined =>
  t === undefined ? undefined : applyTries(flow, [t]).ignored[0]?.why;

// what the try does, said under the form as it will be said in the list, with what it leaves alone
function Says({ flow, t, more }: { flow: Flow; t: Try | undefined; more?: string }) {
  const said = t ? tryText(t, flow) : undefined;
  const why = whyNot(flow, t);
  const words = why !== undefined ? `It ${why}.` : said ? `${said.what}. ${more ?? ''} ${said.note ?? ''}` : '';
  return (
    <p aria-live="polite" className={`m-0 text-[12.5px] leading-[18px] ${muted}`}>
      {words}
    </p>
  );
}

const PER = [
  { value: 'day', label: 'day' },
  { value: 'week', label: 'week' },
];

export function LimitForm({ flow, add, cancel }: Props) {
  const people = useMemo(() => limitPeople(flow), [flow]);
  const [pickedPerson, setPickedPerson] = useState('');
  const person = chosen(pickedPerson, people);
  const [boxes, setBoxes] = useState(() => limitBoxes(flow, person));
  const limit = limitFrom(boxes);
  const pick = (id: string) => {
    setPickedPerson(id);
    setBoxes(limitBoxes(flow, id));
  };
  const set = (change: Partial<LimitBoxes>) => setBoxes({ ...boxes, ...change });
  const fields =
    boxes.kind === 'handles' ? (
      <div className="grid grid-cols-2 gap-2">
        <Typed label="How many" value={boxes.cases} set={cases => set({ cases })} whole />
        <Choose
          label="Each"
          value={boxes.per}
          options={PER}
          set={per => set({ per: per === 'day' ? 'day' : 'week' })}
        />
      </div>
    ) : boxes.kind === 'meets' ? (
      <div className="grid grid-cols-2 gap-2">
        <Typed label="Every (weeks)" value={boxes.everyWeeks} set={everyWeeks => set({ everyWeeks })} whole />
        <Typed label="Takes up to" value={boxes.upTo} set={upTo => set({ upTo })} whole />
      </div>
    ) : boxes.kind === 'people' ? (
      <Typed label="How many people" value={boxes.count} set={count => set({ count })} whole />
    ) : null;
  const t: Try | undefined = limit && person !== '' ? { kind: 'limit', person, limit } : undefined;
  return (
    <Shell
      title="Change what someone takes on"
      ready={t !== undefined && whyNot(flow, t) === undefined}
      send={() => t && add(t)}
      cancel={cancel}
    >
      <Choose label="Who" value={person} options={people} set={pick} />
      <Choose label="They" value={boxes.kind} options={LIMIT_KINDS} set={kind => set({ kind: limitKind(kind) })} />
      {fields}
      <Says flow={flow} t={t} more="It replaces the limit they have." />
    </Shell>
  );
}

export function ShareForm({ flow, add, cancel }: Props) {
  const options = useMemo(() => shareOptions(flow), [flow]);
  const [picked, setPicked] = useState('');
  const key = chosen(picked, options);
  const option = options.find(o => o.value === key);
  const [typed, setTyped] = useState(() => (options[0] ? percentBox(options[0].now) : ''));
  const of = percentFrom(typed, true);
  const pick = (v: string) => {
    setPicked(v);
    const next = options.find(o => o.value === v);
    if (next) setTyped(percentBox(next.now));
  };
  const t: Try | undefined =
    option && of !== undefined ? { kind: 'share', step: option.step, choice: option.choice, of } : undefined;
  return (
    <Shell
      title="Change how often a choice is made"
      ready={t !== undefined && whyNot(flow, t) === undefined}
      send={() => t && add(t)}
      cancel={cancel}
    >
      <Choose label="Choice" value={key} options={options} set={pick} />
      <Typed label="How often (per cent)" value={typed} set={setTyped} />
      <Says flow={flow} t={t} more={t?.kind === 'share' ? shareWords(flow, t) : ''} />
    </Shell>
  );
}

export function RouteForm({ flow, add, cancel }: Props) {
  const steps = useMemo(() => routeSteps(flow), [flow]);
  const [pickedStep, setPickedStep] = useState('');
  const [pickedFrom, setPickedFrom] = useState('');
  const [pickedTo, setPickedTo] = useState('');
  const [percent, setPercent] = useState('');
  const [words, setWords] = useState('');
  const wordsId = useId();
  const step = chosen(pickedStep, steps);
  const ways = useMemo(() => routeFrom(flow, step), [flow, step]);
  const from = chosen(pickedFrom, ways);
  const targets = useMemo(() => routeTo(flow, step, from === '' ? undefined : from), [flow, step, from]);
  const to = chosen(pickedTo, targets);
  const t = routeOf(step, from, to, percent, words);
  return (
    <Shell
      title="Send some cases a shorter way"
      ready={t !== undefined && whyNot(flow, t) === undefined}
      send={() => t && add(t)}
      cancel={cancel}
    >
      <Choose label="Step" value={step} options={steps} set={setPickedStep} />
      <Choose label="Of those that" value={from} options={ways} set={setPickedFrom} />
      <Choose label="Go straight to" value={to} options={targets} set={setPickedTo} />
      <Typed label="How many (per cent)" value={percent} set={setPercent} />
      <div className="grid gap-1">
        <label htmlFor={wordsId} className={caption}>
          Name for this way
        </label>
        <input
          id={wordsId}
          type="text"
          value={words}
          placeholder="Low risk"
          onChange={e => setWords(e.target.value)}
          className={`${input} w-full`}
        />
      </div>
      <Says flow={flow} t={t} />
    </Shell>
  );
}
