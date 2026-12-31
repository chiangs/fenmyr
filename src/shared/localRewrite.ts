// What comes back when a local model rewrites some words. Small models wrap their answer, and what they wrap it in must
// not land in the person's document.

const THOUGHTS = /^\s*<(think|thinking)>[\s\S]*?(?:<\/\1>|$)/i;
// A model whose own template opens the tag sends only the end of it, on a line that ends there. In the middle of a line it is
// a word of the text's own.
const THOUGHTS_END = /^[\s\S]*?<\/think(?:ing)?>[ \t]*(?:\n|$)/i;

/** A model's answer without what it thought first. An answer cut off while it was thinking has nothing left. */
export function withoutThoughts(raw: string): string {
  if (THOUGHTS.test(raw)) return raw.replace(THOUGHTS, '');
  return /<think(?:ing)?>/i.test(raw) ? raw : raw.replace(THOUGHTS_END, '');
}

const FENCE = /^```[^\n]*\n([\s\S]*?)\n?```$/;
// the marks the prompt puts round the text, which a model can copy, one or both
const inMarks = (s: string) => s.replace(/^<<<(?!<)([\s\S]*)(?<!>)>>>$/, '$1').replace(/^<<<(?!<)|\n>>>$/g, '');
const QUOTES: readonly (readonly [string, string])[] = [
  ['"', '"'],
  ['“', '”'],
  ['„', '“'],
  ['«', '»'],
];

// A line that introduces an answer, known only as a whole: a heading or a line above a list ends in a colon too, and a
// real line taken off is worse than an introduction left in, which the person sees.
const YES = 'sure|certainly|absolutely|of course|okay|ok',
  HERE = "here(?:['’]s| is)|this is|below is|her er|här är|hier ist|hier is|voici|aquí está|aquí tienes|ecco|aqui está",
  DONE = 'rewritten|reworded|revised|edited|updated|improved|shorter|shortened|longer|simpler|clearer',
  // what may stand before the word for the answer: "the new version" is something the text can be about
  SAID = `the|your|a|an|${DONE}|den|det|en|omskrevne|omskrivna|reviderte|kortere|kortare|der|die|das|dein|deine|eine|überarbeitete|umgeschriebene|umformulierte|kürzere|gekürzte|de|het|een|herschreven|le|la|une|votre|el|una|tu|il|o|uma`,
  ANSWER =
    'text|version|rewrite|te[kx]st(?:en)?|versjon(?:en)?|versionen|fassung|texte|texto|testo|versión|versione|versie|versão',
  AFTER = 'réécrite?|reescrit[oa]|riscritt[oa]|plus courte?|más cort[oa]|più breve|mais curt[oa]';
const INTRO = `(?:(?:${YES})[,!.]*[ \\t]+)?(?:(?:${HERE})(?: (?:${SAID})){0,4} (?:${ANSWER})(?: (?:${AFTER}))?|(?:the |your )?(?:${DONE}) (?:${ANSWER})|here you go|here it is)`;
const LEAD = new RegExp(`^[*_# \\t]*(?:(?:${YES})[!.][ \\t]*\\n+)?(?:${INTRO})[*_ \\t]*:[*_ \\t]*\\n+(?=\\S)`, 'iu');
const HAS_LEAD = new RegExp(`^[*_# \\t]*(?:${INTRO})[*_ \\t]*:`, 'imu');

const inFence = (s: string) => {
  const inner = FENCE.exec(s)?.[1];
  return inner === undefined || inner.includes('```') ? s : inner;
};
// What is inside the pair of quotes round the whole, when it is one pair. In "Yes" and "no" the first mark inside closes a
// quote, where in a quote that holds another it opens one. `nested`: only when it does hold another.
function inQuotes(s: string, nested: boolean): string {
  const pair = QUOTES.find(([open, close]) => s.length > 1 && s.startsWith(open) && s.endsWith(close));
  if (!pair) return s;
  const [open, close] = pair,
    inner = s.slice(1, -1),
    at = inner.search(new RegExp(`[${open}${close}]`));
  if (at < 0) return nested ? s : inner;
  const opens =
    open === close
      ? /(?:^|[\s([])$/.test(inner.slice(0, at)) && /^[\p{L}\p{N}]/u.test(inner.slice(at + 1))
      : inner[at] === open;
  return opens ? inner : s;
}

/** The rewritten words alone: no thoughts, no line that introduces them, no code fence, no marks and no quotes round the
 *  whole. What the selected words had themselves stays, as when the person asked for a quote to be shortened. */
export function cleanRewrite(raw: string, selected = ''): string {
  const was = selected.trim(),
    marks = new Set(QUOTES.flat()),
    steps: ((s: string) => string)[] = [];
  // text about these tags can open with one
  if (!/<\/?think(?:ing)?>/i.test(was)) steps.push(withoutThoughts);
  if (!FENCE.test(was)) steps.push(inFence);
  if (!/<<<|>>>/.test(was)) steps.push(inMarks);
  // words that end in someone's speech can come back as the speech alone
  if (!marks.has(was.slice(0, 1))) steps.push(s => inQuotes(s, marks.has(was.slice(-1))));
  // after the quotes, since the first of them would go with the line
  if (!HAS_LEAD.test(was)) steps.push(s => s.replace(LEAD, ''));
  let now = raw.trim();
  // one can hold another, in any order, and each step only ever shortens it
  for (let before = ''; before !== now; ) {
    before = now;
    for (const step of steps) now = step(now).trim();
  }
  return now;
}

/** Whether the cleaned words can go in the document. `cut`: the answer stopped at its cap, so its end is missing. */
export function checkRewrite(clean: string, selected: string, cut: boolean): 'ok' | 'empty' | 'long' | 'cut' {
  if (cut) return 'cut';
  if (!clean.trim()) return 'empty';
  return clean.length > selected.length * 3 + 200 ? 'long' : 'ok';
}
