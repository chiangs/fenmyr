import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Smoke } from './kit.ts';

// what the stand-ins for the file manager and the browser were asked, in order
type Asked = { reveal: string[]; path: string[]; url: string[] };

// What the host asks of the computer, with the programs it asks stood in for: the file manager, the browser and the
// open dialog say what they were asked, and a page and a picture are fetched from a server of the test's own on this
// machine. Only web, mail and Obsidian links are opened; the Chromium licences open when the file is next to Electron.
// It also reads what the host says about this computer: the text Copy diagnostics copies, and whether assistive technology is on.
export async function system(t: Smoke) {
  const { app, page, data } = t;
  const have = await app.evaluate(({ shell, dialog }) => {
    const asked: Asked = { reveal: [], path: [], url: [] };
    Reflect.set(globalThis, '__asked', asked);
    shell.showItemInFolder = p => {
      asked.reveal.push(p);
    };
    shell.openPath = async p => {
      asked.path.push(p);
      return '';
    };
    shell.openExternal = async u => {
      asked.url.push(u);
    };
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: ['/the/folder/chosen'] });
    return process.execPath;
  });
  const server = http.createServer((req, res) => {
    const ok = (type: string, body: string | Buffer) => res.writeHead(200, { 'content-type': type }).end(body);
    if (req.url === '/page')
      ok(
        'text/html',
        '<title>Smoke page</title><meta property="og:description" content="About the page"><meta property="og:image" content="/pic.png">',
      );
    else if (req.url === '/pic.png') ok('image/png', Buffer.alloc(300, 1));
    else res.writeHead(404).end('no');
  });
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  const address = server.address(),
    base = `http://127.0.0.1:${address && typeof address === 'object' ? address.port : 0}`;
  const r = await page
    .evaluate(async base => {
      const refused = (p: Promise<unknown>) =>
        p.then(
          () => '',
          e => (e instanceof Error ? e.message : String(e)),
        );
      return {
        reveal: [await Fenmyr.reveal(), await Fenmyr.reveal('/some/file.png')],
        licences: await refused(Fenmyr.chromiumLicenses()),
        opened: await Promise.all(
          [
            'https://example.com/a',
            'mailto:me@example.com',
            'obsidian://open?vault=v',
            'javascript:alert(1)',
            'file:///etc/passwd',
          ].map(u => Fenmyr.openURL(u)),
        ),
        picked: await Fenmyr.repoPick(),
        prepare: await refused(Fenmyr.updatePrepare()),
        cancel: await Fenmyr.ghLoginCancel(),
        preview: await Fenmyr.linkPreview(`${base}/page`),
        image: await Fenmyr.fetchImage(`${base}/pic.png`),
        noImage: await refused(Fenmyr.fetchImage(`${base}/gone.png`)),
      };
    }, base)
    .finally(() => server.close());
  const asked = await app.evaluate(() => {
      const seen: Asked = Reflect.get(globalThis, '__asked');
      return seen;
    }),
    licences = path.join(path.dirname(have), 'LICENSES.chromium.html');
  t.checkAll('system', {
    revealsBoards:
      r.reveal.every(x => x === true) &&
      asked.reveal.join() === `${path.join(data, 'fenmyr', 'boards')},/some/file.png`,
    licences: fs.existsSync(licences)
      ? r.licences === '' && asked.path.join() === licences
      : /isn't next to Electron/.test(r.licences),
    onlyLinksPeopleMean:
      r.opened.every(x => x === true) &&
      asked.url.join() === 'https://example.com/a,mailto:me@example.com,obsidian://open?vault=v',
    repoPick: r.picked === '/the/folder/chosen',
    updatePrepare: /update/i.test(r.prepare),
    loginCancelNone: r.cancel === true,
    linkPreview:
      r.preview.title === 'Smoke page' && r.preview.desc === 'About the page' && r.preview.image === `${base}/pic.png`,
    fetchImage: r.image.startsWith('data:image/png;base64,') && r.noImage === "couldn't load that image",
  });
  // what Copy diagnostics copies: the build, then the log in a fence with the line the app wrote as it started. The home
  // folder is the data folder here, and the log never names it, so ~ is checked where it can appear (tests/diagnosticsCopy.ts)
  const [build, text] = await page.evaluate(() => Promise.all([Fenmyr.appBuild(), Fenmyr.diagnostics('stable')]));
  t.checkAll('diagnostics', {
    build: text.startsWith(`Fenmyr ${build.version}`) && text.includes(`Commit ${build.commit}`),
    channel: text.includes('Update channel: Stable') === (build.install === 'clone'),
    log: /\nLog, [^\n]*newest last\n```\n\{"t":"/.test(text) && text.includes('"kind":"start"'),
    home: !text.includes(data),
  });
  // where a Mac draws the window's own buttons: anywhere else the host does nothing and answers true, and a position that
  // isn't one is refused before it reaches the window (tests/macButtons.ts has where the page asks for them)
  const buttons = await page.evaluate(async () => {
    const code = (p: Promise<unknown>) =>
      p.then(
        () => '',
        (e: unknown) => String(Reflect.get(Object(e), 'code')),
      );
    return {
      placed: await Fenmyr.placeWindowButtons(22, 20),
      notANumber: await code(Fenmyr.placeWindowButtons(Number.NaN, 20)),
      offTheWindow: await code(Fenmyr.placeWindowButtons(14, 9999)),
    };
  });
  t.checkAll('placeWindowButtons', {
    placed: buttons.placed === true,
    notANumberRefused: buttons.notANumber === 'bad-args',
    offTheWindowRefused: buttons.offTheWindow === 'bad-args',
  });
  // whether assistive technology is on is what Electron says, as a plain true or false; the event is in tests/assistiveTech.ts
  const [said, electronSays] = await Promise.all([
    page.evaluate(() => Fenmyr.assistiveTech()),
    app.evaluate(({ app }) => app.isAccessibilitySupportEnabled()),
  ]);
  t.checkAll('assistiveTech', { sameAsElectron: said === electronSays, plainBoolean: typeof said === 'boolean' });

  // where the Ollama server is: an address on this computer is kept, one that isn't is refused, and no server answers here
  const local = await page.evaluate(async () => [
      await Fenmyr.localServer(),
      await Fenmyr.localServerSet('http://localhost:2'),
      await Fenmyr.localServerSet('http://192.168.1.5:11434').catch((e: { code?: string }) => e.code),
      await Fenmyr.localServer(),
    ]),
    off = { answers: false, models: 0 },
    set = { address: 'http://localhost:2', ...off };
  t.check(
    'localServer',
    JSON.stringify(local) === JSON.stringify([{ address: 'http://127.0.0.1:1', ...off }, set, 'bad-args', set]),
    local,
  );
}
