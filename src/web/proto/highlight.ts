import type Prism from 'prismjs';
import { esc } from '../ui/dom.ts';

// The code pane's colours: a prototype's file as highlighted markup, by its extension. A file Prism has no grammar
// for, or one too big to colour quickly, shows as plain text.
const LANGS: Record<string, string> = {
  tsx: 'tsx',
  ts: 'typescript',
  jsx: 'jsx',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  css: 'css',
  html: 'markup',
  svg: 'markup',
  json: 'json',
};
const MAX_CHARS = 200_000;

let prism: Promise<typeof Prism> | null = null;

// Prism and its grammars load the first time the code pane colours a file, so start-up doesn't carry them. Prism
// highlights every element with a language- class on the page as soon as it loads, unless told first that it's driven
// by hand. tsx builds on jsx and typescript, so they load in order.
function loadPrism() {
  prism ??= (async () => {
    Reflect.set(window, 'Prism', { manual: true, disableWorkerMessageHandler: true });
    const { default: loaded } = await import('prismjs');
    await import('prismjs/components/prism-jsx.js');
    await import('prismjs/components/prism-typescript.js');
    await import('prismjs/components/prism-tsx.js');
    await import('prismjs/components/prism-json.js');
    return loaded;
  })();
  return prism;
}

export async function highlighted(file: string, text: string) {
  const lang = LANGS[file.split('.').pop() ?? ''] ?? '';
  if (!lang || text.length > MAX_CHARS) return esc(text);
  const p = await loadPrism(),
    grammar = p.languages[lang];
  return grammar ? p.highlight(text, grammar, lang) : esc(text);
}
