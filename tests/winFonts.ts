// The Windows font list, read from what PowerShell writes. tools/windows-check.ts asks a real Windows for it.
import assert from 'node:assert';
import { answeredFonts, FONT_ARGS, parseWinFonts, powershell } from '../src/host/winFonts.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('families as Windows lists them, spaces and all', () => {
  const recorded = 'Arial\r\nSegoe UI Variable Display\r\nTimes New Roman\r\nSitka Text\r\n';
  assert.deepStrictEqual(parseWinFonts(recorded), [
    'Arial',
    'Segoe UI Variable Display',
    'Times New Roman',
    'Sitka Text',
  ]);
});

await c.check('names in other scripts, read from UTF-8 bytes', () => {
  const bytes = Buffer.from('ＭＳ ゴシック\r\n微软雅黑\r\n맑은 고딕\r\nŌgaki Ü', 'utf8');
  assert.deepStrictEqual(parseWinFonts(bytes.toString('utf8')), ['ＭＳ ゴシック', '微软雅黑', '맑은 고딕', 'Ōgaki Ü']);
});

await c.check('a source that is a path and a name gives the name', () => {
  const out = 'file:///C:/Users/Ana/Fonts/#Brand Sans\r\nC:\\Fonts\\brand.ttf#Brand Serif\r\n./#Brand Mono\r\n#Brand';
  assert.deepStrictEqual(parseWinFonts(out), ['Brand Sans', 'Brand Serif', 'Brand Mono', 'Brand']);
  assert.deepStrictEqual(
    parseWinFonts('Music %231\r\nPure 100%25\r\nBlack,, White\r\nOdd %2523'),
    ['Music #1', 'Pure 100%', 'Black, White', 'Odd %23'],
    'a #, a % and a comma of its own are as the font has them',
  );
});

await c.check('the four made-up families and empty lines are left out', () => {
  const out =
    'Global User Interface\r\nGlobal Monospace\r\n\r\nGlobal Sans Serif\r\nGlobal Serif\r\nGlobal Village\r\n';
  assert.deepStrictEqual(parseWinFonts(out), ['Global Village']);
  assert.deepStrictEqual(parseWinFonts(''), []);
});

await c.check('a failure and an empty answer are no answer, so the next ask tries again', () => {
  const out = Buffer.from('Arial\r\n');
  assert.deepStrictEqual(answeredFonts({ code: 0, out }), ['Arial']);
  assert.strictEqual(answeredFonts({ code: 1, out }), null);
  assert.strictEqual(answeredFonts({ code: 0, out: Buffer.alloc(0) }), null);
});

await c.check('PowerShell is started by its full path, with no profile', () => {
  assert.match(powershell(), /^[A-Z]:\\.+\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe$/i);
  assert.deepStrictEqual(FONT_ARGS.slice(0, 2), ['-NoProfile', '-NonInteractive']);
  assert.ok(FONT_ARGS[3]?.startsWith('$env:PSModulePath = $PSHOME + '), 'it loads only its own modules');
  // Node escapes a double quote on Windows and PowerShell reads that escape its own way, so the script has none
  assert.ok(!FONT_ARGS.join(' ').includes('"'), 'the script has no double quote');
});

c.done();
