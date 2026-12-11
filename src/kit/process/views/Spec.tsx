import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { specOf } from '../engine/spec.ts';
import { Markdown } from './markdown.tsx';

// The whole process written out, as the doc a person can check against what they know of it.
export function Spec({ flow, runs }: { flow: Flow; runs: Outcome[] }) {
  return (
    <article className="mx-auto w-full max-w-3xl">
      <Markdown text={specOf(flow, runs)} />
    </article>
  );
}
