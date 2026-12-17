// What tools/token-check.ts finds: a custom property defined and read nowhere, a var() of a name nothing defines, and a
// name built at run time that nothing allows. Plain Node: it reads text and starts no window.
import assert from 'node:assert';
import { type Allowed, type Inputs, judgeTokens } from '../tools/token-sources.ts';
import { checks } from './support/checks.ts';

const none: Allowed[] = [];
const run = (inputs: Partial<Inputs>, allowed: Allowed[] = none) =>
  judgeTokens({ styles: [], pages: [], scripts: [], tables: [], ...inputs }, allowed);
const css = (text: string) => [{ file: 'a.css', text }];
const say = (inputs: Partial<Inputs>, allowed?: Allowed[]) => run(inputs, allowed).problems.map(p => p.what);

const c = checks();

await c.check('a token defined and read is fine', () => {
  assert.deepStrictEqual(say({ styles: css('body { --a: red; }\n.x { color: var(--a); }') }), []);
});

await c.check('a token defined and read nowhere fails, with its line', () => {
  const { problems } = run({ styles: css('body {\n  --a: red;\n}') });
  assert.deepStrictEqual(
    problems.map(p => [p.file, p.line, p.what]),
    [['a.css', 2, '--a is defined and read nowhere']],
  );
});

await c.check('a token only an unread token reads is unread too, and one a live token reads is live', () => {
  assert.deepStrictEqual(say({ styles: css('body { --a: var(--b); --b: red; }') }), [
    '--a is defined and read nowhere',
    '--b is defined and read nowhere',
  ]);
  assert.deepStrictEqual(
    say({
      styles: css('body { --a: color-mix(in oklab, var(--b) 40%, transparent); --b: red; }\n.x { color: var(--a); }'),
    }),
    [],
  );
});

await c.check('a var() of a name nothing defines fails, unless it has a fallback', () => {
  assert.deepStrictEqual(say({ styles: css('.x { color: var(--nope); }') }), [
    'var(--nope) reads a token nothing defines, and has no fallback',
  ]);
  assert.deepStrictEqual(say({ styles: css('.x { color: var(--nope, red); }') }), []);
});

await c.check('a name set from script is defined, and a read in a page or a script counts', () => {
  const scripts = [{ file: 'a.ts', text: "el.style.setProperty('--w', '1px'); const c = 'var(--c)';" }];
  assert.deepStrictEqual(say({ styles: css('body { --c: red; }\n.x { width: var(--w); }'), scripts }), []);
  const pages = [{ file: 'a.html', text: '<i style="--p: 1px"></i><b style="width: var(--p)"></b>' }];
  assert.deepStrictEqual(say({ pages }), []);
  assert.deepStrictEqual(
    say({ styles: css('body { --d: red; }'), scripts: [{ file: 'b.ts', text: "x.getPropertyValue('--d')" }] }),
    [],
  );
});

await c.check('a name only a comment mentions is not read', () => {
  assert.deepStrictEqual(say({ styles: css('body { --a: red; }\n/* var(--a) */') }), [
    '--a is defined and read nowhere',
  ]);
  const scripts = [{ file: 'a.ts', text: '// var(--a)\nconst x = 1;' }];
  assert.deepStrictEqual(say({ styles: css('body { --a: red; }'), scripts }), ['--a is defined and read nowhere']);
});

await c.check('a style query reads its property, and the rules inside it are still read', () => {
  const styles = css(
    'body { --kind: raised; --a: red; }\n@container style(--kind: raised) { .x { color: var(--a); width: var(--nope); } }',
  );
  assert.deepStrictEqual(say({ styles }), ['var(--nope) reads a token nothing defines, and has no fallback']);
  assert.deepStrictEqual(say({ styles: css('body { --kind: raised; }') }), ['--kind is defined and read nowhere']);
});

await c.check('a name built at run time needs an allowance that lists its names', () => {
  const scripts = [{ file: 'a.ts', text: `const f = \`var(--card-$\{key})\`;` }];
  const styles = css('body { --card-pink: red; --card-extra: red; }');
  assert.deepStrictEqual(say({ styles, scripts }), [
    "var(--card-…) reads a name built at run time, which tools/token-check.ts can't see: add it to ALLOWED with its names and the reason",
    '--card-pink is defined and read nowhere',
    '--card-extra is defined and read nowhere',
  ]);
  const allowed = [{ prefix: '--card-', names: ['--card-pink'], reason: 'the key a board stores' }];
  assert.deepStrictEqual(say({ styles, scripts }, allowed), ['--card-extra is defined and read nowhere']);
});

await c.check('an allowance for a token nothing defines fails, and one for an unread token keeps it', () => {
  assert.deepStrictEqual(say({ styles: css('body { --a: red; }') }, [{ names: ['--a'], reason: 'kept for now' }]), []);
  assert.deepStrictEqual(say({}, [{ names: ['--gone'], reason: 'kept for now' }]), [
    'ALLOWED lists --gone, which nothing defines. Remove it',
  ]);
});

await c.check('a token a table defines is reported at the table', () => {
  const tables = [{ file: 't.ts', text: "export const T = {\n  '--a': 'var(--ink)',\n};" }];
  const { problems } = run({ styles: css('body { --a: red; }'), tables });
  assert.deepStrictEqual(
    problems.map(p => [p.file, p.line]),
    [['t.ts', 2]],
  );
});

c.done();
