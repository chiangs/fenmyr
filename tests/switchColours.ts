// The colours the switch is drawn from (#653): the on handle and the check on it hold their contrast in every theme and
// for any accent that derive() is given, and the off knob holds 3:1 against the panel. A plain Node test: no page is needed.
import assert from 'node:assert';
import { type Chosen, derive, NON_TEXT } from '../src/web/settings/derive.ts';
import { type Mode, type Target, THEMES } from '../src/web/settings/themes.ts';
import { contrast, mixOklab, solidOklch } from '../src/web/ui/color.ts';

// the on handle each theme was designed with. Clear is the exception: the prototype's #4b1c00 is 3.72:1 on its soft
// accent, and Clear promises AAA (4.5:1), so its handle is the nearest shade that does
const HANDLE: Record<string, string> = {
  'default-light': '#7d4100',
  'default-dark': '#7d4100',
  'midsummer-light': '#672101',
  'clear-light': '#370900',
  'polar-night-dark': '#006151',
  'lantern-dark': '#754700',
  'fog-light': '#7c4200',
  'fog-dark': '#7c4200',
  'cranberry-cream-light': '#25130f',
  'cranberry-jam-light': '#240c05',
  'cranberry-jam-dark': '#7d4100',
  'moss-dark': '#7b4300',
  'pool-dark': '#7b4300',
  'pool-light': '#00141f',
};

const OFF_NEED = 3;
// --m-tgl-off in light: 80% of --ink-soft into --surface; in dark it is --set-dark-knob, 92% of --ink into --shade
const offOf = (mode: Mode, ink: string, inkSoft: string, panel: string) =>
  mode === 'light' ? mixOklab(inkSoft, panel, 0.2) : mixOklab(ink, '#000000', 0.08);

for (const t of THEMES) {
  const k = t.tokens,
    need = NON_TEXT[t.target];
  assert.strictEqual(k.tglOnHandle, HANDLE[t.id], `${t.id}: on handle`);
  assert.ok(contrast(k.tglOnHandle, k.accentSoft) >= need, `${t.id}: handle vs soft accent is under ${need}:1`);
  assert.ok(contrast(k.tglCheck, k.tglOnHandle) >= 4.5, `${t.id}: check on handle is under 4.5:1`);
  const off = offOf(t.mode, k.ink, k.inkSoft, k.panel);
  assert.ok(contrast(off, k.panel) >= OFF_NEED, `${t.id}: off knob ${off} on the panel is under ${OFF_NEED}:1`);
  // Default is #6b6156 at 80% into its panel, #ece7e1; this also pins which side of the mix the weight is on
  if (t.id === 'default-light') assert.strictEqual(off, '#837a70', 'Default off colour');
}

// derive() with a real theme's choices, in light and in dark and at both targets, and only the accent changed
const fills = (f: string[]) =>
  Object.fromEntries(
    ['white', 'butter', 'pink', 'mint', 'sky', 'lilac', 'peach'].map((n, i) => [n, f[i] ?? '#ffffff']),
  );
const chosen: [Mode, Target, Chosen][] = [
  [
    'light',
    'aa',
    {
      bg: '#f1f4ee',
      dot: '#cfd8c8',
      panel: '#ffffff',
      surface2: '#eaf0e5',
      ink: '#24302a',
      inkSoft: '#55645b',
      accent: '#000000',
      onAccent: '#ffffff',
      focus: '#2f6fd6',
      border: '#d6ddd0',
      cardInk: '#24302a',
      fills: fills(['#ffffff', '#f6d39d', '#f9b5c7', '#a6d6a8', '#c1e3fd', '#d0c7ef', '#ecdfc8']),
    },
  ],
  [
    'light',
    'aaa',
    {
      bg: '#f3f0e9',
      dot: '#cbc2b4',
      panel: '#fbfaf6',
      surface2: '#ebe7de',
      ink: '#14110e',
      inkSoft: '#3f3831',
      accent: '#000000',
      onAccent: '#ffffff',
      focus: '#0047b3',
      border: '#6e655a',
      cardInk: '#14110e',
      fills: fills(['#ffffff', '#fdc563', '#c59099', '#87b24b', '#9cd9f5', '#c3a7d7', '#f3dec0']),
    },
  ],
  [
    'dark',
    'aa',
    {
      bg: '#0e1621',
      dot: '#23303e',
      panel: '#16202c',
      surface2: '#1f2c3a',
      ink: '#e6edf3',
      inkSoft: '#a9b6c3',
      accent: '#000000',
      onAccent: '#0e1621',
      focus: '#8ab4ff',
      border: '#2c3a4a',
      cardInk: '#eef2f6',
      fills: fills(['#2b3644', '#6b4b16', '#743f4a', '#235448', '#13568a', '#5b3f74', '#4a4034']),
    },
  ],
  [
    'dark',
    'aaa',
    {
      bg: '#141619',
      dot: '#3a3f46',
      panel: '#1e2125',
      surface2: '#2a2e33',
      ink: '#f4f2ee',
      inkSoft: '#cfcac2',
      accent: '#000000',
      onAccent: '#141619',
      focus: '#7cc0ff',
      border: '#8d939b',
      cardInk: '#101214',
      fills: fills(['#d9dde2', '#f2ce9b', '#ed8fb3', '#74b76a', '#7ec7f9', '#af9ae6', '#d2bca4']),
    },
  ],
];

let swept = 0;
for (const [mode, target, base] of chosen) {
  for (let l = 20; l <= 98; l += 2) {
    for (let hue = 0; hue < 360; hue += 15) {
      for (const chroma of [0, 0.05, 0.12, 0.2]) {
        const accent = solidOklch(l / 100, chroma, hue),
          t = derive(mode, target, { ...base, accent }),
          what = `${mode} ${target}, accent ${accent} (L ${l / 100}, C ${chroma}, H ${hue})`;
        assert.ok(
          contrast(t.tglOnHandle, t.accentSoft) >= NON_TEXT[target],
          `${what}: handle ${t.tglOnHandle} on soft accent ${t.accentSoft} is ${contrast(t.tglOnHandle, t.accentSoft).toFixed(2)}:1`,
        );
        assert.ok(
          contrast(t.tglCheck, t.tglOnHandle) >= 4.5,
          `${what}: check ${t.tglCheck} on handle ${t.tglOnHandle} is ${contrast(t.tglCheck, t.tglOnHandle).toFixed(2)}:1`,
        );
        swept++;
      }
    }
  }
}
console.log(`switch colours ok: ${THEMES.length} themes, ${swept} accents`);
