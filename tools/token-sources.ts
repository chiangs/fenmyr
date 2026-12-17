// Finds the custom properties (`--name`) the page defines and reads, for tools/token-check.ts. A token is defined where
// web/*.css declares it (web/themes.css, which tools/themes-css.ts writes from the tables in src/web/settings/, and the
// rules of web/style.css) and read by a `var(--name)` in a stylesheet, web/index.html or the renderer's and host's
// scripts. Two things fail: a token defined and read nowhere, and a `var()` with no fallback of a name nothing defines. A
// token that only the value of an unread token reads is unread too, so deleting one dead token doesn't leave the next one
// looking alive. A name set from script (`style.setProperty('--x', …)`, `style="--x: …"`) counts as defined; a name built
// at run time (`var(--card-${key})`) is read through an entry in `ALLOWED` in tools/token-check.ts, which lists the names
// and gives the reason.

export type Source = { file: string; text: string };
/**
 * Tokens read in a way this tool can't see, or kept on purpose, with the reason. `prefix` is the start of a name built at
 * run time (`--card-` for `var(--card-${key})`); each name it can make is listed, so a token that only shares the prefix
 * is still found.
 */
export type Allowed = { prefix?: string; names: string[]; reason: string };
export type Problem = { file: string; line: number; what: string };

type Mention = { name: string; file: string; line: number };
type Declaration = Mention & { reads: string[] };

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;
const blank = (match: string) => match.replace(/[^\n]/g, ' ');

const stripCssComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, blank);
// a comment may name a token in `var(--x)`; that is not a read. A `//` inside a string is left alone by needing a space before it.
const stripScriptComments = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[\s;{},(])\/\/[^\n]*/g, (m, lead: string) => lead + blank(m.slice(lead.length)));
const stripHtmlComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, blank);

// `@container style(--name: value)` reads a custom property too, though it is not a `var()` and not a declaration
const STYLE_QUERY = /\bstyle\(\s*(--[\w-]+)(?![\w-])[^)]*\)/g;
const READ = /var\(\s*(--[\w-]+)(?![\w-])(?!\$\{)(\s*,)?/g;
// `var(--card-${key})`: the part before the `${` is the prefix the name starts with
const TEMPLATE_READ = /var\(\s*(--[\w-]*)\$\{/g;
const PROPERTY_READ = /getPropertyValue\(\s*['"`](--[\w-]+)['"`]/g;
const QUOTED = /['"`](--[\w-]+)['"`]/g;
const INLINE = /(?<![\w-])(--[\w-]+)\s*:/g;

type Read = Mention & { fallback: boolean };

function readsIn(file: string, text: string, offset = 0, base = text): Read[] {
  const out: Read[] = [];
  for (const m of text.matchAll(READ)) {
    const at = offset + (m.index ?? 0);
    out.push({ name: m[1] ?? '', file, line: lineAt(base, at), fallback: m[2] !== undefined });
  }
  return out;
}

// every `--name: value;` in a stylesheet, with the names its value reads. The value runs to the `;` or `}` outside brackets.
function cssDeclarations(file: string, css: string): { decls: Declaration[]; rest: string } {
  const decls: Declaration[] = [];
  let rest = '';
  let last = 0;
  for (const m of css.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) {
    const from = m.index ?? 0;
    if (from < last) continue;
    let depth = 0,
      end = from + m[0].length;
    for (; end < css.length; end++) {
      const ch = css[end];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (depth <= 0 && (ch === ';' || ch === '}')) break;
    }
    const value = css.slice(from + m[0].length, end);
    decls.push({
      name: m[1] ?? '',
      file,
      line: lineAt(css, from),
      reads: readsIn(file, value).map(r => r.name),
    });
    rest += css.slice(last, from) + blank(css.slice(from, end));
    last = end;
  }
  return { decls, rest: rest + css.slice(last) };
}

export type Inputs = {
  /** web/*.css */
  styles: Source[];
  /** web/index.html */
  pages: Source[];
  /** the renderer and host scripts that read or set a token */
  scripts: Source[];
  /** the tables themes.css is written from: their keys define tokens, and what they read is already in themes.css */
  tables: Source[];
};

export function judgeTokens(
  inputs: Inputs,
  allowed: Allowed[],
): { problems: Problem[]; defined: number; read: number } {
  const decls: Declaration[] = [];
  const roots: Read[] = [];
  const set = new Set<string>();
  const prefixes: Mention[] = [];

  for (const { file, text } of inputs.styles) {
    const all = stripCssComments(text);
    for (const m of all.matchAll(STYLE_QUERY))
      roots.push({ name: m[1] ?? '', file, line: lineAt(all, m.index ?? 0), fallback: true });
    // the query's `--name: value` is not a declaration, so it is blanked before the declarations are read
    const css = all.replace(STYLE_QUERY, blank);
    const { decls: found, rest } = cssDeclarations(file, css);
    decls.push(...found);
    roots.push(...readsIn(file, rest));
  }
  for (const { file, text } of [...inputs.pages, ...inputs.scripts]) {
    const code = file.endsWith('.html') ? stripHtmlComments(text) : stripScriptComments(text);
    roots.push(...readsIn(file, code));
    for (const m of code.matchAll(PROPERTY_READ))
      roots.push({ name: m[1] ?? '', file, line: lineAt(code, m.index ?? 0), fallback: true });
    for (const m of code.matchAll(TEMPLATE_READ))
      prefixes.push({ name: m[1] ?? '', file, line: lineAt(code, m.index ?? 0) });
    for (const m of code.matchAll(INLINE)) set.add(m[1] ?? '');
  }
  for (const { text } of [...inputs.scripts, ...inputs.tables]) {
    const code = stripScriptComments(text);
    for (const m of code.matchAll(QUOTED)) set.add(m[1] ?? '');
  }
  for (const d of decls) set.add(d.name);

  const problems: Problem[] = [];
  for (const r of roots)
    if (!r.fallback && !set.has(r.name))
      problems.push({
        file: r.file,
        line: r.line,
        what: `var(${r.name}) reads a token nothing defines, and has no fallback`,
      });
  for (const p of prefixes)
    if (!allowed.some(a => a.prefix === p.name))
      problems.push({
        file: p.file,
        line: p.line,
        what: `var(${p.name}…) reads a name built at run time, which tools/token-check.ts can't see: add it to ALLOWED with its names and the reason`,
      });

  // live: read outside a custom property's value, or by the value of a live one
  const live = new Set(roots.map(r => r.name));
  for (const a of allowed) for (const n of a.names) live.add(n);
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of decls)
      if (live.has(d.name))
        for (const n of d.reads)
          if (n !== d.name && !live.has(n)) {
            live.add(n);
            grew = true;
          }
  }

  const where = new Map<string, Mention>();
  for (const d of decls) if (!where.has(d.name)) where.set(d.name, d);
  const defined = [...where.keys()];
  for (const name of defined)
    if (!live.has(name)) {
      const d = where.get(name);
      if (!d) continue;
      const table = inputs.tables.find(t => t.text.includes(`'${name}'`));
      const line = table ? lineAt(table.text, table.text.indexOf(`'${name}'`)) : d.line;
      problems.push({ file: table?.file ?? d.file, line, what: `${name} is defined and read nowhere` });
    }
  for (const a of allowed)
    for (const n of a.names)
      if (!where.has(n))
        problems.push({
          file: 'tools/token-check.ts',
          line: 0,
          what: `ALLOWED lists ${n}, which nothing defines. Remove it`,
        });

  return { problems, defined: defined.length, read: defined.filter(n => live.has(n)).length };
}
