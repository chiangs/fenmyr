// The release-notes link About gives the version. In Node: no window is needed to work out where it points.
import assert from 'node:assert';
import { type AppInstall, appBuildOf, releaseUrl } from '../src/shared/buildStamp.ts';

const R = 'https://github.com/chiangs/fenmyr/releases';
const stamp = { commit: 'a1b2c3d4e5f6', changes: false, builtAt: null };
const where = { platform: 'linux', arch: 'x64', electron: null, chrome: null };
const of = (version: string, over: { install?: AppInstall; changes?: boolean } = {}) =>
  releaseUrl(
    appBuildOf(
      version,
      { ...stamp, changes: over.changes ?? false },
      { ...where, install: over.install ?? 'appimage' },
    ),
  );

assert.strictEqual(of('1.1.0'), `${R}/tag/v1.1.0`, 'a released version gives its tag page');
assert.strictEqual(of('1.1.0-beta.2', { install: 'clone' }), `${R}/tag/v1.1.0-beta.2`, 'a prerelease keeps its part');
assert.strictEqual(of('1.1.0', { install: 'checkout' }), R, 'a checkout may be ahead of its tag');
assert.strictEqual(of('1.1.0', { changes: true }), R, 'a build with changes is not the tagged one');
assert.strictEqual(of('1.1.0', { install: 'web' }), `${R}/tag/v1.1.0`, 'the browser demo links to the tag');
