import { useLayoutEffect, useRef, useState } from 'react';
import { apart, type Line, xTicks } from './simLines.ts';
import { endsOf } from './simPlot.ts';

// The waiting lines of one column, on the height every column shares. Each line ends in a dot and its number, and the lines are
// told apart by a dash pattern too, which the legend above the columns shows, so colour is never all there is. It is drawn as
// wide as the column is.
const HEIGHT = 150;
const MARGIN = { left: 26, top: 8, bottom: 22, right: 30 };
const GAP = 14;
const NARROW = 250;

export function SimColumnChart({
  lines,
  top,
  ticks,
  title,
}: {
  lines: Line[];
  top: number;
  ticks: number[];
  title: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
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
  const [w, h] = [Math.max(0, width - MARGIN.left - MARGIN.right), HEIGHT - MARGIN.top - MARGIN.bottom];
  const x = (n: number) => MARGIN.left + (weeks === 0 ? 0 : (n / weeks) * w);
  const y = (v: number) => MARGIN.top + h - (v / top) * h;
  const labelAt = apart(
    lines.map(l => y(l.values.at(-1) ?? 0)),
    GAP,
    MARGIN.top + 6,
    MARGIN.top + h,
  );
  const grid = ticks.map(t => (
    <g key={t}>
      <line x1={MARGIN.left} x2={MARGIN.left + w} y1={y(t)} y2={y(t)} className="stroke-slate-200" />
      <text x={MARGIN.left - 5} y={y(t) + 4} textAnchor="end" className="fill-slate-600 text-[11px]">
        {t}
      </text>
    </g>
  ));
  // the labels along the bottom: the first, the middle and the last week where the chart is narrow
  const marks = w < NARROW ? [...new Set([0, Math.round(weeks / 2), weeks])] : xTicks(weeks, w);
  const along = marks.map((n, i, all) => (
    <text
      key={n}
      x={x(n)}
      y={HEIGHT - 6}
      textAnchor={i === all.length - 1 && i > 0 ? 'end' : i === 0 ? 'start' : 'middle'}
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
      strokeDasharray={l.dash}
      points={l.values.map((v, n) => `${x(n)},${y(v)}`).join(' ')}
    />
  ));
  const names = lines.map((l, i) => (
    <g key={l.person}>
      <circle cx={x(weeks)} cy={y(l.values.at(-1) ?? 0)} r={4} fill={l.colour} stroke="white" strokeWidth={1.5} />
      <text x={x(weeks) + 9} y={(labelAt[i] ?? 0) + 4} className="fill-slate-900 text-xs font-semibold">
        {l.values.at(-1) ?? 0}
      </text>
    </g>
  ));
  return (
    <div ref={box} className="min-w-0 overflow-hidden">
      {width > 0 && (
        <svg
          role="img"
          aria-label={`${title}. At the end, ${endsOf(lines)}.`}
          width={width}
          height={HEIGHT}
          className="block"
        >
          {grid}
          {along}
          {drawn}
          {names}
        </svg>
      )}
    </div>
  );
}
