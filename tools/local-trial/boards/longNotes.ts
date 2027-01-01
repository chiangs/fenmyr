import fs from 'node:fs';
import path from 'node:path';
import { notes, type Said, stored } from '../lay.ts';

const B = 'long-notes';

// the notes are in a file of their own, each under a line with its key and its title
const text = fs.readFileSync(path.join(import.meta.dirname, 'long-notes.md'), 'utf8').replace(/\r/g, '');
const SAID = text.split(/^# /m).flatMap((part): Said[] => {
  const [, key, title, body] = /^(\S+) \| (.+)\n([\s\S]+)$/.exec(part) ?? [];
  return key && title && body ? [[key, title, body.trim()]] : [];
});

/** The long notes, by key, and what each is about, which its key begins with. */
export const LONG_NOTES = Object.fromEntries(SAID.map(([key]) => [key, key.split('-')[0] ?? '']));

export const longNotes = stored(B, 'The house this year', notes(B, SAID, { x: 0, y: 0 }, 5));
