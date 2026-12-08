import assert from 'node:assert';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { isRecord } from '../../src/shared/model.ts';
import { textIfThere } from './fileText.ts';

export type LogLine = Record<string, unknown>;

/** The lines of a launched app's host log (logs/fenmyr.log under its data folder), oldest first. A line the host is
 *  writing at this moment is left out. */
export function readLog(data: string): LogLine[] {
  const text = textIfThere(path.join(data, 'fenmyr', 'logs', 'fenmyr.log')) ?? '';
  const lines: LogLine[] = [];
  for (const row of text.split('\n')) {
    try {
      const line: unknown = JSON.parse(row);
      if (isRecord(line)) lines.push(line);
    } catch {}
  }
  return lines;
}

/** Waits until `ready` says so, and fails by name when it never does. */
export async function until(what: string | (() => string), ready: () => boolean | Promise<boolean>) {
  for (const end = Date.now() + 20000; Date.now() < end; await pause(25)) if (await ready()) return;
  assert.fail(`never happened: ${typeof what === 'string' ? what : what()}`);
}

/** The first line `found` accepts, once the host has written it (a call is answered a moment before its line is). */
export async function untilLine(data: string, what: string, found: (line: LogLine) => boolean): Promise<LogLine> {
  await until(
    () => `in the log: ${what}\n${JSON.stringify(readLog(data), null, 1)}`,
    () => readLog(data).some(found),
  );
  return readLog(data).find(found) ?? {};
}
