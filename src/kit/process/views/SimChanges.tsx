import { useId, useMemo, useRef, useState } from 'react';
import { leftOutLine, leftOutOf } from '../engine/leftOut.ts';
import { endName } from '../engine/words.ts';
import { button, caption, input, muted } from './look.ts';
import { andList } from './roleWords.ts';
import { SimColumn } from './SimColumn.tsx';
import { SimGuess } from './SimGuess.tsx';
import { columnFigures } from './simColumnFigures.ts';
import { asideOf, type Judged, judge, shownOf, tailLine, variantsOf } from './simColumns.ts';
import { cutSay } from './simCut.ts';
import { capital, namesOf } from './simDone.ts';
import { scaleOf, sharedCaption } from './simDots.ts';
import { defaultEnd, endOptions, timesFor } from './simFigures.ts';
import { headlineOf } from './simHeadline.ts';
import { plotOf } from './simPlot.ts';
import { queueWords } from './simQueue.ts';
import { timeText } from './simTime.ts';
import { countAgainst, emptyOf, sayOf } from './simWords.ts';
import { putOnBoard } from './tryBoard.ts';
import { type Trying, tryOut } from './tryRun.ts';
import { useGuessRuns } from './useGuesses.ts';
import { useSimulations } from './useSimulation.ts';

// What Simulate shows while changes are tried or an earlier version is compared with: a column for the process as it is now,
// for the earlier version, for each change on its own and for all of them together, each worked out from the same made-up
// cases with the same luck, so that what differs is the change. The headline says what the best change does to the queue. A
// change that is no clearly faster or slower than the process as it is now, for a typical case or for the slowest tenth, goes
// into a line under the columns, which can show them. The runs are made one column at a time, the first first, each shown as
// it is ready, and adding a change runs only that.
// The figures are for one end, which the person picks as on the tab with nothing tried.
export function SimChanges({ trying }: { trying: Trying }) {
  // the panel hands over a new object each time the page is drawn, so the columns follow what they are made from
  const { trial, built } = trying;
  const variants = useMemo(() => variantsOf({ trial, built }), [trial, built]);
  const sims = useSimulations(variants);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const picker = useId();
  // the last headline there was, which stands while a column that was added or changed is worked out
  const stood = useRef('');
  const dones = sims.map(s => s.done);
  const now = dones[0];
  // the panel beside the columns reads what the guesses do to the process as it is now, tried once every column is ready
  useGuessRuns(
    now,
    sims.some(s => s.working),
  );
  if (!now) {
    const empty = emptyOf(trying.built.flow);
    return empty ? null : (
      <p aria-busy className={`m-0 text-[13px] ${muted}`}>
        Working out the runs…
      </p>
    );
  }

  const options = new Map(dones.flatMap(d => (d ? endOptions(d) : [])).map(o => [o.id, o] as const));
  const listed = [...options.values()];
  const end = picked === null || options.has(picked ?? '') ? picked : undefined;
  const which = end === undefined ? defaultEnd(now) : end;
  const judged = judge(variants, dones, which);
  const shown = shownOf(variants, judged, showAll);
  // a version with no volume has no runs and never will have, so it is not waited for
  const ready = sims.every(s => s.done !== undefined || !s.working);
  const working = sims.some(s => s.working);
  const { one, many } = namesOf(now.flow);
  const nowTypical = timesFor(now, which).typical;
  const headline =
    judged.length > 0 ? headlineOf(now.flow, nowTypical, judged) : { text: sayOf(now).headline, best: undefined };
  const count = countAgainst(
    now,
    variants.map((v, i) => ({ name: v.name, done: dones[i] })),
  );
  const told = working ? '' : headline.text;
  if (ready) stood.current = headline.text;
  const again = working && stood.current !== '';
  const leftOut = leftOutLine(leftOutOf([now.flow, ...dones.flatMap(d => (d ? [d.flow] : []))]));

  const plot = plotOf(shown.map(v => dones[variants.indexOf(v)]));
  const judgedBy = new Map<string, Judged>(judged.map(j => [j.variant.id, j]));
  const figuresBy = shown.map(v => {
    const i = variants.indexOf(v);
    const done = dones[i];
    return done && columnFigures(done, which, i === 0 ? undefined : now);
  });
  // the strips of dots of every column are on one scale, which reaches the target, as the waiting lines share one height
  const dotted = figuresBy.flatMap(f => (f?.times?.dots ? [f.times.dots] : []));
  const strips = dotted.map(d => d.values);
  const scale = scaleOf(strips, now.flow.target?.hours);
  // what a dot is is said once, over the columns, unless their strips are of different runs and each says its own
  const dotsLine = sharedCaption(dotted);
  const columns = shown.map((v, at) => {
    const i = variants.indexOf(v);
    const sim = sims[i];
    const done = sim?.done;
    const j = judgedBy.get(v.id);
    const key = v.key;
    return (
      <SimColumn
        key={v.id}
        name={v.name}
        said={v.said}
        was={v.was}
        queue={done ? (j ? queueWords(j.effect, done.flow) : `${sayOf(done).headline}.`) : ''}
        apart={v.apart}
        figures={figuresBy[at]}
        scale={scale}
        strips={strips}
        caption={dotsLine === undefined ? figuresBy[at]?.times?.dots?.caption : undefined}
        nothing={
          done
            ? `No ${one} reaches ${which === null ? 'an end' : endName(now.flow, which)} in these runs, so there is no time to give.`
            : sim?.working
              ? 'Working it out…'
              : 'It doesn’t say how many come in, so there is nothing to run.'
        }
        sure={j?.sure}
        tail={j && tailLine(j)}
        cut={(done && cutSay(done)?.count) ?? ''}
        lines={plot.columns[at] ?? []}
        top={plot.top}
        ticks={plot.ticks}
        waiting={`${capital(many)} waiting`}
        best={headline.best === v.id}
        working={sim?.working === true}
        put={v.kind === 'own' && key !== undefined ? () => putOne(trying, key) : undefined}
      />
    );
  });

  const aside = asideOf(judged);
  const apartLine = andList(
    aside.map(j => `${j.variant.name}${j.typical === undefined ? '' : ` (${timeText(j.typical.middle)})`}`),
  );
  const choices = listed.map(o => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ));
  const legend = plot.legend.map(l => (
    <li key={l.person} className="flex items-center gap-1.5">
      <svg aria-hidden width="22" height="8">
        <line x1="0" x2="22" y1="4" y2="4" stroke={l.colour} strokeWidth="2" strokeDasharray={l.dash} />
      </svg>
      {l.name}
    </li>
  ));

  return (
    <div aria-busy={working} className="grid gap-4">
      <div className="grid gap-1.5">
        <h2 className="m-0 text-xl font-bold leading-7">
          {ready ? headline.text : stood.current || 'Working out the changes…'}
        </h2>
        <p className={`m-0 text-[13px] ${muted}`}>{count}</p>
        {/* counted as What this assumes counts the numbers beside it, with every change made */}
        <SimGuess flow={trial.after.flow} />
        {again && <p className={`m-0 text-[13px] font-semibold ${muted}`}>Working it out again…</p>}
        <p role="status" className="sr-only">
          {told}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {listed.length > 1 && (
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
              <option value="">{`Every ${one} that reaches an end`}</option>
            </select>
          </>
        )}
        {plot.legend.length > 0 && (
          <ul aria-label="Lines" className={`m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs ${muted}`}>
            {legend}
          </ul>
        )}
      </div>
      <div className="grid gap-1.5">
        {dotsLine && <p className={`m-0 text-xs ${muted}`}>{dotsLine}</p>}
        <ul
          aria-label="Changes side by side"
          className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-x-3 gap-y-2.5 p-0"
        >
          {columns}
        </ul>
      </div>
      {leftOut && <p className={`m-0 text-xs ${muted}`}>{leftOut}</p>}
      {aside.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[10px] bg-slate-50 px-3.5 py-3 text-[13px]">
          <p className="m-0 min-w-0 flex-1">
            <b>Also tried, with no clear difference:</b> {apartLine}.
          </p>
          <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className={button}>
            {showAll ? 'Hide them' : 'Show them'}
          </button>
        </div>
      )}
    </div>
  );
}

// the one change on its own, as the panel would send it for all of them
function putOne(trying: Trying, key: number) {
  const tried = trying.trial.entries.find(e => e.tried.key === key)?.tried;
  if (tried) putOnBoard(tryOut(trying.built, [tried]));
}
