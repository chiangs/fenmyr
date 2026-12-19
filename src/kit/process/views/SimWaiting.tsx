import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { warmWeeks } from '../engine/arrivals.ts';
import { button, heading, muted, rowHead, table, tableBox, td, th } from './look.ts';
import { capital, type Done, namesOf } from './simDone.ts';
import { apart, type Line, linesOf, reading, xTicks, yAxis } from './simLines.ts';

// what a screen reader gets of the drawing: where each line ends
const ending = (lines: Line[], weeks: number): string => `${reading(lines, weeks)}, the last week`;

// Waiting, week by week: a line for each person whose queue keeps growing (or the one waited for longest) from the middle run
// of the runs. The names are at the lines' ends when they fit, and in a legend when they don't, where the lines are told apart
// by a dash pattern too. The weeks the figures leave out while the queues fill are shaded. A hover and the arrow keys read
// one week, and a button shows the same numbers as a table.
export function SimWaiting({ done }: { done: Done }) {
  const lines = useMemo(() => linesOf(done), [done]);
  const warm = done.flow.volume ? warmWeeks(done.flow.volume) : 0;
  const shaded = warm === 1 ? 'The first week, shaded, is' : `The first ${warm} weeks, shaded, are`;
  const left = warm > 0 ? ` ${shaded} left out of the figures while the queues fill.` : '';
  const [asTable, setAsTable] = useState(false);
  const { many } = namesOf(done.flow);
  if (lines.length === 0) return null;
  const title = `${capital(many)} waiting, week by week`;
  return (
    <section aria-label={title} className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <h3 className={`${heading} mr-auto`}>{title}</h3>
        <button type="button" onClick={() => setAsTable(!asTable)} className={button}>
          {asTable ? 'Show as a chart' : 'Show as a table'}
        </button>
      </div>
      {asTable ? <Weeks lines={lines} title={title} /> : <Chart lines={lines} title={title} warm={warm} />}
      <p className={`m-0 text-xs ${muted}`}>
        The middle one of the {done.results.length} runs, by how long its {many} take.{left}
      </p>
    </section>
  );
}

const HEIGHT = 200;
const MARGIN = { left: 30, top: 10, bottom: 24, side: 12, names: 136 };
// the names go at the ends of the lines when every one is short and the chart is this wide, and in a legend otherwise
const NAMES_FIT = 460;
const LONGEST_NAME = 22;

function Chart({ lines, title, warm }: { lines: Line[]; title: string; warm: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [week, setWeek] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const weeks = (lines[0]?.values.length ?? 1) - 1;
  const most = lines.reduce((m, l) => Math.max(m, ...l.values), 0);
  const { top, ticks } = yAxis(most);
  const atEnds = width >= NAMES_FIT && lines.every(l => l.name.length <= LONGEST_NAME);
  const right = atEnds ? MARGIN.names : MARGIN.side;
  const [w, h] = [Math.max(0, width - MARGIN.left - right), HEIGHT - MARGIN.top - MARGIN.bottom];
  const x = (n: number) => MARGIN.left + (weeks === 0 ? 0 : (n / weeks) * w);
  const y = (v: number) => MARGIN.top + h - (v / top) * h;
  const ends = apart(
    lines.map(l => y(l.values[weeks] ?? 0)),
    15,
    MARGIN.top + 6,
    MARGIN.top + h,
  );

  const read = (n: number, byKey: boolean) => {
    const at = Math.max(0, Math.min(weeks, n));
    setWeek(at);
    if (byKey) setSaid(reading(lines, at));
  };
  const onKey = (e: KeyboardEvent) => {
    const to: Record<string, number> = {
      ArrowRight: (week ?? -1) + 1,
      ArrowLeft: (week ?? weeks + 1) - 1,
      Home: 0,
      End: weeks,
    };
    const next = to[e.key];
    if (next === undefined) return;
    e.preventDefault();
    read(next, true);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (w <= 0) return;
    read(Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - MARGIN.left) / w) * weeks), false);
  };
  const shade =
    warm > 0 && weeks > 0 ? (
      <rect x={x(0)} y={MARGIN.top} width={x(Math.min(warm, weeks)) - x(0)} height={h} className="fill-slate-100" />
    ) : null;
  const grid = ticks.map(t => (
    <g key={t}>
      <line x1={MARGIN.left} x2={MARGIN.left + w} y1={y(t)} y2={y(t)} className="stroke-slate-200" />
      <text x={MARGIN.left - 6} y={y(t) + 4} textAnchor="end" className="fill-slate-600 text-[11px]">
        {t}
      </text>
    </g>
  ));
  // the last label ends at the end of the line, so that it is not cut off
  const along = xTicks(weeks, w).map((n, i, all) => (
    <text
      key={n}
      x={x(n)}
      y={HEIGHT - 6}
      textAnchor={i === all.length - 1 && i > 0 ? 'end' : 'middle'}
      className="fill-slate-600 text-[11px]"
    >
      {i === 0 || i === all.length - 1 ? `Week ${n}` : n}
    </text>
  ));
  const drawn = lines.map(l => (
    <polyline
      key={l.person}
      fill="none"
      stroke={l.colour}
      strokeWidth={2}
      strokeLinejoin="round"
      strokeDasharray={atEnds ? undefined : l.dash}
      points={l.values.map((v, n) => `${x(n)},${y(v)}`).join(' ')}
    />
  ));
  const names = atEnds
    ? lines.map((l, i) => (
        <g key={l.person}>
          <circle cx={x(weeks)} cy={y(l.values[weeks] ?? 0)} r={4} fill={l.colour} stroke="white" strokeWidth={1.5} />
          <text x={x(weeks) + 10} y={(ends[i] ?? 0) + 4} className="fill-slate-900 text-xs font-semibold">
            {l.name} {l.values[weeks]}
          </text>
        </g>
      ))
    : [];
  const cursor =
    week === null ? null : (
      <g aria-hidden>
        <line x1={x(week)} x2={x(week)} y1={MARGIN.top} y2={MARGIN.top + h} className="stroke-slate-500" />
        {lines.map(l => (
          <circle
            key={l.person}
            cx={x(week)}
            cy={y(l.values[week] ?? 0)}
            r={4}
            fill={l.colour}
            stroke="white"
            strokeWidth={1.5}
          />
        ))}
      </g>
    );
  const legend = atEnds ? null : (
    <ul className={`m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs ${muted}`}>
      {lines.map(l => (
        <li key={l.person} className="flex items-center gap-1.5">
          <svg aria-hidden width="22" height="8">
            <line x1="0" x2="22" y1="4" y2="4" stroke={l.colour} strokeWidth="2" strokeDasharray={l.dash} />
          </svg>
          {l.name}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="grid gap-1.5">
      <div
        ref={box}
        role="application"
        aria-roledescription="chart"
        aria-label={`${title}. Use the left and right arrow keys to read one week at a time.`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a chart read one week at a time with the arrow keys is a widget of its own
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => week === null && read(weeks, false)}
        onBlur={() => setWeek(null)}
        onPointerLeave={() => setWeek(null)}
        className="min-w-0 overflow-hidden rounded outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {width > 0 && (
          <svg
            role="img"
            aria-label={ending(lines, weeks)}
            width={width}
            height={HEIGHT}
            onPointerMove={onMove}
            className="block touch-pan-y"
          >
            {shade}
            {grid}
            {along}
            {drawn}
            {names}
            {cursor}
          </svg>
        )}
      </div>
      {legend}
      <p className={`m-0 min-h-4 text-[13px] ${week === null ? muted : 'font-semibold'}`}>
        {week === null ? 'Point at the chart, or use the arrow keys, to read a week.' : reading(lines, week)}
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}

function Weeks({ lines, title }: { lines: Line[]; title: string }) {
  const weeks = lines[0]?.values.length ?? 0;
  const heads = lines.map(l => (
    <th key={l.person} scope="col" className={`${th} text-right`}>
      {l.name}
    </th>
  ));
  const rows = Array.from({ length: weeks }, (_, n) => (
    <tr key={n}>
      <th scope="row" className={rowHead}>
        Week {n}
      </th>
      {lines.map(l => (
        <td key={l.person} className={`${td} text-right`}>
          {l.values[n] ?? 0}
        </td>
      ))}
    </tr>
  ));
  return (
    <div className={tableBox}>
      <table className={table}>
        <caption className="sr-only">{title}: how many wait at the end of each week</caption>
        <thead>
          <tr>
            <th scope="col" className={th}>
              Week
            </th>
            {heads}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}
