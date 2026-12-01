// The icon pack gives every icon a hover fill (h): the outer closed shapes of its drawing, then its tone. No app runs here.
// A ring fills as a disc, so a hole's own shape is left out; Note's and Vault note's fill covers the card rather than a
// corner, and Big title's and Link's still holds the tone that duotone shows, since their outlines have no inside to fill.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { drawnBox, outerShapes } from '../tools/icons/inside.ts';

type Pack = Record<string, { r: string; t?: string; d?: string; h?: string }>;

const script = fs.readFileSync(path.join(import.meta.dirname, '..', 'web', 'icons', 'pack.js'), 'utf8');
const sandbox: { window: { FENMYR_ICON_PACK?: unknown } } = { window: {} };
vm.runInNewContext(script, sandbox);
const loaded: unknown = sandbox.window.FENMYR_ICON_PACK;
const read = (v: unknown): Pack => {
  assert.ok(typeof v === 'object' && v !== null && 'icons' in v, 'the pack script sets FENMYR_ICON_PACK with icons');
  // the pack is data this test generated a line above, so its shape is checked by the assertions below
  return JSON.parse(JSON.stringify(v.icons));
};
const icons = read(loaded);
const icon = (name: string) => {
  const e = icons[name];
  assert.ok(e, `the pack has ${name}`);
  return e;
};
const area = (svg: string) => {
  const b = drawnBox(svg);
  assert.ok(b, 'it draws something');
  return (b[2] - b[0]) * (b[3] - b[1]);
};

// a ring: an outer square with a square hole
assert.strictEqual(
  outerShapes('<path d="M0,0H100V100H0Z M20,20H80V80H20Z"/>'),
  '<path d="M0,0L100,0L100,100L0,100Z"/>',
  'the hole in a ring is left out',
);
// after z the point is back at the start, so this relative hole lands inside the square
assert.strictEqual(
  outerShapes('<path d="M10,10h100v100h-100z m20,20h60v60h-60z"/>'),
  '<path d="M10,10L110,10L110,110L10,110Z"/>',
  'a relative m after z counts from the start of the shape before',
);
// two shapes side by side are both outer, and relative commands come out absolute
assert.strictEqual(
  outerShapes('<path d="m10,10h20v20h-20z m40,0h20v20h-20z"/>'),
  '<path d="M10,10L30,10L30,30L10,30Z"/><path d="M50,10L70,10L70,30L50,30Z"/>',
  'two apart shapes are both kept, written absolute',
);
// a curve and an arc stay what they are, as absolute commands
assert.strictEqual(
  outerShapes('<path d="M0,0c10,0,10,10,0,10a5,5,0,0,1,-5,-5z"/>'),
  '<path d="M0,0C10,0,10,10,0,10A5,5,0,0,1,-5,5Z"/>',
  'a curve and an arc are written absolute',
);

for (const tool of TOOLBAR.tools) {
  const h = icon(tool.icon).h;
  assert.ok(h?.includes('<path'), `${tool.label} (${tool.icon}) has a hover fill`);
}
assert.ok(icon('more').h, '··· has a hover fill');
// only the tools panel draws a fill, and every launch loads the pack, so no other icon carries one
const toolbar = new Set([...TOOLBAR.tools.map(t => t.icon), 'more']);
for (const [name, e] of Object.entries(icons))
  if (!toolbar.has(name)) assert.ok(!e.h, `${name} is not a tool, so it has no fill`);

for (const name of ['note', 'notebook']) {
  const e = icon(name);
  assert.ok(area(e.h ?? '') >= 0.8 * area(e.r), `${name}'s fill covers the card, not a corner`);
}

// the tone of one icon: its t, or the class t paths of its d
const tone = (e: Pack[string]) => [...`${e.t ?? ''}${e.d ?? ''}`.matchAll(/<path[^>]*class="t"[^>]*>/g)].map(m => m[0]);
for (const name of ['title', 'link']) {
  const e = icon(name);
  const paths = tone(e);
  assert.ok(paths.length > 0, `${name} has a tone`);
  for (const p of paths) {
    const d = /\sd="([^"]+)"/.exec(p)?.[1];
    assert.ok(d && e.h?.includes(`d="${d}"`), `${name}'s fill holds its tone`);
  }
}

console.log('icon fill ok');
