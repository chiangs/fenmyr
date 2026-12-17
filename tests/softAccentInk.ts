// Myra's send button, as Send and as Stop, and the phone's Unsorted count are filled with the soft accent, and what is on
// them is drawn in --on-accent-soft, which reads there in every theme (#607). Polar Night's card ink is light, so the arrow
// drawn in it was 1.3:1 on the pale mint. tests/themes.ts holds the token pair to the theme's promise; this checks the page
// draws with it. In a raised look the send button is a main action, so it is the accent itself with --on-accent on it (#1041);
// the count is the soft accent in every look.
import assert from 'node:assert';
import { NON_TEXT } from '../src/web/settings/derive.ts';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { launch } from './support/launch.ts';

type Seen = {
  soft: string;
  ink: string;
  accent: string;
  onAccent: string;
  send: string;
  sendBg: string;
  stop: string;
  count: string;
  countBg: string;
};
const isSeen = (v: unknown): v is Seen =>
  typeof v === 'object' &&
  v !== null &&
  ['soft', 'ink', 'accent', 'onAccent', 'send', 'sendBg', 'stop', 'count', 'countBg'].every(
    k => typeof Reflect.get(v, k) === 'string',
  );

const LOOKS = [
  { name: 'Default dark', settings: { theme: 'dark', darkTheme: 'default' }, need: NON_TEXT.aa, raised: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, need: NON_TEXT.aa, raised: true },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, need: NON_TEXT.aaa, raised: false },
];

const hex = (rgb: string) => {
  const n = rgb.match(/[\d.]+/g)?.map(Number) ?? [];
  assert.ok(n.length >= 3, `${rgb} is a colour`);
  const c: Rgb = [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0];
  return hexOf(c);
};

for (const look of LOOKS) {
  const l = await launch({ settings: look.settings });
  try {
    const got: unknown = await l.page.evaluate(() => {
      const send = document.getElementById('mcSend'),
        stop = send?.querySelector('.ms-stop'),
        count = document.createElement('b');
      if (!send || !stop) return null;
      // the count is drawn only on a phone; a stand-in with its class reads the same rules
      count.className = 'hub-n';
      count.textContent = '3';
      document.body.append(count);
      // the stop square is drawn in currentcolor
      send.classList.add('stop');
      const body = getComputedStyle(document.body),
        seen = {
          soft: body.getPropertyValue('--accent-soft').trim(),
          ink: body.getPropertyValue('--on-accent-soft').trim(),
          accent: body.getPropertyValue('--pink-deep').trim(),
          onAccent: body.getPropertyValue('--on-accent').trim(),
          send: getComputedStyle(send).color,
          sendBg: getComputedStyle(send).backgroundColor,
          stop: getComputedStyle(stop).backgroundColor,
          count: getComputedStyle(count).color,
          countBg: getComputedStyle(count).backgroundColor,
        };
      send.classList.remove('stop');
      count.remove();
      return seen;
    });
    assert.ok(isSeen(got), `${look.name}: the send button is on the page`);
    const ink = got.ink.toLowerCase(),
      soft = got.soft.toLowerCase(),
      sendFill = look.raised ? got.accent.toLowerCase() : soft,
      sendInk = look.raised ? got.onAccent.toLowerCase() : ink;
    assert.strictEqual(
      hex(got.sendBg),
      sendFill,
      `${look.name}: the send button is the ${look.raised ? 'accent' : 'soft accent'}`,
    );
    assert.strictEqual(hex(got.countBg), soft, `${look.name}: the count is the soft accent`);
    const marks: [string, string, string, string][] = [
      ['the send arrow', got.send, sendInk, sendFill],
      ['the stop square', got.stop, sendInk, sendFill],
      ['the count', got.count, ink, soft],
    ];
    for (const [what, c, want, on] of marks) {
      assert.strictEqual(hex(c), want, `${look.name}: ${what} is ${want === ink ? '--on-accent-soft' : '--on-accent'}`);
      const ratio = contrast(hex(c), on);
      assert.ok(ratio >= look.need, `${look.name}: ${what} reads ${ratio.toFixed(2)}:1, needs ${look.need}`);
    }
    console.log(`${look.name}: ${contrast(ink, soft).toFixed(2)}:1`);
  } finally {
    await l.close();
  }
}
console.log('soft accent ink ok');
