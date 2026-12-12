import assert from 'node:assert';
import type { Flow } from '../../src/kit/process/engine/flow.ts';
import { parseFlow } from '../../src/kit/process/engine/parse.ts';

/** The flow a test's raw flow.json reads as. A flow that doesn't read, or that is blank, fails the test with why. */
export function readFlow(raw: unknown): Flow {
  const p = parseFlow(raw);
  if (p.kind === 'bad') assert.fail(`the flow doesn't read:\n  ${p.errors.join('\n  ')}`);
  if (p.kind === 'empty') assert.fail('the flow is blank, with no process in it');
  return p.flow;
}
