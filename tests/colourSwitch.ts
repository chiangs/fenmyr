// Fenmyr under Hyprland turns off Electron's Wayland colour management, so fullscreen doesn't switch the monitor to HDR
// (#1364). Which desktops get it and what a person's own switches come to are worked out with no app; then the app starts
// with switches of a person's, and holds them and this one.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { disableFeatures, HDR_FEATURE } from '../src/host/colourSwitch.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const root = path.resolve(import.meta.dirname, '..');
const HYPRLAND = { HYPRLAND_INSTANCE_SIGNATURE: 'abc_1_2' };
const c = checks();
const value = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv, switches: Record<string, string> = {}) =>
  disableFeatures(platform, env, name => switches[name] ?? '');

await c.check('on Hyprland it is turned off, by either sign of it', () => {
  assert.strictEqual(value('linux', HYPRLAND), HDR_FEATURE);
  assert.strictEqual(value('linux', { XDG_CURRENT_DESKTOP: 'Hyprland' }), HDR_FEATURE);
  assert.strictEqual(value('linux', { XDG_CURRENT_DESKTOP: 'wlroots:hyprland' }), HDR_FEATURE, 'one of a list');
});
await c.check('anywhere else nothing changes', () => {
  assert.strictEqual(value('linux', { XDG_CURRENT_DESKTOP: 'KDE' }), null);
  assert.strictEqual(value('linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }), null);
  assert.strictEqual(value('linux', {}), null);
  assert.strictEqual(value('darwin', HYPRLAND), null);
  assert.strictEqual(value('win32', HYPRLAND), null);
});
await c.check('what a person turned off stays off', () => {
  assert.strictEqual(value('linux', HYPRLAND, { 'disable-features': 'A,B' }), `A,B,${HDR_FEATURE}`);
  assert.strictEqual(value('linux', HYPRLAND, { 'disable-features': `A,${HDR_FEATURE}` }), null, 'off already');
  assert.strictEqual(
    value('linux', HYPRLAND, { 'disable-features': `${HDR_FEATURE}More` }),
    `${HDR_FEATURE}More,${HDR_FEATURE}`,
  );
});
await c.check('a person can keep it on', () => {
  assert.strictEqual(value('linux', HYPRLAND, { 'enable-features': HDR_FEATURE }), null);
  assert.strictEqual(value('linux', HYPRLAND, { 'enable-features': `A, ${HDR_FEATURE}` }), null);
  assert.strictEqual(
    value('linux', HYPRLAND, { 'enable-features': 'A' }),
    HDR_FEATURE,
    'another feature is no wish for it',
  );
});

if (process.platform === 'linux')
  await c.check('this Electron still has the feature', () => {
    const program = fs.readFileSync(path.join(root, 'node_modules/electron/dist/electron'));
    assert.ok(
      program.includes(HDR_FEATURE),
      `Electron renamed or removed ${HDR_FEATURE}, so fullscreen on Hyprland may switch the monitor to HDR again: see #1364`,
    );
  });
await c.check('the switch is set as the app starts, since Electron reads it only until it is ready', () => {
  const main = fs.readFileSync(path.join(root, 'src/host/main.ts'), 'utf8'),
    set = main.indexOf("appendSwitch('disable-features'"),
    ready = main.indexOf('whenReady(');
  assert.ok(set > 0 && ready > set, `set at ${set}, ready at ${ready}`);
});
if (process.platform === 'linux')
  await c.check('the app starts with the switches it was given and this one', async () => {
    // Playwright starts Electron with a list of its own, which stands in for a person's
    const l = await launch({ env: HYPRLAND });
    const off = await l.app
      .evaluate(({ app }) => app.commandLine.getSwitchValue('disable-features').split(','))
      .finally(() => l.close());
    assert.ok(off.length > 1, 'the list it was given is kept');
    assert.strictEqual(off.at(-1), HDR_FEATURE);
  });
c.done();
console.log('COLOUR SWITCH OK');
