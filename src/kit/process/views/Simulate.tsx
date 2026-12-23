import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSaid } from '../checked.ts';
import type { Flow, Hours } from '../engine/flow.ts';
import { leftOutLine, leftOutOf } from '../engine/leftOut.ts';
import { checkOwn, doubtOf } from '../engine/ownCases.ts';
import type { Try } from '../engine/tries.ts';
import { useOwnCases } from '../ownCasesStore.ts';
import { VolumeStart } from './AssumeBoxes.tsx';
import { GuessLine } from './Guesses.tsx';
import { inFenmyr } from './gapFacts.ts';
import { caption, input, muted } from './look.ts';
import { doubtLine } from './ownWords.ts';
import { ReadBack, Unchecked } from './ReadBack.tsx';
import { gateOf, readBackOf } from './readBack.ts';
import { SimBusy } from './SimBusy.tsx';
import { SimChanges } from './SimChanges.tsx';
import { SimDots } from './SimDots.tsx';
import { SimGuess } from './SimGuess.tsx';
import { SimHow } from './SimHow.tsx';
import { SimRules } from './SimRules.tsx';
import { SimSplit } from './SimSplit.tsx';
import { SimWaiting } from './SimWaiting.tsx';
import { cutSay } from './simCut.ts';
import { type Done, namesOf } from './simDone.ts';
import { scaleOf } from './simDots.ts';
import type { Edits } from './simEdits.ts';
import { type Card, defaultEnd, endOptions, figuresOf, reachLine } from './simFigures.ts';
import { countSaid, type Said } from './simSaid.ts';
import { emptyOf, sayOf } from './simWords.ts';
import type { Trying } from './tryRun.ts';
import { useGuessed } from './useGuesses.ts';
import { useSimulation } from './useSimulation.ts';
import { useLanding, WorkAsk } from './WorkAsk.tsx';
import { useWaitsSent } from './waitFacts.ts';
import { askedWork } from './workAsk.ts';

// Where cases pile up in this model, how long they take and how far luck moves that, from many runs of the flow. It
// makes the runs a few at a time while the tab is open and keeps the last result on the page, marked as being worked out
// again, until the new one is ready. The figures are for the cases that reach one end, the one that takes longest unless the
// person picks another. Under the figures a line says what the model leaves out (leftOut.ts), so a limit of the model is not
// read as a fact about the process. In a flow that says something of work, where a case's time goes step by step follows,
// for the same end, and then how busy each role with people is, each with a button that tries one person more (`onTry`). What it assumes is the panel beside it (SimAssumes), and the line beside the headline
// that says how much rests on guesses takes the keyboard there. While changes are tried or an earlier version is compared
// with, it is those side by side instead (SimChanges), with the same line under them. Each result of the process as it is
// tells Fenmyr its waits, which the board shows on its cards (waitFacts.ts). Before any of it runs, how the board was read is
// put to the person (ReadBack), from the flow as built: what the controls set and what is tried are the person's own. Then
// each step that says nothing of how much of its time is work is asked about (WorkAsk), unless they run with the guess. While
// any of the person's own cases doesn't go as they expect on that flow, a line above the figures says so, with the way to
// them in Cases (`toCases`).
type Props = { flow: Flow; edits: Edits; trying: Trying | undefined; onTry: (t: Try) => void; toCases: () => void };

export function Simulate({ flow, edits, trying, onTry, toCases }: Props) {
  const readings = useMemo(() => readBackOf(edits.written), [edits.written]);
  const said = useSaid();
  const own = useOwnCases();
  const doubt = useMemo(() => doubtOf(checkOwn(edits.base, own)), [edits.base, own]);
  const changes = trying && !emptyOf(trying.built.flow);
  // nothing is asked of a flow that has no runs to make, which says what it lacks instead
  const runs = changes || !emptyOf(flow);
  const gate = gateOf(readings, said, inFenmyr());
  const work = useMemo(() => askedWork(edits.base, said, inFenmyr()), [edits.base, said]);
  const landing = useLanding(runs && gate.kind !== 'ask' && work.length > 0);
  if (runs && gate.kind === 'ask') return <ReadBack flow={edits.written} readings={readings} said={said} />;
  if (runs && work.length > 0) return <WorkAsk asked={work} edits={edits} />;
  const view = changes ? (
    <SimChanges trying={trying} />
  ) : (
    <Single flow={flow} edits={edits} onTry={onTry} landing={landing} />
  );
  const doubted = doubtLine(doubt.off, doubt.of);
  return (
    <>
      {runs && gate.kind === 'run' && gate.unchecked > 0 && <Unchecked unchecked={gate.unchecked} of={gate.of} />}
      {runs && doubted && <Doubt line={doubted} toCases={toCases} />}
      {view}
    </>
  );
}

// above the figures while one of the person's own cases doesn't go as they expect
function Doubt({ line, toCases }: { line: string; toCases: () => void }) {
  return (
    <p className="m-0 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[13px] text-red-900">
      {line}{' '}
      <button
        type="button"
        onClick={toCases}
        className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-red-900 underline"
      >
        See your cases
      </button>
    </p>
  );
}

type Landing = ReturnType<typeof useLanding>;

function Single({ flow, edits, onTry, landing }: Omit<Props, 'trying' | 'toCases'> & { landing: Landing }) {
  const { done, working } = useSimulation(flow);
  useWaitsSent(done, working);
  const empty = emptyOf(flow);
  if (empty)
    return (
      <div className="grid max-w-xl gap-1.5">
        <h2 className="m-0 text-xl font-bold leading-7">{empty.headline}</h2>
        <p className={`m-0 text-[13px] ${muted}`}>{empty.line}</p>
        {flow.volume === undefined && <VolumeStart edits={edits} many={namesOf(flow).many} />}
      </div>
    );
  if (!done)
    return (
      <p aria-busy className={`m-0 text-[13px] ${muted}`}>
        Working out the runs…
      </p>
    );
  return <Result done={done} working={working} onTry={onTry} landing={landing} />;
}

function Result(props: { done: Done; working: boolean; onTry: (t: Try) => void; landing: Landing }) {
  const { done, working, onTry, landing } = props;
  const headline = useRef<HTMLHeadingElement>(null);
  const { land, landed } = landing;
  // the question's last answer left the keyboard nowhere, unless the person has gone on to something else since
  useEffect(() => {
    if (!land) return;
    landed();
    const at = document.activeElement;
    if (at === null || at === document.body) headline.current?.focus();
  }, [land, landed]);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const picker = useId();
  const { guessed } = useGuessed(done.flow);
  const options = endOptions(done);
  const end = picked === null || options.some(o => o.id === picked) ? picked : undefined;
  const which = end === undefined ? defaultEnd(done) : end;
  const say = sayOf(done);
  const figures = figuresOf(done, which);
  const cut = cutSay(done);
  const leftOut = leftOutLine(leftOutOf([done.flow]));
  const going = countSaid(done, guessed?.settles);
  const told = working ? '' : `${say.headline}. ${say.count}`;
  const every = `Every ${namesOf(done.flow).one} that reaches an end`;
  const choices = options.map(o => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ));
  return (
    <div aria-busy={working} className="grid gap-4">
      <div className="grid gap-1.5">
        <h2 ref={headline} tabIndex={-1} className="m-0 w-fit rounded text-xl font-bold leading-7">
          {say.headline}
        </h2>
        <p className={`m-0 text-[13px] ${muted}`}>{say.line}</p>
        <p className={`m-0 text-[13px] ${muted}`}>{say.count}</p>
        {going && <Gap said={going} />}
        <SimGuess flow={done.flow} done={done} />
        <GuessLine done={done} working={working} />
        {working && <p className={`m-0 text-[13px] font-semibold ${muted}`}>Working it out again…</p>}
        <p role="status" className="sr-only">
          {told}
        </p>
      </div>
      <div className={`grid gap-4 ${working ? 'opacity-60' : ''}`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {options.length > 1 && (
            <>
              <label htmlFor={picker} className={caption}>
                Figures for
              </label>
              <select
                id={picker}
                value={which ?? ''}
                onChange={e => setPicked(e.target.value === '' ? null : e.target.value)}
                className={input}
              >
                {choices}
                <option value="">{every}</option>
              </select>
            </>
          )}
          <span className={`text-xs ${muted}`}>{reachLine(done, which)}</span>
        </div>
        {cut && <p className={`m-0 text-xs ${muted}`}>{cut.count}</p>}
        {cut?.warning && (
          <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[13px] text-amber-900">
            {cut.warning}
          </p>
        )}
        {figures ? (
          <Cards cards={figures.cards} target={done.flow.target?.hours} />
        ) : (
          <p className={`m-0 text-[13px] ${muted}`}>
            No {namesOf(done.flow).one} reaches an end in these runs, so there is no time to give.
          </p>
        )}
        {leftOut && <p className={`m-0 text-xs ${muted}`}>{leftOut}</p>}
        <SimSplit done={done} end={which} />
        <SimBusy done={done} onTry={onTry} />
        <SimWaiting done={done} />
        {figures && <SimHow done={done} end={which} unit={figures.unit} />}
        <SimRules done={done} />
      </div>
    </div>
  );
}

// the typical time has every case one by one as dots, on a scale of its own that reaches the target
function Cards({ cards, target }: { cards: Card[]; target: Hours | undefined }) {
  const items = cards.map(c => (
    <li
      key={c.id}
      className={`grid content-start gap-0.5 rounded-[10px] border p-3 ${c.red ? 'border-red-200 bg-red-50' : 'border-slate-300'}`}
    >
      <span className={`text-xs ${c.red ? 'text-red-900' : muted}`}>{c.label}</span>
      <span className="text-[22px] font-bold leading-7">{c.range}</span>
      {c.note && <span className={`text-xs ${c.red ? 'font-semibold text-red-900' : muted}`}>{c.note}</span>}
      {c.dots && (
        <div className="min-w-0 pt-1.5">
          <SimDots
            dots={c.dots}
            scale={scaleOf([c.dots.values], target)}
            strips={[c.dots.values]}
            caption={c.dots.caption}
          />
        </div>
      )}
      {c.middle && <span className={`text-xs ${muted}`}>{c.middle}</span>}
      {c.said && <Gap said={c.said} />}
    </li>
  ));
  return (
    <ul aria-label="Figures" className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2 p-0">
      {items}
    </ul>
  );
}

// what people said beside the model's figure, and how far apart they are when that is far
function Gap({ said }: { said: Said }) {
  return (
    <span className={`text-xs ${muted}`}>
      {said.line}
      {said.gap && <span className="font-semibold text-amber-900"> {said.gap}</span>}
    </span>
  );
}
