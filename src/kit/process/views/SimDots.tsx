import type { Hours } from '../engine/flow.ts';
import { muted } from './look.ts';
import { type Dots, layoutOf, type Scale, tallest } from './simDots.ts';
import { useWidth } from './useWidth.ts';

// Every case one by one as a strip of dots (simDots.ts), drawn as wide as its box on `scale`, as tall as the tallest stack of
// any of `strips`, the strips set side by side with it, so that they line up. When it is given `caption`, that goes under it;
// strips side by side say it once for them all instead. The line where half are done is a solid line and the target, when the
// scale reaches it, a dashed one, each named in words, so neither is told by colour. Both lines are behind the dots, which are
// edged in white so a line doesn't join them, and the line for half rises over the highest stack, so it shows where a stack is
// on it. A screen reader gets the strip in words.
export function SimDots({
  dots,
  scale,
  strips,
  caption,
}: {
  dots: Dots;
  scale: Scale;
  strips: readonly (readonly Hours[])[];
  caption?: string;
}) {
  const [box, width] = useWidth();
  const at = width > 0 ? layoutOf(dots, scale, width, tallest(strips, scale, width)) : undefined;
  if (!at) return <div ref={box} className="min-w-0 overflow-hidden" />;
  const { baseline, middle, over } = at;
  const ticks = at.ticks.map(x => (
    <line key={x} x1={x} x2={x} y1={baseline} y2={baseline + 3} className="stroke-slate-400" />
  ));
  // no two dots share a place, since a dot in the same bin as another goes on top of it
  const dotted = at.dots.map(d => (
    <circle key={`${d.x} ${d.y}`} cx={d.x} cy={d.y} r={at.r} className="fill-slate-600 stroke-white" strokeWidth={1} />
  ));
  const ends = at.ends.map(e => (
    <text key={e.text} x={e.x} y={baseline + 14} textAnchor={e.anchor} className="fill-slate-600 text-[11px]">
      {e.text}
    </text>
  ));
  return (
    <div ref={box} className="min-w-0 overflow-hidden">
      <svg role="img" aria-label={dots.words} width={width} height={at.height} className="block">
        <line x1={0} x2={width} y1={baseline} y2={baseline} className="stroke-slate-400" />
        {ticks}
        {at.target && (
          <>
            <line
              data-mark="target"
              x1={at.target.x}
              x2={at.target.x}
              y1={over - 3}
              y2={baseline}
              strokeDasharray="4 3"
              className="stroke-slate-900"
            />
            <text
              x={at.target.label.x}
              y={10}
              textAnchor={at.target.label.anchor}
              className="fill-slate-900 text-[11px] font-semibold"
            >
              {at.target.label.text}
            </text>
          </>
        )}
        <line
          data-mark="middle"
          x1={middle.x}
          x2={middle.x}
          y1={middle.top}
          y2={baseline + 4}
          strokeWidth={2}
          className="stroke-slate-900"
        />
        {dotted}
        <text
          x={middle.label.x}
          y={baseline + 14}
          textAnchor={middle.label.anchor}
          className="fill-slate-900 text-[11px] font-semibold"
        >
          {middle.label.text}
        </text>
        {ends}
      </svg>
      {caption && <span className={`block pt-0.5 text-xs ${muted}`}>{caption}</span>}
    </div>
  );
}
