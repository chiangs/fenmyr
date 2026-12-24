// Only a surface that rests on the board and is lit draws the light and the shade of a raised panel (--raised-shadow), and the
// widgets resting in the window's well draw its shade alone (--rest-shadow). A popup, which opens on top of other raised
// surfaces, draws --float-shadow, a shade with no light, so it throws no halo over the panel or the card under it. This reads
// web/style.css and fails, naming the selector and the line, on a rule that gives either shadow to anything not in its table,
// so a new popup cannot take the light by accident. A chip's shadow (--raised-shadow-sm) is not the panel's
// and is left alone: a small control inside a popup keeps its own light.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

// each surface that rests on the board and is lit, by name, and the selector that names it as it is written in the stylesheet
const RESTING: Record<string, string> = {
  "Home's tiles": '.tile',
  "Myra's pill": '.m-pill',
};
// each widget that rests in the window's well and draws the shade alone (--rest-shadow), so it throws no light over the cards
// under it; the raised controls inside them keep their own
const IN_WELL: Record<string, string> = {
  'the column panels': '.box',
  'the heading over a prototype': '.top.covered',
  'the toolbar': '.tools',
  "a prototype board's widget rail": '.rail',
  'the panel a side folds as': '.fold-panel',
  Unsorted: '.tray',
  'the draw bar': '.drawbar',
  'the find bar': '.find-bar',
  'the selection bar': '.selbar',
  'the panel a selection bar of several rows is': '.sb-panel',
  'the shape picker': '.shapepick',
  'the template picker': '.tplpick',
  'the stamp picker': '.stamp-pick',
  'the stamp wheel': '.wheel-stamps',
  'the pieces picker': '.piece-pick',
  'the timer over her pill': '.timer-chip',
};

const file = path.join(import.meta.dirname, '..', 'web', 'style.css');
// comments go to spaces of the same length, so a brace in one is not read and a line number stays true
const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));

type Rule = { selector: string; body: string; line: number };
function leafRules(text: string): Rule[] {
  const out: Rule[] = [];
  const open: { prelude: string; at: number; nested: boolean }[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') {
      const top = open[open.length - 1];
      if (top) top.nested = true;
      open.push({ prelude: text.slice(from, i).trim(), at: i, nested: false });
      from = i + 1;
    } else if (ch === '}') {
      const block = open.pop();
      if (block && !block.nested)
        out.push({
          selector: block.prelude,
          body: text.slice(block.at + 1, i),
          line: text.slice(0, block.at).split('\n').length,
        });
      from = i + 1;
    } else if (ch === ';' && !open.length) from = i + 1;
  }
  return out;
}

const split = (list: string) => {
  const parts: string[] = [];
  let depth = 0,
    at = 0;
  [...list].forEach((ch, i) => {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(list.slice(at, i).trim());
      at = i + 1;
    }
  });
  parts.push(list.slice(at).trim());
  return parts.filter(Boolean);
};
const names = (selector: string, token: string) =>
  new RegExp(`${token.replace(/\./g, '\\.')}(?![\\w-])`).test(selector.replace(/\s+/g, ' '));

// which rules draw a shadow, and that each is one of the table's surfaces and every one of them still draws it
function holds(shadow: RegExp, table: Record<string, string>, what: string, instead: string) {
  const rules = leafRules(css).filter(r => shadow.test(r.body));
  assert.ok(rules.length >= Object.keys(table).length, `the stylesheet was read: ${what} are found`);
  const found = new Set<string>();
  const stray: string[] = [];
  for (const rule of rules)
    for (const selector of split(rule.selector)) {
      const kind = Object.entries(table).find(([, token]) => names(selector, token));
      if (kind) found.add(kind[0]);
      else stray.push(`web/style.css:${rule.line}: ${selector} draws ${what} and is not in its table; ${instead}`);
    }
  assert.deepStrictEqual(stray, [], `only the surfaces in its table draw ${what}`);
  const stale = Object.keys(table).filter(name => !found.has(name));
  assert.deepStrictEqual(
    stale,
    [],
    `every surface in its table still draws ${what}, so none is left from one that is gone`,
  );
}
// the panel's own shadow, and not --raised-shadow-sm
holds(
  /var\(\s*--raised-shadow(?![\w-])/,
  RESTING,
  'the lit panel shadow (--raised-shadow)',
  'a popup takes --float-shadow and --float-fill, and a widget in the well --rest-shadow (DESIGN.md, Surfaces)',
);
holds(
  /var\(\s*--rest-shadow(?![\w-])/,
  IN_WELL,
  "the well's shade (--rest-shadow)",
  'a popup takes --float-shadow and --float-fill (DESIGN.md, Surfaces)',
);

// the other way: every popup themes.css lifts what rests on it (FLOATING in tools/themes-css.ts) draws its own shade here, so a
// surface added to that list and left with a panel's light is named too
const themes = fs.readFileSync(path.join(import.meta.dirname, '..', 'web', 'themes.css'), 'utf8');
const floating =
  /@container style\(--surface-kind: raised\) \{([^{}]*)\{/
    .exec(themes)?.[1]
    ?.split(',')
    .map(x => x.trim()) ?? [];
assert.ok(floating.length > 10, 'themes.css lists the popups');
const shaded = leafRules(css).filter(r => r.body.includes('--float-shadow'));
assert.deepStrictEqual(
  floating.filter(name => !shaded.some(r => split(r.selector).some(selector => names(selector, name)))),
  [],
  'every popup in themes.css draws --float-shadow in style.css',
);

console.log('FLOAT RULES OK');
