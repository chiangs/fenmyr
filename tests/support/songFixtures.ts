// The saved answers of the song lookup's sources (tests/fixtures/songs): MusicBrainz, Wikidata, Wikipedia and LRCLIB, each
// trimmed to the fields the readers use. The lyrics and the Wikipedia text in them are invented, and a test that needs an
// answer the sources gave no example of makes it from a saved one with `obj` and `list`.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { isRecord } from '../../src/shared/model.ts';

export const fixture = (name: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../fixtures/songs', name), 'utf8'));

export function obj(x: unknown): Record<string, unknown> {
  assert(isRecord(x), 'an object');
  return x;
}

export function list(x: unknown): unknown[] {
  assert(Array.isArray(x), 'a list');
  return x;
}
