// Her colour as five values (myraPaint), with no app: for every colour she can wear, at both contrast targets, muted or
// not, the ink reads on her light shade and on a code chip inside it. Golden keeps its own shade at AA, and Night at AAA
// is lightened without changing its hue.
import assert from 'node:assert';
import { MYRA_VARS, myraPaint } from '../src/web/settings/myraPaint.ts';
import { MYRA_COLORS } from '../src/web/settings/settings.ts';
import { contrast, mixOklab, muteHex, oklchOf } from '../src/web/ui/color.ts';

const NEED = { aa: 4.5, aaa: 7 } as const;
const targets = ['aa', 'aaa'] as const;
const hueDegrees = (hex: string) => (oklchOf(hex)[2] * 180) / Math.PI;
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hueDegrees(a) - hueDegrees(b)) % 360;
  return Math.min(d, 360 - d);
};

for (const [name, colours] of Object.entries(MYRA_COLORS))
  for (const target of targets)
    for (const muted of [false, true]) {
      const p = myraPaint(colours, target, muted),
        where = `${name} at ${target}${muted ? ', muted' : ''}`,
        chip = mixOklab(p.light, p.onLight, 0.08);
      assert.ok(
        contrast(p.onLight, p.light) >= NEED[target],
        `${where}: ink on the shade is ${contrast(p.onLight, p.light).toFixed(2)}, needs ${NEED[target]}`,
      );
      assert.ok(
        contrast(p.onLight, chip) >= NEED[target],
        `${where}: ink on the code chip is ${contrast(p.onLight, chip).toFixed(2)}, needs ${NEED[target]}`,
      );
      assert.equal(p.onLight, '#1d1a16', `${where}: the ink is the darkest one`);
      const body = muted ? muteHex(colours.B) : colours.B;
      assert.equal(p.myra, body, `${where}: her body colour`);
      assert.equal(p.deep, muted ? muteHex(colours.D) : colours.D, `${where}: her edge colour`);
    }

assert.deepEqual(Object.keys(MYRA_VARS).sort(), ['deep', 'light', 'myra', 'onLight', 'onMyra']);

const golden = MYRA_COLORS.golden;
assert.ok(golden, 'golden exists');
assert.equal(myraPaint(golden, 'aa', false).light, golden.S, 'golden keeps its own shade at AA');

const night = MYRA_COLORS.night;
assert.ok(night, 'night exists');
const lifted = myraPaint(night, 'aaa', false).light;
assert.notEqual(lifted, night.S, 'night at AAA is lightened');
assert.ok(oklchOf(lifted)[0] > oklchOf(night.S)[0], 'and lightened, not darkened');
assert.ok(hueGap(lifted, night.S) <= 2, `night keeps its hue: ${hueGap(lifted, night.S).toFixed(2)} degrees apart`);

// the cursor's tag text: dark on a light body, white on a dark one
const goldenInk = myraPaint(golden, 'aa', false).onMyra,
  nightInk = myraPaint(night, 'aa', false).onMyra;
assert.equal(goldenInk, '#3d3640');
assert.equal(nightInk, '#ffffff');

console.log('myraPaint ok');
