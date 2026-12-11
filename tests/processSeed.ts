// Whether cards brought from a board read as a process, with no window: two notes joined by a wire with an arrow, or two
// notes joined by any wire that both sit in a section. Wired wireframe screens are not notes, and notes with no arrows
// and no section are only notes.
import assert from 'node:assert';
import { looksLikeProcess } from '../src/shared/processSeed.ts';
import { checks } from './support/checks.ts';

const c = checks();
const note = (id: string, x: number, y: number) => ({ id, type: 'note' as const, x, y, w: 180, h: 76 });
const screen = (id: string, x: number) => ({ id, type: 'screen' as const, x, y: 0, w: 393, h: 852 });
const lane = (id: string, x: number, y: number, w = 300, h = 300) => ({ id, type: 'section' as const, x, y, w, h });
const wire = (a: string, b: string, arrow?: true | 'both') => ({ a, b, ...(arrow ? { arrow } : {}) });

await c.check('two notes joined by a wire with an arrow are a process', () => {
  const cards = [note('a', 0, 0), note('b', 300, 0)];
  assert.ok(looksLikeProcess({ cards, wires: [wire('a', 'b', true)] }));
  assert.ok(looksLikeProcess({ cards, wires: [wire('b', 'a', true)] }), 'whichever way it points');
  assert.ok(looksLikeProcess({ cards, wires: [wire('a', 'b', 'both')] }), 'or both ways');
});

await c.check('two notes joined by a wire with no arrow and no section are not', () => {
  assert.ok(!looksLikeProcess({ cards: [note('a', 0, 0), note('b', 300, 0)], wires: [wire('a', 'b')] }));
});

await c.check('wired notes that sit in sections are a process, arrows or not', () => {
  const cards = [lane('s1', -20, -20), lane('s2', 380, -20), note('a', 0, 0), note('b', 400, 0)];
  assert.ok(looksLikeProcess({ cards, wires: [wire('a', 'b')] }), 'one in each of two sections');
  const one = [lane('s', -20, -20, 700), note('a', 0, 0), note('b', 400, 0)];
  assert.ok(looksLikeProcess({ cards: one, wires: [wire('a', 'b')] }), 'both in one section');
});

await c.check('a section with notes in it and no wires is not a process', () => {
  assert.ok(!looksLikeProcess({ cards: [lane('s', -20, -20, 700), note('a', 0, 0), note('b', 400, 0)], wires: [] }));
});

await c.check('a wire to a note outside any section does not count for the section', () => {
  const cards = [lane('s', -20, -20), note('a', 0, 0), note('b', 900, 0)];
  assert.ok(!looksLikeProcess({ cards, wires: [wire('a', 'b')] }), 'one in, one out');
});

await c.check('the middle of a note decides whether it sits in a section', () => {
  const cards = [lane('s', 0, 0, 200, 200), note('a', 10, 40), note('b', 10, 110), note('overlaps', 150, 40)];
  assert.ok(looksLikeProcess({ cards, wires: [wire('a', 'b')] }), 'two notes with their middles inside');
  assert.ok(!looksLikeProcess({ cards, wires: [wire('a', 'overlaps')] }), 'a note that only overlaps the edge');
});

await c.check('a single note, or notes with no wires, are not a process', () => {
  assert.ok(!looksLikeProcess({ cards: [note('a', 0, 0)], wires: [] }));
  assert.ok(!looksLikeProcess({ cards: [note('a', 0, 0), note('b', 300, 0)], wires: [] }));
  assert.ok(!looksLikeProcess({ cards: [], wires: [] }));
});

await c.check('a wire from a note to itself, or to a card that is not there, is not a process', () => {
  assert.ok(!looksLikeProcess({ cards: [note('a', 0, 0)], wires: [wire('a', 'a', true)] }));
  assert.ok(!looksLikeProcess({ cards: [note('a', 0, 0)], wires: [wire('a', 'gone', true)] }));
});

await c.check('wireframe screens joined by arrows are screens, not a process', () => {
  const cards = [screen('a', 0), screen('b', 433), screen('c', 866)];
  assert.ok(!looksLikeProcess({ cards, wires: [wire('a', 'b', true), wire('b', 'c', true)] }));
  assert.ok(!looksLikeProcess({ cards: [...cards, note('n', 0, 900)], wires: [wire('a', 'n', true)] }), 'or a note');
});

await c.check('a hidden note does not count', () => {
  const hidden = { ...note('b', 300, 0), hidden: true };
  assert.ok(!looksLikeProcess({ cards: [note('a', 0, 0), hidden], wires: [wire('a', 'b', true)] }));
});

c.done();
console.log('PROCESS SEED OK');
