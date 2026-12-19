import type { Hours } from '../engine/flow.ts';
import { type Dots, layoutOf, type Scale, tallest } from './simDots.ts';
import { useWidth } from './useWidth.ts';

// The runs one by one as a strip of dots (simDots.ts), drawn as wide as its box on `scale`, as tall as the tallest stack of
// any of `strips`, the strips set side by side with it, so that they line up. The middle run is a solid line and the target,
// when the scale reaches it, a dashed one, each named in words, so neither is told by colour. The middle run's line is drawn
// over the dots and edged in white, so it parts the quicker runs from the slower; the dots are edged in white too, so the
// target's line behind them doesn't join them. A screen reader gets the strip in words.
export function SimDots({ dots, scale, strips }: { dots: Dots; scale: Scale; strips: readonly (readonly Hours[])[] }) {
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
        {dotted}
        <line x1={middle.x} x2={middle.x} y1={middle.top} y2={baseline + 4} strokeWidth={4} className="stroke-white" />
        <line
          data-mark="middle"
          x1={middle.x}
          x2={middle.x}
          y1={middle.top}
          y2={baseline + 4}
          strokeWidth={2}
          className="stroke-slate-900"
        />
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
    </div>
  );
}
