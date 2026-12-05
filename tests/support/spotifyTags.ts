// The tags linkPreview returned for saved Spotify pages of each kind (tests/fixtures/spotify/tags.json).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

export type Tags = Record<string, string[]>;
const isTags = (v: unknown): v is Tags =>
  typeof v === 'object' &&
  v !== null &&
  Object.values(v).every(list => Array.isArray(list) && list.every(s => typeof s === 'string'));
const pages: unknown = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, '../fixtures/spotify/tags.json'), 'utf8'),
);

/** The tags of the page saved for a track, collab (a song by five artists), album, episode, show, playlist or artist. */
export function tagsOf(kind: string): Tags {
  const tags: unknown = typeof pages === 'object' && pages !== null ? Reflect.get(pages, kind) : undefined;
  assert(isTags(tags), `the fixture has the tags of a ${kind}`);
  return tags;
}
