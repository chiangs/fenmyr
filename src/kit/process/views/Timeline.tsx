import { type ReactNode, useState } from 'react';
import { button, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { drawable, percent, scaleOf } from './timeScale.ts';
import type { CaseTime, Lane } from './timeWords.ts';

// Blue and orange are the pair that was checked for readers who can't tell red from green, so they are written out and
// not taken from Tailwind's palette, whose blue and orange are more saturated.
const FIRST = 'bg-[#2563eb]';
const AGAIN = 'bg-[#c2410c]';
// the part of a visit that keeps nobody busy: the same colour, pale, with an edge of it
const FIRST_WAIT = 'border border-[#2563eb] bg-[#2563eb]/15';
const AGAIN_WAIT = 'border border-[#c2410c] bg-[#c2410c]/15';

const swatch = 'inline-block h-2.5 w-3 flex-none rounded-[3px]';

// The target, as a dashed line down the chart at `hours`, the words that label it, and the line the table has in its place
export type Aim = { hours: number; label: string; table: string };

// a dashed line is the target and not a weekend or a tick, whose lines are solid; the axis labels are painted over it
export const AIM_LINE = 'absolute inset-y-0 w-0 border-l border-dashed border-slate-900';

// Where a case's time went, a row for each step in the order it was first reached with a bar for each visit, on a clock
// that shades the weekends. In a flow that says how much of a step is work, a bar is solid for its work, done in its
// person's working hours, and pale for the rest: the waiting, and the nights and weekends its work pauses over. The table
// has a column for the work. The bars carry their words for a screen reader and a tooltip, and a button shows the same
// facts as a table. The names go beside the bars, or above them where there is no room for both. With a target (`aim`) a
// dashed line runs down the chart at it and the axis runs on to it, and the table has a line above that says it; `why` is
// what the Roles checks say about why the case goes round, under the chart.
export function Timeline({ time, aim, why }: { time: CaseTime; aim?: Aim; why?: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <h3 className={`${heading} mr-auto`}>Where the time went</h3>
        <ul className={`m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs ${muted}`}>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className={`${swatch} ${FIRST}`} />
            First time
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className={`${swatch} ${AGAIN}`} />
            Going round again
          </li>
          {time.working !== undefined && (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className={`${swatch} ${FIRST_WAIT}`} />
              Waiting, nobody busy
            </li>
          )}
          <li className="flex items-center gap-1.5">
            <span aria-hidden className={`${swatch} border border-slate-300 bg-slate-100`} />
            Weekend
          </li>
        </ul>
        <button type="button" onClick={() => setAsTable(!asTable)} className={button}>
          {asTable ? 'Show as a chart' : 'Show as a table'}
        </button>
      </div>
      {asTable ? <Facts time={time} aim={aim} /> : <Chart time={time} aim={aim} />}
      {why !== undefined && (
        <div className="grid gap-0.5">
          <h4 className="m-0 text-[13px] font-semibold">Why it keeps coming back</h4>
          <p className="m-0 text-[13px] leading-[19px]">{why}</p>
        </div>
      )}
    </section>
  );
}

function Chart({ time, aim }: { time: CaseTime; aim?: Aim }) {
  const scale = scaleOf(time.hours, aim?.hours);
  const drawn = aim && drawable(aim.hours) ? aim : undefined;
  const left = (h: number) => `${percent(h, scale.total)}%`;
  const labels = scale.ticks
    .filter(t => t.labelled)
    .map(t => <Label key={t.at} text={t.label} at={percent(t.at, scale.total)} />);
  const marks = scale.ticks.map(t => (
    <span key={t.at} className="absolute bottom-0 h-1.5 w-px bg-slate-400" style={{ left: left(t.at) }} />
  ));
  const line = drawn && <span key="aim" aria-hidden className={AIM_LINE} style={{ left: left(drawn.hours) }} />;
  // each row's track has the weekends and the labelled ticks behind its bars, so the shading runs down the chart
  const behind = [
    ...scale.weekends.map(w => (
      <span
        key={`w${w.from}`}
        className="absolute inset-y-0 bg-slate-100"
        style={{ left: left(w.from), width: `${percent(w.to - w.from, scale.total)}%` }}
      />
    )),
    ...scale.ticks
      .filter(t => t.labelled)
      .map(t => (
        <span key={`t${t.at}`} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: left(t.at) }} />
      )),
    ...(line ? [line] : []),
  ];
  const lanes = time.lanes.map(l => <Row key={l.step} lane={l} behind={behind} at={left} total={scale.total} />);
  return (
    <figure
      aria-label="Timeline of each step"
      className="grid gap-y-1 sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)] sm:gap-x-3 sm:gap-y-0"
    >
      {drawn && (
        <>
          <div aria-hidden className="hidden sm:block" />
          <div aria-hidden className="relative h-5 text-[11px] font-semibold">
            {line}
            <Label at={percent(drawn.hours, scale.total)} text={drawn.label} />
          </div>
        </>
      )}
      <div aria-hidden className="hidden sm:block" />
      <div aria-hidden className={`relative h-6 text-[11px] ${muted}`}>
        {line}
        {labels}
        {marks}
      </div>
      {lanes}
      {drawn && <figcaption className="sr-only">{drawn.label}</figcaption>}
    </figure>
  );
}

// a label starts at its tick, and ends at it near the right edge so it stays inside; a white ground keeps the target's
// line from running through the words
function Label({ text, at }: { text: string; at: number }) {
  const edge = at > 88 ? { right: `${100 - at}%`, paddingRight: 3 } : { left: `${at}%`, paddingLeft: 3 };
  return (
    <span className="absolute top-0 whitespace-nowrap bg-white" style={edge}>
      {text}
    </span>
  );
}

function Row(props: { lane: Lane; behind: ReactNode; at: (h: number) => string; total: number }) {
  const { lane, behind, at, total } = props;
  const bars = lane.bars.map(b => {
    const took = b.end - b.start;
    const waits = b.work !== undefined && b.work < took;
    const solid = b.again ? AGAIN : FIRST;
    const look = waits ? (b.again ? AGAIN_WAIT : FIRST_WAIT) : solid;
    const pieces = waits ? (b.pieces ?? []) : [];
    const work = pieces.map(([from, to]) => ({
      left: `${((from - b.start) / took) * 100}%`,
      width: `${((to - from) / took) * 100}%`,
    }));
    return (
      <span
        key={b.visit}
        role="img"
        aria-label={b.words}
        title={b.words}
        className={`absolute top-1/2 -mt-2 h-4 min-w-[3px] overflow-hidden rounded ${look}`}
        style={{ left: at(b.start), width: `${percent(took, total)}%` }}
      >
        {work.map(style => (
          <span key={style.left} className={`absolute inset-y-0 min-w-[2px] ${solid}`} style={style} />
        ))}
      </span>
    );
  });
  return (
    <>
      <div className="min-w-0 text-[13px] leading-[18px] sm:flex sm:items-center sm:border-b sm:border-slate-100 sm:py-1">
        <span>
          <span className="font-medium">{lane.name}</span> <span className={muted}>{lane.who}</span>
        </span>
      </div>
      <div className="relative min-h-6 border-b border-slate-100">
        {behind}
        {bars}
      </div>
    </>
  );
}

function Facts({ time, aim }: { time: CaseTime; aim?: Aim }) {
  const split = time.working !== undefined;
  const rows = time.facts.map((f, i) => (
    <tr key={`${i}:${f.name}`}>
      <th scope="row" className={rowHead}>
        {f.name}
      </th>
      <td className={td}>{f.who}</td>
      <td className={td}>{f.time}</td>
      <td className={`${td} whitespace-nowrap text-right`}>{f.starts}</td>
      <td className={`${td} whitespace-nowrap text-right`}>{f.finishes}</td>
      <td className={`${td} whitespace-nowrap text-right`}>{f.took}</td>
      {split && <td className={`${td} whitespace-nowrap text-right`}>{f.work}</td>}
    </tr>
  ));
  const right = `${th} text-right`;
  return (
    <>
      {aim && <p className="m-0 text-[13px]">{aim.table}</p>}
      <div className={tableBox}>
        <table className={table}>
          <caption className="sr-only">Each visit to a step, when it started and finished and how long it took</caption>
          <thead>
            <tr>
              <th scope="col" className={th}>
                Step
              </th>
              <th scope="col" className={th}>
                Who
              </th>
              <th scope="col" className={th}>
                Visit
              </th>
              <th scope="col" className={right}>
                Starts after
              </th>
              <th scope="col" className={right}>
                Finishes after
              </th>
              <th scope="col" className={right}>
                Took
              </th>
              {split && (
                <th scope="col" className={right}>
                  Of it work
                </th>
              )}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    </>
  );
}
