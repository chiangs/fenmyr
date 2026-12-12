import { type ReactNode, useState } from 'react';
import { button, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { percent, scaleOf, type Tick } from './timeScale.ts';
import type { CaseTime, Lane } from './timeWords.ts';

// Blue and orange are the pair that was checked for readers who can't tell red from green, so they are written out and
// not taken from Tailwind's palette, whose blue and orange are more saturated.
const FIRST = 'bg-[#2563eb]';
const AGAIN = 'bg-[#c2410c]';

const swatch = 'inline-block h-2.5 w-3 flex-none rounded-[3px]';

// Where a case's time went, a row for each step in the order it was first reached with a bar for each visit, on a clock
// that shades the weekends. The bars carry their words for a screen reader and a tooltip, and a button shows the same
// facts as a table. The names go beside the bars, or above them where there is no room for both.
export function Timeline({ time }: { time: CaseTime }) {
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
          <li className="flex items-center gap-1.5">
            <span aria-hidden className={`${swatch} border border-slate-300 bg-slate-100`} />
            Weekend
          </li>
        </ul>
        <button type="button" onClick={() => setAsTable(!asTable)} className={button}>
          {asTable ? 'Show as a chart' : 'Show as a table'}
        </button>
      </div>
      {asTable ? <Facts time={time} /> : <Chart time={time} />}
    </section>
  );
}

function Chart({ time }: { time: CaseTime }) {
  const scale = scaleOf(time.hours);
  const left = (h: number) => `${percent(h, scale.total)}%`;
  const labels = scale.ticks
    .filter(t => t.labelled)
    .map(t => <Label key={t.at} tick={t} at={percent(t.at, scale.total)} />);
  const marks = scale.ticks.map(t => (
    <span key={t.at} className="absolute bottom-0 h-1.5 w-px bg-slate-400" style={{ left: left(t.at) }} />
  ));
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
  ];
  const lanes = time.lanes.map(l => <Row key={l.step} lane={l} behind={behind} at={left} total={scale.total} />);
  return (
    <figure
      aria-label="Timeline of each step"
      className="grid gap-y-1 sm:grid-cols-[minmax(9rem,15rem)_minmax(0,1fr)] sm:gap-x-3 sm:gap-y-0"
    >
      <div aria-hidden className="hidden sm:block" />
      <div aria-hidden className={`relative h-6 text-[11px] ${muted}`}>
        {labels}
        {marks}
      </div>
      {lanes}
    </figure>
  );
}

// a tick's label starts at its tick, and ends at it near the right edge so it stays inside
function Label({ tick, at }: { tick: Tick; at: number }) {
  const edge = at > 88 ? { right: `${100 - at}%`, paddingRight: 3 } : { left: `${at}%`, paddingLeft: 3 };
  return (
    <span className="absolute top-0 whitespace-nowrap" style={edge}>
      {tick.label}
    </span>
  );
}

function Row(props: { lane: Lane; behind: ReactNode; at: (h: number) => string; total: number }) {
  const { lane, behind, at, total } = props;
  const bars = lane.bars.map(b => (
    <span
      key={b.visit}
      role="img"
      aria-label={b.words}
      title={b.words}
      className={`absolute top-1/2 -mt-2 h-4 min-w-[3px] rounded ${b.again ? AGAIN : FIRST}`}
      style={{ left: at(b.start), width: `${percent(b.end - b.start, total)}%` }}
    />
  ));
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

function Facts({ time }: { time: CaseTime }) {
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
    </tr>
  ));
  const right = `${th} text-right`;
  return (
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
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}
