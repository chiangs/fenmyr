// The colours the segmented control is drawn from (#658): its unselected labels hold the theme's text contrast on the
// group's track (--surface-2), and the chosen label holds 4.5:1 on the pill (--accent-soft), in every theme and for any
// accent that derive() is given. A plain Node test: no page is needed.
import assert from 'node:assert';
import { type Chosen, derive, TEXT } from '../src/web/settings/derive.ts';
import { type Mode, type Target, THEMES } from '../src/web/settings/themes.ts';
import { contrast, solidOklch } from '../src/web/ui/color.ts';

const CHOSEN_NEED = 4.5;

for (const t of THEMES) {
  const k = t.tokens,
    need = TEXT[t.target];
  assert.ok(
    contrast(k.segInk, k.surface2) >= need,
    `${t.id}: unselected label ${k.segInk} on the track ${k.surface2} is ${contrast(k.segInk, k.surface2).toFixed(2)}:1, under ${need}:1`,
  );
  assert.ok(
    contrast(k.onAccentSoft, k.accentSoft) >= CHOSEN_NEED,
    `${t.id}: chosen label ${k.onAccentSoft} on the pill ${k.accentSoft} is under ${CHOSEN_NEED}:1`,
  );
}
// measured: Default's soft ink #796f63 is 4.34:1 on its track, so it moves to the nearest shade that reads
assert.strictEqual(
  THEMES.find(t => t.id === 'default-light')?.tokens.segInk,
  '#766c60',
  'Default light unselected label',
);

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
          contrast(t.segInk, t.surface2) >= TEXT[target],
          `${what}: label ${t.segInk} on track ${t.surface2} is ${contrast(t.segInk, t.surface2).toFixed(2)}:1`,
        );
        assert.ok(
          contrast(t.onAccentSoft, t.accentSoft) >= CHOSEN_NEED,
          `${what}: chosen label ${t.onAccentSoft} on pill ${t.accentSoft} is ${contrast(t.onAccentSoft, t.accentSoft).toFixed(2)}:1`,
        );
        swept++;
      }
    }
  }
}
console.log(`seg colours ok: ${THEMES.length} themes, ${swept} accents`);
