// Settings → Myra → Local models, in the app beside a stand-in Ollama: what the row says of a server with models, with
// none and off, asked again each time it comes into view; an address on this computer is kept and used by the next list,
// and one elsewhere is refused with the old one left as it was; Settings search finds it.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';
import { quiet, still } from './support/settled.ts';

const c = checks();
const one = await ollamaStandIn(),
  two = await ollamaStandIn();
one.models([
  { tag: 'small:4b', window: 32_000 },
  { tag: 'big:27b', window: 32_000 },
]);
two.models([{ tag: 'other:8b', window: 32_000 }]);
const l = await launch({ ollama: one.address });
const { page } = l;
const field = page.locator('#localAddress'),
  line = page.locator('#localSays'),
  usual = page.getByRole('button', { name: 'Use the usual address' });
const says = async (words: string) => {
  await line.filter({ hasText: new RegExp(`^${words}$`) }).waitFor();
  await quiet(page);
};
const open = async () => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="myra"]');
  await still(page);
};
const close = async () => {
  await page.click('#setClose');
  await still(page);
};
const again = async () => {
  await close();
  await open();
};
const kept = (): unknown => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'local-server.json'), 'utf8'));
const listed = () =>
  page.evaluate(async () => (await window.Fenmyr.models('ollama')).flatMap(p => p.models.map(m => m.id)).sort());

try {
  await c.check('Settings search finds it for “ollama”, and going there shows the address', async () => {
    await page.click('#gearBtn');
    await page.fill('#setSearch', 'ollama');
    await still(page);
    assert.deepStrictEqual(await page.locator('#setHitList .sr-name').allTextContents(), ['Ollama server']);
    await page.press('#setSearch', 'Enter');
    await says('Answering · 2 models');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), 'localAddress');
    assert.strictEqual(await field.inputValue(), one.address);
    await close();
  });

  await c.check('it says how many models there are, and the address', async () => {
    await open();
    await says('Answering · 2 models');
    assert.strictEqual(await field.inputValue(), one.address);
    assert.ok(await usual.isVisible(), 'another address than the usual can be left');
  });

  await c.check('and one, none and a server that is off, each time it is opened', async () => {
    one.models([{ tag: 'small:4b', window: 32_000 }]);
    await again();
    await says('Answering · 1 model');
    one.models([]);
    await again();
    await says('Answering · no models yet');
    await one.mode('off');
    await again();
    await says('Not answering');
  });

  await c.check('a server started meanwhile is seen when the person comes back to the window', async () => {
    await one.mode('ok');
    one.models([{ tag: 'small:4b', window: 32_000 }]);
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await says('Answering · 1 model');
  });

  await c.check('with Settings closed, coming back to the window asks the server nothing', async () => {
    await close();
    await quiet(page);
    const before = one.sent().length;
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await quiet(page);
    assert.strictEqual(one.sent().length, before);
    await open();
  });

  await c.check('an address elsewhere is refused in words, and the old one stays', async () => {
    const before = kept();
    for (const away of ['http://192.168.1.5:11434', 'http://localhost.example.com:11434', 'localhost']) {
      await field.fill(away);
      await field.press('Enter');
      await says('Only an address on this computer, such as http://localhost:11434\\.');
      assert.strictEqual(await field.inputValue(), one.address);
      assert.deepStrictEqual(kept(), before);
    }
    assert.deepStrictEqual(await listed(), ['small:4b']);
  });

  await c.check('Enter keeps an address on this computer, and the next list comes from it', async () => {
    await field.fill(two.address);
    await field.press('Enter');
    await says('Answering · 1 model');
    assert.strictEqual(await field.inputValue(), two.address);
    assert.deepStrictEqual(kept(), { address: two.address });
    assert.deepStrictEqual(await listed(), ['other:8b']);
  });

  await c.check('leaving the field keeps it too', async () => {
    await field.fill(`${one.address}/`);
    await page.click('#setTabs [data-tab="myra"]');
    await quiet(page);
    assert.deepStrictEqual(kept(), { address: one.address });
    assert.strictEqual(await field.inputValue(), one.address, 'as it is kept');
  });

  await c.check('typing is not overwritten by an answer, and Esc closes Settings without keeping it', async () => {
    await field.fill('http://127.0.0.1:1');
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await quiet(page);
    assert.strictEqual(await field.inputValue(), 'http://127.0.0.1:1');
    await page.evaluate(() => {
      const real = window.Fenmyr.localServer;
      window.Fenmyr.localServer = async () => {
        window.Fenmyr.localServer = real;
        throw new Error('It took too long.');
      };
      dispatchEvent(new Event('focus'));
    });
    await says('It took too long\\.');
    assert.strictEqual(await field.inputValue(), 'http://127.0.0.1:1', 'nor by one that never came');
    await field.press('Escape');
    await page.locator('#settings:not(.on)').waitFor({ state: 'attached' });
    await quiet(page);
    assert.deepStrictEqual(kept(), { address: one.address });
    await open();
    await says('Answering · 1 model');
    assert.strictEqual(await field.inputValue(), one.address);
  });

  await c.check('quick capture and Hide panels don’t answer their keys while an address is typed', async () => {
    await field.fill('http://127.0.0.1:4');
    await field.press('Control+k');
    await field.press('Control+\\');
    await quiet(page);
    const seen = await page.evaluate(() => ({
      capture: document.getElementById('capture')?.classList.contains('on'),
      hidden: document.body.classList.contains('clean'),
      focus: document.activeElement?.id,
    }));
    assert.deepStrictEqual(seen, { capture: false, hidden: false, focus: 'localAddress' });
    assert.strictEqual(await field.inputValue(), 'http://127.0.0.1:4');
    assert.deepStrictEqual(kept(), { address: one.address });
    await field.press('Escape');
    await quiet(page);
    await open();
  });

  // the blur and the change Chromium sends the field when its window loses focus, which keeps it the active element: in a
  // headless window the page always has the focus, so they are sent by hand
  await c.check('going to another window keeps what is typed, and leaving the field after that saves it', async () => {
    await field.fill('http://127.0.0.1:114');
    await field.evaluate(el => {
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new FocusEvent('blur'));
      dispatchEvent(new Event('focus'));
    });
    await says('Answering · 1 model');
    assert.strictEqual(await field.inputValue(), 'http://127.0.0.1:114');
    assert.deepStrictEqual(kept(), { address: one.address });
    await field.fill(two.address);
    await field.evaluate(el => el instanceof HTMLElement && el.blur());
    await says('Answering · 1 model');
    assert.deepStrictEqual(kept(), { address: two.address });
  });

  // each call to the bridge's method waits for its turn to be answered, by its place in the order they were made
  const holdCalls = (name: 'localServer' | 'localServerSet') =>
    page.evaluate(name => {
      const held: ((answers: boolean) => void)[] = [];
      Reflect.set(window, 'held', held);
      const real = window.Fenmyr[name];
      Reflect.set(window.Fenmyr, name, () => {
        return new Promise(done =>
          held.push(answers => done({ address: 'http://127.0.0.1:4', answers, models: held.length })),
        );
      });
      Reflect.set(window, 'letBe', () => Reflect.set(window.Fenmyr, name, real));
    }, name);
  const answer = (n: number, answers: boolean) =>
    page.evaluate(([n, answers]) => Reflect.get(window, 'held')[n](answers), [n, answers] as const);
  const asks = () => page.evaluate(() => Reflect.get(window, 'held').length);
  const comeBack = () => page.evaluate(() => dispatchEvent(new Event('focus')));

  await c.check('an earlier answer that comes late doesn’t replace a later one', async () => {
    await holdCalls('localServer');
    await comeBack();
    await comeBack();
    await answer(1, true);
    await says('Answering · 2 models');
    await answer(0, false);
    await quiet(page);
    assert.strictEqual(await line.textContent(), 'Answering · 2 models');
  });

  await c.check('the server is asked once each time the section shows', async () => {
    const before = await asks();
    // a second class change while it shows, as the glow a search result gives a section
    await field.evaluate(el => el.closest('section')?.classList.add('look-here'));
    await quiet(page);
    assert.strictEqual(await asks(), before);
    await page.evaluate(() => Reflect.get(window, 'letBe')());
  });

  await c.check('words typed while an address is being saved stay, and coming back doesn’t ask over it', async () => {
    await holdCalls('localServerSet');
    await field.fill('http://127.0.0.1:4');
    await field.press('Enter');
    await says('Checking…');
    await field.fill('http://localhost:5555');
    await comeBack();
    await answer(0, false);
    await says('Not answering');
    assert.strictEqual(await field.inputValue(), 'http://localhost:5555');
    await page.evaluate(() => Reflect.get(window, 'letBe')());
    await field.press('Escape');
    await quiet(page);
    await open();
  });

  // stood in for: a press for real would ask the Ollama of the computer the tests run on
  await c.check('the usual address is set by its button, which then goes', async () => {
    await page.evaluate(() => {
      window.Fenmyr.localServerSet = async to => {
        document.body.dataset.set = JSON.stringify(to);
        return { address: 'http://127.0.0.1:11434', answers: true, models: 3 };
      };
    });
    await usual.click();
    await says('Answering · 3 models');
    assert.strictEqual(await page.evaluate(() => document.body.dataset.set), '""');
    assert.strictEqual(await usual.isVisible(), false);
    assert.strictEqual(await field.inputValue(), 'http://127.0.0.1:11434');
    assert.ok(await field.evaluate(el => el.scrollWidth <= el.clientWidth), 'the usual address shows whole');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), 'localAddress', 'focus isn’t lost');
  });

  await c.check('and the field shows the address the host goes back to', async () => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-usual-'));
    process.env.XDG_DATA_HOME = data;
    const { serverAddress } = await import('../src/host/localModels.ts');
    assert.strictEqual(await field.getAttribute('placeholder'), serverAddress().origin);
    fs.rmSync(data, { recursive: true, force: true });
  });
} finally {
  await l.close();
}

// with a local model chosen, her own status line hears of a server that has moved
const chosen = await launch({
  ollama: one.address,
  settings: { myraModel: { provider: 'ollama', id: 'small:4b' } },
});
try {
  await c.check('her status line follows the new address', async () => {
    const status = (words: string) =>
      chosen.page.locator('#mcStatus', { hasText: words }).waitFor({ state: 'attached' });
    await status('Ready');
    await two.mode('off');
    await chosen.page.click('#gearBtn');
    await chosen.page.click('#setTabs [data-tab="myra"]');
    await chosen.page.fill('#localAddress', two.address);
    await chosen.page.press('#localAddress', 'Enter');
    await status('Needs Ollama running');
  });
} finally {
  await chosen.close();
  await one.close();
  await two.close();
}
c.done();
console.log('SETTINGS LOCAL OK');
