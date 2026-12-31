// A local model's rewrite loses what it wrapped round the answer, keeps what is part of the words, and is refused when
// it is cut off, empty or far longer than the selection.
import assert from 'node:assert';
import { checkRewrite, cleanRewrite } from '../src/shared/localRewrite.ts';
import { checks } from './support/checks.ts';

const BODY = 'The meeting moves to Friday.';
const WRAPS: Record<string, (s: string) => string> = {
  think: s => `<think>\nThey want it shorter.\n</think>\n\n${s}`,
  fence: s => `\`\`\`\n${s}\n\`\`\``,
  quotes: s => `"${s}"`,
  marks: s => `<<<\n${s}\n>>>`,
  intro: s => `Here is the rewritten text:\n\n${s}`,
};

// every input the checks below clean, so cleaning twice can be tried on all of them
const seen: [string, string][] = [];
const clean = (raw: string, selected = '') => {
  seen.push([raw, selected]);
  return cleanRewrite(raw, selected);
};
// all the wrong ones at once, so one nesting that fails doesn't hide the rest
const cleans = (cases: [raw: string, want: string, selected?: string][]) => {
  const wrong = cases.flatMap(([raw, want, selected]) => {
    const got = clean(raw, selected);
    return got === want ? [] : [`${JSON.stringify(raw)} gave ${JSON.stringify(got)}, not ${JSON.stringify(want)}`];
  });
  assert.deepStrictEqual(wrong, []);
};
const kept = (...texts: string[]) => cleans(texts.map(t => [t, t]));

const c = checks();
await c.check('a clean answer comes back as it is, but for space at its ends', () => {
  kept(BODY);
  cleans([[`  \n${BODY}\n\n `, BODY]]);
});
await c.check('thinking at the start is taken off', () => {
  cleans([
    [`<think>Shorter.</think>${BODY}`, BODY],
    [`<thinking>\nShorter.\n</thinking>\n${BODY}`, BODY],
    [`Shorter, they said.\n</think>\n\n${BODY}`, BODY],
    [`Shorter, they said.\n</thinking>\n\n${BODY}`, BODY],
    ['<think>Shorter, so I will', ''],
    ['<thinking>\nShorter, so I will', ''],
  ]);
});
await c.check('a code fence round the whole answer is taken off', () => {
  cleans([
    [`\`\`\`\n${BODY}\n\`\`\``, BODY],
    [`\`\`\`text\n${BODY}\n\`\`\``, BODY],
    [`\`\`\`markdown\n${BODY}\n\`\`\``, BODY],
  ]);
});
await c.check('one pair of quotes round the whole answer is taken off', () => {
  cleans([`"${BODY}"`, `“${BODY}”`, `„${BODY}“`, `«${BODY}»`].map(raw => [raw, BODY]));
});
await c.check('a first line that introduces the answer is taken off', () => {
  const lines = [
    'Here is the rewritten text:',
    "Sure, here's a shorter version:",
    'Sure, here’s a shorter version:',
    'Rewritten text:',
    '**Rewritten text:**',
    '**Rewritten text**:',
    'Shorter version:',
    'This is the rewritten text:',
    'Below is the revised version:',
    "Absolutely! Here's the text:",
    'Certainly, here you go:',
    'Here you go:',
    'Sure!\n\nHere’s the rewritten text:',
    'Your updated text:',
    'Okay, here it is:',
    'Her er den omskrevne teksten:',
    'Hier ist die überarbeitete Fassung:',
    'Voici le texte réécrit :',
  ];
  cleans(lines.flatMap(line => ['\n', '\n\n'].map((gap): [string, string] => [`${line}${gap}${BODY}`, BODY])));
});
await c.check('an introducing line goes when the selection has a line that ends in a colon too', () => {
  const list = 'Shopping:\n- milk';
  cleans([
    [`Here is the rewritten text:\n\n${list}`, list, 'Shopping:\n- milk\n- milk again'],
    [`Here is the rewritten text:\n\n${list}`, list, 'The text on shopping:\n- milk'],
  ]);
});
await c.check('two or three wrappings together are all taken off, in any order', () => {
  const names = Object.keys(WRAPS);
  const orders = names.flatMap(a =>
    names.filter(b => b !== a).flatMap(b => [[a, b], ...names.filter(d => d !== a && d !== b).map(d => [a, b, d])]),
  );
  // the first name is the outermost
  cleans(orders.map(order => [order.reduceRight((s, n) => WRAPS[n]?.(s) ?? s, BODY), BODY]));
});
await c.check('quotes that are part of the words stay', () => {
  cleans([['"She said "hello" to me."', 'She said "hello" to me.']]);
  kept('"Yes", "no"', '« Oui » et « non »');
  kept('She said "hello" to me.', 'She said "hello"', '"Yes" and "no"', '“Yes” and “no”', '«Oui» et «non»');
});
await c.check('a first line that only heads what follows stays', () => {
  kept('Shopping:\n- milk\n- eggs', 'Opening hours:\nMonday to Friday', 'Things to bring:\n\n1. A tent\n2. A torch');
});
await c.check('a line above a list stays when the model wrote it to say what the list is', () => {
  const list = 'Here are the things to bring:\n- a tent\n- a torch';
  cleans([
    [list, list, 'Bring a tent and a torch.'],
    ['Here is the plan:\n- rest', 'Here is the plan:\n- rest', 'Read this.\nhere is the plan: rest'],
    ['Changes in this version:\n- glass', 'Changes in this version:\n- glass', 'In this version we changed the glass.'],
    ['The conversion:\n- 1 in is 25 mm', 'The conversion:\n- 1 in is 25 mm', 'An inch is 25 mm.'],
  ]);
});
await c.check('a heading or a line that only looks like an introduction stays', () => {
  const lines = [
    'Zusammenfassung:',
    'Die Verfassung sagt:',
    'Version history:',
    'Revised dates:',
    'Absolutely no:',
    'Sure signs of spring:',
    'OK to bring:',
    'Of course, there are rules:',
    'Okay, so three things matter most:',
    'Here is the text for the poster:',
    'This is what we need:',
    'Text:',
    'OK:',
    'This is not the final version:',
    'Here is my favourite text:',
    'This is the new version:',
    'Hier ist die neue Fassung:',
    'Voici la nouvelle version :',
    'Her er den nye versjonen:',
    'Konvertierung der Texte:',
  ];
  kept(...lines.map(line => `${line}\n- one\n- two`));
});
await c.check('an introduction goes, whatever words the selection has in common with it', () => {
  cleans([
    [`Sure, here it is:\n${BODY}`, BODY, 'We measure the context of each conversion.'],
    [`Here is the text:\n${BODY}`, BODY, 'The context and the text.'],
    [`Shorter version:\n${BODY}`, BODY, 'This version is long.'],
  ]);
});
await c.check('an introduction that the selection has itself stays', () => {
  const line = 'Here is the text:\n- one';
  cleans([
    [line, line, 'Here is the text:\n- one\n- two'],
    [line, line, 'Read this.\nHere is the text: one and two'],
  ]);
});
await c.check('the prompt’s marks go, one or both, and marks of a merge stay', () => {
  cleans([
    [`${BODY}\n>>>`, BODY],
    [`<<<\n${BODY}`, BODY],
    [`<<<${BODY}>>>`, BODY],
  ]);
  kept('Press Next >>>');
  // a long run of blank lines takes no longer than any other text
  const from = performance.now();
  cleanRewrite(`a${'\n'.repeat(100_000)}b`);
  assert.ok(performance.now() - from < 1_000, 'slow on blank lines');
  kept('<<<<<<< HEAD\none\n>>>>>>> main', 'a\n>>>>');
});
await c.check('of quotes, only a pair round the whole goes', () => {
  kept('" Oui ", dit-il, " je viens. "');
  kept('« Oui », dit-il, « je viens. »', '« Oui », « non »', '„Ja“, sagte er, „ich komme.“');
  cleans([
    ['"She said, "Let’s go.""', 'She said, "Let’s go."', 'She said, "Let’s go."'],
    ['"Let’s go."', '"Let’s go."', 'She said, "Let’s go now."'],
    ['« Elle dit « oui » »', 'Elle dit « oui »', 'Elle a dit oui.'],
  ]);
});
await c.check('thinking tags the selection has stay', () => {
  cleans([
    [
      'End it with </think>\nThen answer.',
      'End it with </think>\nThen answer.',
      'End the block with </think>\nThen write.',
    ],
    [
      '<think> and </think> mark it.',
      '<think> and </think> mark it.',
      'The reasoning is between <think> and </think>.',
    ],
  ]);
});
await c.check('a thinking tag mentioned in the text, two fences and several paragraphs stay', () => {
  kept(
    'Wrap the reasoning in <think> and </think> tags.',
    'The <thinking> tag is shown to nobody.',
    '```\none\n```\nand then\n```\ntwo\n```',
    'First paragraph.\n\nSecond paragraph.\n\n- a\n- b',
  );
});
await c.check('a closing tag mentioned in the middle of the text loses no words', () => {
  kept('Close it with </think> before the answer.');
});
await c.check('what the selected words had themselves stays', () => {
  cleans([
    ['"We are open."', '"We are open."', '"We are open for business."'],
    ['“We are open.”', '“We are open.”', '“We are open for business.”'],
    ['"We are open."', '"We are open."', '"We are open," he said.'],
    ['<<<\nrun\n>>>', '<<<\nrun\n>>>', '<<<\nrun it\n>>>'],
    ['```\nrun it\n```', '```\nrun it\n```', '```\nrun it now\n```'],
    ['Here is the plan:\nRest.', 'Here is the plan:\nRest.', 'Here is the old plan:\nWork.'],
    // and what the model put round that still comes off
    ['<think>Hm.</think>\n"We are open."', '"We are open."', '"We are open for business."'],
    ['Here is the rewritten text:\n"We are open."', '"We are open."', '"We are open for business."'],
  ]);
});
await c.check('cleaning twice gives what cleaning once gives', () => {
  for (const [raw, selected] of seen) {
    const once = cleanRewrite(raw, selected);
    assert.strictEqual(cleanRewrite(once, selected), once, JSON.stringify(raw));
  }
});
await c.check('a cut answer is refused, whatever it holds', () => {
  for (const text of [BODY, '', '   ', 'x'.repeat(5_000)])
    assert.strictEqual(checkRewrite(text, 'words', true), 'cut', JSON.stringify(text.slice(0, 20)));
});
await c.check('an answer of nothing is empty', () => {
  for (const text of ['', '   ', ' \n\t ']) assert.strictEqual(checkRewrite(text, 'words', false), 'empty');
});
await c.check('over three times the selection and 200 characters is too long', () => {
  for (const selected of ['', 'words', 'x'.repeat(1_000)]) {
    const most = selected.length * 3 + 200;
    assert.strictEqual(checkRewrite('y'.repeat(most), selected, false), 'ok', `${most}`);
    assert.strictEqual(checkRewrite('y'.repeat(most + 1), selected, false), 'long', `${most + 1}`);
  }
  assert.strictEqual(checkRewrite(BODY, BODY, false), 'ok');
});
c.done();
console.log('LOCAL REWRITE OK');
