import { useId, useMemo, useState } from 'react';
import type { Flow } from '../engine/flow.ts';
import type { Try } from '../engine/tries.ts';
import { personName } from '../engine/words.ts';
import { offered } from './caseEdits.ts';
import { Choose, Shell, Typed } from './FormParts.tsx';
import { caption, input, muted } from './look.ts';
import {
  amountFrom,
  authorities,
  chosen,
  daysAndHours,
  hoursFrom,
  messagesOf,
  partSteps,
  pathsOf,
  peopleOf,
  skippable,
  soonerAfter,
  soonerSteps,
  soonerWords,
  stepsOf,
  type Target,
  targets,
} from './tryOptions.ts';
import { LimitForm, RouteForm, ShareForm } from './VolumeForms.tsx';
import { limitPeople, routeSteps, shareOptions } from './volumeOptions.ts';
import { WaitForm, WorkForm } from './WorkForms.tsx';

// The twelve ways to try a change, and what each asks. A form adds one try when it is sent and nothing when it is cancelled.
export type Kind = Try['kind'];
export const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'number', label: 'Change a number' },
  { kind: 'work', label: 'Do the work faster' },
  { kind: 'wait', label: 'Wait less' },
  { kind: 'sooner', label: 'Start a step sooner' },
  { kind: 'skip', label: 'Skip a step' },
  { kind: 'give', label: 'Give a step to someone else' },
  { kind: 'off', label: 'Turn a path off' },
  { kind: 'tell', label: 'Tell someone else' },
  { kind: 'grant', label: 'Grant an authority' },
  { kind: 'limit', label: 'Change what someone takes on' },
  { kind: 'share', label: 'Change how often a choice is made' },
  { kind: 'route', label: 'Send some cases a shorter way' },
];

// whether the flow has anything for the form to pick from
export function possible(flow: Flow, kind: Kind): boolean {
  switch (kind) {
    case 'number':
      return targets(flow).length > 0;
    case 'work':
    case 'wait':
      return partSteps(flow, kind).length > 0;
    case 'sooner':
      return soonerSteps(flow).length > 0;
    case 'skip':
      return flow.steps.length > 1;
    case 'give':
      return flow.people.length > 0 && flow.steps.length > 0;
    case 'grant':
      return flow.people.length > 0;
    case 'off':
      return flow.moves.length > 0;
    case 'tell':
      return flow.messages.length > 0 && flow.people.length > 0;
    case 'limit':
      return limitPeople(flow).length > 0;
    case 'share':
      return shareOptions(flow).length > 0;
    case 'route':
      return routeSteps(flow).length > 0;
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

type Props = { flow: Flow; add: (t: Try) => void; cancel: () => void };

export function TryForm({ kind, ...props }: Props & { kind: Kind }) {
  switch (kind) {
    case 'number':
      return <NumberForm {...props} />;
    case 'work':
      return <WorkForm {...props} />;
    case 'wait':
      return <WaitForm {...props} />;
    case 'sooner':
      return <SoonerForm {...props} />;
    case 'skip':
      return <SkipForm {...props} />;
    case 'give':
      return <GiveForm {...props} />;
    case 'off':
      return <OffForm {...props} />;
    case 'tell':
      return <TellForm {...props} />;
    case 'grant':
      return <GrantForm {...props} />;
    case 'limit':
      return <LimitForm {...props} />;
    case 'share':
      return <ShareForm {...props} />;
    case 'route':
      return <RouteForm {...props} />;
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

// what is typed for a number: the days and hours of a time, or the one number of an amount
const boxes = (t: Target | undefined) => ({
  ...daysAndHours(t?.now),
  amount: t?.now === undefined ? '' : String(t.now),
});

function NumberForm({ flow, add, cancel }: Props) {
  const all = targets(flow);
  const [picked, setPicked] = useState('');
  const [typed, setTyped] = useState(() => boxes(all[0]));
  const options = all.map(t => ({ value: t.key, label: t.label }));
  const key = chosen(picked, options);
  const target = all.find(t => t.key === key);
  const value = target?.unit === 'hours' ? hoursFrom(typed.days, typed.hours) : amountFrom(typed.amount);
  const pick = (k: string) => {
    setPicked(k);
    setTyped(boxes(all.find(t => t.key === k)));
  };
  const boxFor =
    target?.unit === 'hours' ? (
      <div className="grid grid-cols-2 gap-2">
        <Typed label="Days" value={typed.days} set={days => setTyped({ ...typed, days })} />
        <Typed label="Hours" value={typed.hours} set={hours => setTyped({ ...typed, hours })} />
      </div>
    ) : (
      <Typed
        label={target?.noun ?? ''}
        before={target?.prefix}
        value={typed.amount}
        set={amount => setTyped({ ...typed, amount })}
      />
    );
  const send = () => {
    if (target && value !== undefined) add(target.make(value));
  };
  return (
    <Shell title="Change a number" ready={value !== undefined} send={send} cancel={cancel}>
      <Choose label="What to change" value={key} options={options} set={pick} />
      {boxFor}
    </Shell>
  );
}

// The step, from those that can start sooner, and the step it starts right after, from those it may follow, earliest first,
// with what will happen said under them
function SoonerForm({ flow, add, cancel }: Props) {
  const steps = useMemo(() => soonerSteps(flow), [flow]);
  const [pickedStep, setPickedStep] = useState('');
  const [pickedAfter, setPickedAfter] = useState('');
  const step = chosen(pickedStep, steps);
  const follows = useMemo(() => soonerAfter(flow, step), [flow, step]);
  const after = chosen(pickedAfter, follows);
  const words = soonerWords(flow, step, after);
  const pick = (id: string) => {
    setPickedStep(id);
    setPickedAfter('');
  };
  return (
    <Shell
      title="Start a step sooner"
      ready={step !== '' && after !== ''}
      send={() => add({ kind: 'sooner', step, after })}
      cancel={cancel}
    >
      <Choose label="Step to start sooner" value={step} options={steps} set={pick} />
      <Choose label="Right after" value={after} options={follows} set={setPickedAfter} />
      <p aria-live="polite" className={`m-0 text-[12.5px] leading-[18px] ${muted}`}>
        {words}
      </p>
    </Shell>
  );
}

function SkipForm({ flow, add, cancel }: Props) {
  const steps = skippable(flow);
  const [picked, setPicked] = useState('');
  const [pickedAs, setPickedAs] = useState('');
  const step = chosen(picked, steps);
  const free = flow.moves.some(m => m.from === step && m.choice === undefined);
  const choices = offered(flow, step).map(c => ({ value: c, label: c }));
  // a step whose moves all ask for a choice needs one; one with moves that don't can go on with none
  const options = free ? [...choices, { value: '', label: 'No choice' }] : choices;
  const as = chosen(pickedAs, options);
  const send = () => add(as === '' ? { kind: 'skip', step } : { kind: 'skip', step, as });
  return (
    <Shell title="Skip a step" ready={step !== ''} send={send} cancel={cancel}>
      <Choose label="Step to skip" value={step} options={steps} set={setPicked} />
      {choices.length > 0 && <Choose label="Skip it as" value={as} options={options} set={setPickedAs} />}
    </Shell>
  );
}

// the first person who is not `not`, who is who a step is most likely given to, or a message told to
const another = (flow: Flow, not: string | undefined): string => flow.people.find(p => p.id !== not)?.id ?? '';

function GiveForm({ flow, add, cancel }: Props) {
  const steps = stepsOf(flow);
  const people = peopleOf(flow);
  const [pickedStep, setPickedStep] = useState('');
  const [pickedPerson, setPickedPerson] = useState('');
  const step = chosen(pickedStep, steps);
  const doer = flow.steps.find(s => s.id === step)?.by;
  const person = pickedPerson === '' ? another(flow, doer) : chosen(pickedPerson, people);
  return (
    <Shell
      title="Give a step to someone else"
      ready={step !== '' && person !== ''}
      send={() => add({ kind: 'give', step, person })}
      cancel={cancel}
    >
      <Choose label="Step" value={step} options={steps} set={setPickedStep} />
      <Choose label="Give it to" value={person} options={people} set={setPickedPerson} />
    </Shell>
  );
}

function OffForm({ flow, add, cancel }: Props) {
  const paths = pathsOf(flow);
  const [picked, setPicked] = useState('');
  const move = chosen(picked, paths);
  return (
    <Shell title="Turn a path off" ready={move !== ''} send={() => add({ kind: 'off', move })} cancel={cancel}>
      <Choose label="Path to turn off" value={move} options={paths} set={setPicked} />
    </Shell>
  );
}

function TellForm({ flow, add, cancel }: Props) {
  const messages = messagesOf(flow);
  const people = peopleOf(flow);
  const [pickedMessage, setPickedMessage] = useState('');
  const [pickedPerson, setPickedPerson] = useState('');
  const message = chosen(pickedMessage, messages);
  const sentTo = flow.messages.find(m => m.id === message)?.to;
  const person = pickedPerson === '' ? another(flow, sentTo) : chosen(pickedPerson, people);
  return (
    <Shell
      title="Tell someone else"
      ready={message !== '' && person !== ''}
      send={() => add({ kind: 'tell', message, person })}
      cancel={cancel}
    >
      <Choose label="Message" value={message} options={messages} set={setPickedMessage} />
      <Choose label="Also tell" value={person} options={people} set={setPickedPerson} />
    </Shell>
  );
}

function GrantForm({ flow, add, cancel }: Props) {
  const people = peopleOf(flow);
  const [pickedPerson, setPickedPerson] = useState('');
  const [authority, setAuthority] = useState('');
  const id = useId();
  const list = `${id}-known`;
  const person = chosen(pickedPerson, people);
  const known = authorities(flow).map(a => <option key={a} value={a} />);
  return (
    <Shell
      title="Grant an authority"
      ready={person !== '' && authority.trim() !== ''}
      send={() => add({ kind: 'grant', person, authority: authority.trim() })}
      cancel={cancel}
    >
      <Choose label="Who may" value={person} options={people} set={setPickedPerson} />
      <div className="grid gap-1">
        <label htmlFor={id} className={caption}>
          Authority
        </label>
        <input
          id={id}
          type="text"
          list={list}
          value={authority}
          placeholder={`What ${personName(flow, person)} may do`}
          onChange={e => setAuthority(e.target.value)}
          className={`${input} w-full`}
        />
        <datalist id={list}>{known}</datalist>
      </div>
    </Shell>
  );
}
