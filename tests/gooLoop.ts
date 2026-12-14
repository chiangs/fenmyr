// Myra is drawn only when she changes: a canvas that isn't shown is never drawn and is drawn the moment it is shown, a
// Calm Myra is drawn again once something about her changes (and when Calm, Reduce Motion or her colours change, in the
// chat's header and wherever else she is), and the states the loop counts as still really don't move between blinks.
// Draws are counted on clearRect, which every frame of hers starts with.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const l = await launch();
const { page, app } = l;
const c = checks({ progress: true });
const { check } = c;

// in the page: how often each canvas was cleared, how many of its pixels are drawn, and Myras of the test's own
await page.evaluate(() => {
  const counts = new Map<string, number>();
  const proto = CanvasRenderingContext2D.prototype,
    clear = proto.clearRect;
  proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    counts.set(this.canvas.id, (counts.get(this.canvas.id) ?? 0) + 1);
    return clear.call(this, x, y, w, h);
  };
  const canvasOf = (id: string) => {
    const c = document.getElementById(id);
    if (!(c instanceof HTMLCanvasElement)) throw new Error(`no canvas #${id}`);
    const g = c.getContext('2d');
    if (!g) throw new Error(`no 2D canvas for #${id}`);
    return { c, g };
  };
  Reflect.set(window, 'gooDraws', (id: string) => counts.get(id) ?? 0);
  Reflect.set(window, 'gooInk', (id: string) => {
    const { c, g } = canvasOf(id);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });
  Reflect.set(window, 'gooHash', (id: string) => {
    const { c, g } = canvasOf(id);
    let h = 0;
    for (const v of g.getImageData(0, 0, c.width, c.height).data) h = (Math.imul(h, 31) + v) | 0;
    return h;
  });
  Reflect.set(window, 'gooWipe', (id: string) => {
    const { c, g } = canvasOf(id);
    g.clearRect(0, 0, c.width, c.height);
  });
  Reflect.set(window, 'gooMine', new Map<string, ReturnType<typeof window.Goo>>());
});

const draws = (id: string) => page.evaluate(id => Number(Reflect.get(window, 'gooDraws')(id)), id);
const ink = (id: string) => page.evaluate(id => Number(Reflect.get(window, 'gooInk')(id)), id);
const hash = (id: string) => page.evaluate(id => Number(Reflect.get(window, 'gooHash')(id)), id);
const wipe = (ids: string[]) =>
  page.evaluate(ids => {
    for (const id of ids) Reflect.get(window, 'gooWipe')(id);
  }, ids);
const frames = (n: number) =>
  page.evaluate(
    n =>
      new Promise<void>(done => {
        let k = 0;
        const tick = () => (++k >= n ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    n,
  );
// her canvas has pixels again after being blank, whatever drew them
const drawnAgain = async (id: string, what: string) => {
  const back = await page
    .waitForFunction(id => Number(Reflect.get(window, 'gooInk')(id)) > 0, id, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  assert.ok(back, `${what}: she is drawn once her canvas is shown`);
};
// no draw for `n` frames running
const rests = (id: string, n = 8) =>
  page.evaluate(
    async ({ id, n }) => {
      const count = Reflect.get(window, 'gooDraws');
      const frame = () => new Promise<void>(done => requestAnimationFrame(() => done()));
      let last = count(id),
        run = 0;
      const end = performance.now() + 5000;
      while (run < n && performance.now() < end) {
        await frame();
        const now = count(id);
        run = now === last ? run + 1 : 0;
        last = now;
      }
      return run >= n;
    },
    { id, n },
  );
// a still Myra's next scheduled draw is her next blink, so a draw within a second of a change is the change's own
const awayFromBlink = () =>
  page.waitForFunction(
    () => {
      const p = (performance.now() / 1000) % 3.3;
      return p > 0.1 && p < 1.8;
    },
    null,
    { polling: 'raf', timeout: 8000 },
  );
const drawnWithin = (id: string, before: number, ms: number) =>
  page
    .waitForFunction(
      ({ id, before }) => Number(Reflect.get(window, 'gooDraws')(id)) > before,
      { id, before },
      { timeout: ms },
    )
    .then(() => true)
    .catch(() => false);

const addGoo = (id: string) =>
  page.evaluate(id => {
    const c = document.createElement('canvas');
    c.id = id;
    c.width = 64;
    c.height = 56;
    document.body.append(c);
    const mine = Reflect.get(window, 'gooMine');
    if (!(mine instanceof Map)) throw new Error('no map of test Myras');
    mine.set(id, window.Goo(c, { headroom: 8 }));
  }, id);
// the myraCalm setting, clicked as the page's own control would be
const setCalm = async (v: 'lively' | 'calm' | 'calmest') => {
  await page.evaluate(v => {
    const b = document.querySelector(`[data-seg="myraCalm"] [data-v="${v}"]`);
    if (!(b instanceof HTMLElement)) throw new Error('no myraCalm choice');
    b.click();
  }, v);
  await page.waitForFunction(v => document.body.classList.contains('myra-calm') === (v !== 'lively'), v);
};
const size = async (w: number, h: number) => {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(s.w, s.h), { w, h });
  await page.waitForFunction(s => innerWidth === s.w && innerHeight === s.h, { w, h });
  await still(page);
};

const HIDDEN = ['mcGoo', 'obGoo', 'obGoo2', 'coachGoo', 'setGoo'];

try {
  await check('a canvas that is not shown is not drawn, and the one that is shown is', async () => {
    for (const id of HIDDEN)
      assert.strictEqual(
        await page.evaluate(id => document.getElementById(id)?.checkVisibility(), id),
        false,
        `#${id} is hidden to begin with`,
      );
    const before = await Promise.all([...HIDDEN, 'goo'].map(draws));
    await frames(30);
    const after = await Promise.all([...HIDDEN, 'goo'].map(draws));
    for (const [i, id] of HIDDEN.entries()) assert.strictEqual(after[i], before[i], `#${id} wasn't drawn while hidden`);
    assert.ok((after.at(-1) ?? 0) > (before.at(-1) ?? 0), 'and the Myra on the board was');
  });

  await check('each place she appears draws her when it is shown: Settings, setup, the tour and the chat', async () => {
    await wipe(HIDDEN);
    for (const id of HIDDEN) assert.strictEqual(await ink(id), 0, `#${id} starts blank`);

    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await still(page);
    await drawnAgain('setGoo', 'Settings');
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.__fenmyr.openSetup());
    await drawnAgain('obGoo', 'the first step of setup');
    for (let k = 1; k < 5; k++) {
      await page.click('#obNext');
      await page.waitForFunction(k => !!document.querySelector(`.ob-step.on[data-step="${k}"]`), k);
    }
    await still(page);
    await drawnAgain('obGoo2', 'the last step of setup');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('onboard')?.classList.contains('on'));

    await page.evaluate(() => window.__fenmyr.startTour());
    await page.waitForFunction(() => !!document.getElementById('coachCard')?.dataset.step);
    await still(page);
    await drawnAgain('coachGoo', 'the tour');
    await page.click('#coachSkip');
    await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));

    // the chat shows her in its header on a phone, where she doesn't sit on the board
    await size(600, 900);
    await page.click('[data-hub="myra"]');
    await page.waitForFunction(() => !!document.getElementById('myra')?.classList.contains('chat'));
    await still(page);
    await drawnAgain('mcGoo', 'the chat on a phone');
    await page.click('#mcClose');
    await page.waitForFunction(() => !document.getElementById('myra')?.classList.contains('chat'));
    await size(1200, 800);
  });

  await check('under Calm, each thing that changes her draws her again within a second', async () => {
    await setCalm('calm');
    const ROWS = ['hop', 'busy', 'room', 'strike', 'wiggle', 'lively', 'pose', 'hat', 'colours'] as const;
    const ids = ROWS.map(r => `row-${r}`);
    for (const id of ids) await addGoo(id);
    for (const id of ids) assert.ok(await rests(id), `#${id} comes to rest under Calm`);
    await awayFromBlink();
    const before = await Promise.all(ids.map(draws));
    await page.evaluate(rows => {
      const mine = Reflect.get(window, 'gooMine');
      if (!(mine instanceof Map)) throw new Error('no map of test Myras');
      for (const how of rows) {
        const g: ReturnType<typeof window.Goo> | undefined = mine.get(`row-${how}`);
        if (!g) throw new Error(`no Myra for ${how}`);
        if (how === 'hop') g.hop();
        else if (how === 'busy') g.busy('thinking');
        else if (how === 'room') g.room(false);
        else if (how === 'strike') g.strike();
        else if (how === 'wiggle') g.wiggle(300);
        else if (how === 'lively') g.lively(true);
        else if (how === 'pose') g.pose('happy');
        else if (how === 'hat') g.hat(true);
        else g.setColors({ B: '#112233', S: '#445566', D: '#778899' });
      }
    }, ROWS);
    for (const [i, how] of ROWS.entries())
      assert.ok(await drawnWithin(ids[i] ?? '', before[i] ?? 0, 1000), `${how} draws a Myra at rest`);
    const dyed = await page.evaluate(() => {
      const c = document.getElementById('row-colours');
      if (!(c instanceof HTMLCanvasElement)) throw new Error('no canvas');
      const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
      for (let i = 0; i < d.length; i += 4) if (d[i] === 0x11 && d[i + 1] === 0x22 && d[i + 2] === 0x33) return true;
      return false;
    });
    assert.ok(dyed, 'and her new colour is on the canvas');
    await page.evaluate(() => {
      for (const id of Reflect.get(window, 'gooMine').keys()) document.getElementById(id)?.remove();
    });
  });

  await check('Calm, Calmest and Reduce Motion take hold at once, for a Myra wherever she is', async () => {
    await setCalm('lively');
    await addGoo('mine');
    await frames(10);
    const moving = await draws('mine');
    await frames(10);
    assert.ok((await draws('mine')) - moving >= 3, 'a lively Myra is drawn about every other frame');

    await setCalm('calm');
    assert.ok(await rests('mine'), 'Calm stops her');
    await awayFromBlink();
    const plain = await hash('mine');
    await setCalm('calmest');
    const muted = await page
      .waitForFunction(
        ({ plain }) => Number(Reflect.get(window, 'gooHash')('mine')) !== plain,
        { plain },
        { timeout: 1000 },
      )
      .then(() => true)
      .catch(() => false);
    assert.ok(muted, 'Calmest mutes the colours of a Myra at rest');

    await setCalm('calm');
    assert.ok(await rests('mine'), 'she rests again under Calm');
    await awayFromBlink();
    const asleep = await draws('mine');
    await setCalm('lively');
    assert.ok(await drawnWithin('mine', asleep + 2, 1000), 'and Lively sets her moving again');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.ok(await rests('mine'), 'Reduce Motion stops her');
    await awayFromBlink();
    const stopped = await draws('mine');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.ok(await drawnWithin('mine', stopped + 2, 1000), 'and letting go of it sets her moving again');
    await page.evaluate(() => document.getElementById('mine')?.remove());
  });

  await check('a state the loop counts as still draws the same Myra at any time between blinks', async () => {
    const out = await page.evaluate(() => {
      const POSES = [null, 'sleepy', 'shook', 'sigh', 'happy', 'love', 'dizzy', 'curious'] as const;
      const LOOKS = [
        null,
        'thinking',
        'reading',
        'explaining',
        'painting',
        'writing',
        'building',
        'palette',
        'magnifier',
        'clipboard',
        'hammer',
        'ruler',
      ] as const;
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 56;
      const g = c.getContext('2d');
      if (!g) throw new Error('no 2D canvas');
      const goo = window.Goo(c, { headroom: 8, manual: true });
      const shot = (s: number) => {
        goo.draw(s * 1000);
        return g.getImageData(0, 0, c.width, c.height).data.slice();
      };
      const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.every((v, i) => v === b[i]);
      // her eyes are open for the first 3.15 s of every 3.3
      const base = 3.3 * 7;
      const out: { still: number; froze: string[]; noBlink: string[]; poseAtRest: string[]; poseStuck: string[] } = {
        still: 0,
        froze: [],
        noBlink: [],
        poseAtRest: [],
        poseStuck: [],
      };
      window.myraCalm = true;
      try {
        for (const pose of POSES)
          for (const look of LOOKS)
            for (const putAway of [false, true])
              for (const hat of [false, true])
                for (const room of [false, true]) {
                  goo.pose(pose);
                  goo.busy(look);
                  if (putAway) goo.busy(null);
                  goo.hat(hat);
                  goo.room(room);
                  const name = `${pose ?? 'no pose'}, ${look ?? 'no look'}${putAway ? ' put away' : ''}, hat ${hat}, room ${room}`;
                  const a = shot(base + 0.4),
                    b = shot(base + 1.37),
                    d = shot(base + 2.9);
                  if (goo.isStill()) {
                    out.still++;
                    if (!same(a, b) || !same(a, d)) out.froze.push(name);
                    if (same(a, shot(base + 3.2))) out.noBlink.push(name);
                    if (pose) out.poseAtRest.push(name);
                  } else if (pose && same(a, b) && same(a, d)) out.poseStuck.push(name);
                }
      } finally {
        window.myraCalm = false;
      }
      return out;
    });
    assert.deepStrictEqual(out.froze, [], 'nothing drawn as still changes between blinks');
    assert.deepStrictEqual(out.noBlink, [], 'and her eyes shut at a blink, which is what a still Myra is drawn for');
    assert.deepStrictEqual(out.poseAtRest, [], 'no pose counts as still');
    assert.deepStrictEqual(out.poseStuck, [], 'and each pose does move, so counting it as moving costs nothing');
    assert.ok(out.still > 0, `some states are still (${out.still})`);
  });

  await check('she comes to rest while nobody is looking, however far apart her frames are', async () => {
    const took = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 56;
      const g = c.getContext('2d');
      if (!g) throw new Error('no 2D canvas');
      const H = window.__fenmyr;
      const restsAfter = (pose: 'sleepy' | null, pace: number) => {
        H.bdActive(0);
        H.awayCheck();
        const goo = window.Goo(c, { manual: true });
        goo.pose(pose);
        // her breath passes zero every half turn, and these frames, about as far apart as a busy machine's, all fall
        // halfway between two tenths of it, so none is ever at the moment itself
        const half = (Math.PI / pace) * 1000,
          at = (n: number) => half * 20 + (half / 10) * (n + 0.5);
        const shot = (n: number) => {
          goo.draw(at(n));
          return g.getImageData(0, 0, c.width, c.height).data.join();
        };
        shot(0);
        H.bdActive(10 * 60_000);
        H.awayCheck();
        if (!H.isAway()) throw new Error('the window is not away');
        const seen: string[] = [];
        for (let n = 1; n <= 60; n++) {
          seen.push(shot(n));
          const [x, y, z] = seen.slice(-3);
          if (z !== undefined && x === y && y === z) return Math.round(at(n) - at(0));
        }
        return null;
      };
      const took = { awake: restsAfter(null, 2.4), sleepy: restsAfter('sleepy', 1.3) };
      H.bdActive(0);
      H.awayCheck();
      return took;
    });
    assert.ok(took.awake !== null && took.awake < 5000, `awake, she rests within 5 s: ${took.awake} ms`);
    assert.ok(took.sleepy !== null && took.sleepy < 9000, `and dozing, within 9 s: ${took.sleepy} ms`);
  });
} finally {
  await page.emulateMedia({ reducedMotion: 'no-preference' }).catch(() => {});
  await l.close();
}
c.done();
console.log('GOO LOOP OK');
