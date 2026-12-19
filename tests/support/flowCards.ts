import fs from 'node:fs';
import type { Card, Wire } from '../../src/shared/model.ts';

// A flow of tests/fixtures/flow with the cards its parts would come from, as a builder writes them: a step or an end the
// card of its own id, which also says the step's time where the fixture has someone say it, a move the two cards its wire
// joins, and a person the card `lane-<id>`. A raw flow, as src/flow.json
// holds it, and the board that goes with it: a note for each step and end, in rows of four, and a Flow wire for each move
// (the choice its words, a dash for an optional one), so Myra can be sent a board whose cards the flow's parts name.
type Item = {
  id: string;
  name?: string;
  from?: string;
  to?: string | string[];
  choice?: string;
  optional?: boolean;
  takesSaid?: object;
};
const items = (x: unknown): Item[] => (Array.isArray(x) ? x : []);

export function flowCards(name: string) {
  const raw = JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
  const flow = {
    ...raw,
    people: items(raw.people).map(p => ({ ...p, cards: [`lane-${p.id}`] })),
    steps: items(raw.steps).map(s => ({
      ...s,
      ...(s.takesSaid ? { takesSaid: { ...s.takesSaid, cards: [s.id] } } : {}),
      cards: [s.id],
    })),
    moves: items(raw.moves).map(m => ({ ...m, cards: [m.from, ...[m.to].flat()] })),
    ends: items(raw.ends).map(e => ({ ...e, cards: [e.id] })),
  };
  const placed = [...items(raw.steps), ...items(raw.ends)];
  const cards: Card[] = placed.map((p, i) => ({
    id: p.id,
    type: 'note',
    x: (i % 4) * 300,
    y: Math.floor(i / 4) * 220,
    w: 220,
    h: 140,
    title: p.name ?? p.id,
  }));
  const wires: Wire[] = items(raw.moves).flatMap(m =>
    [m.to].flat().flatMap(to =>
      to === undefined
        ? []
        : [
            {
              id: `${m.id}:${to}`,
              a: m.from ?? '',
              b: to,
              arrow: true,
              kind: 'flow',
              ...(m.choice ? { label: m.choice } : {}),
              ...(m.optional ? { dash: true } : {}),
            },
          ],
    ),
  );
  return { flow, json: `${JSON.stringify(flow, null, 2)}\n`, cards, wires };
}
