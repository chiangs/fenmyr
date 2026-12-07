// Two apps running at once each keep to a temporary folder of their own: both open the same prototype's preview with
// different pages, and each finds only its own; one asks Myra something with a file, and the other has no folder for it.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';

// a stand-in for the program that opens the preview in a browser, so none opens
const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-own-tmp-'));
fs.writeFileSync(path.join(bin, 'xdg-open'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
const env = { PATH: `${bin}:${process.env.PATH ?? ''}` };

const [a, b] = await Promise.all([launch({ claude: true, env }), launch({ claude: true, env })]);
try {
  const open = (l: typeof a, html: string) =>
    l.page.evaluate(h => Fenmyr.previewOpen({ html: h, name: 'Checkout' }).catch(() => false), html);
  await Promise.all([open(a, '<p>from a</p>'), open(b, '<p>from b</p>')]);
  const seen = (data: string) => fs.readFileSync(path.join(data, 'tmp', 'fenmyr-preview', 'checkout.html'), 'utf8');
  assert.equal(seen(a.data), '<p>from a</p>', 'the first app sees its own preview');
  assert.equal(seen(b.data), '<p>from b</p>', 'the second app sees its own');

  await a.page.evaluate(() =>
    Fenmyr.ask('what is in this?', {}, false, {
      mobbin: false,
      higgs: false,
      files: [{ name: 'note.md', data: `data:text/markdown;base64,${btoa('hello')}` }],
    }).catch(() => ''),
  );
  const asked = (data: string) => fs.readdirSync(path.join(data, 'tmp')).filter(f => f.startsWith('fenmyr-ask-'));
  assert.equal(asked(a.data).length, 1, 'the question wrote its files under the first app');
  assert.deepEqual(asked(b.data), [], 'and nothing under the second');
} finally {
  await Promise.all([a.close(), b.close()]);
  fs.rmSync(bin, { recursive: true, force: true });
}
