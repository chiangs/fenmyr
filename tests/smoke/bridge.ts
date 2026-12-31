import fs from 'node:fs';
import path from 'node:path';
import { MODELS } from '../support/modelNames.ts';
import type { Smoke } from './kit.ts';

// The bridge: saving and loading boards (big ones too), folders, fonts, an unknown operation, media with byte ranges,
// exports, Claude Code (through a stand-in) and whisper.cpp (through another).
export async function bridge(t: Smoke) {
  const { page, data } = t;
  const r = await page.evaluate(async () => {
    const H = window.__fenmyr,
      first = {
        name: H.board.name,
        cards: H.board.cards.length,
        tray: H.board.tray.length,
        kanban: H.board.cards.some(c => c.type === 'collection' && c.kanban),
      }; // the first board people see
    // a number that isn't one is saved as 0
    const note = { id: 'c1', type: 'note' as const, x: 0, y: 0, w: 220, h: 140, body: 'hi', bad: NaN },
      board = { id: 'smoke1', name: 'Smoke', color: 'mint', cards: [note] };
    const save = await Fenmyr.save(board),
      loaded = await Fenmyr.load('smoke1'),
      bad =
        loaded && Array.isArray(loaded.cards)
          ? Object.entries(loaded.cards[0] ?? {}).find(([k]) => k === 'bad')?.[1]
          : undefined;
    // a big board (pictures make them many MB) goes there and back intact
    const big = 'x'.repeat(20e6),
      t0 = performance.now();
    await Fenmyr.save({
      id: 'big',
      name: 'Big',
      cards: [{ id: 'b', type: 'image', x: 0, y: 0, w: 1, h: 1, src: big }],
    });
    const back = await Fenmyr.load('big'),
      backSrc =
        back && Array.isArray(back.cards) ? Object.entries(back.cards[0] ?? {}).find(([k]) => k === 'src')?.[1] : '',
      bigOk = typeof backSrc === 'string' && backSrc.length === big.length,
      bigMs = Math.round(performance.now() - t0);
    await Fenmyr.remove('big');
    const list = (await Fenmyr.list()).some(b => b.id === 'smoke1'),
      saved = await Fenmyr.saveFolders([{ id: 'f', name: 'F' }]),
      kept = await Fenmyr.folders(),
      folders = saved && Array.isArray(kept) ? kept.length : 0,
      fonts = (await Fenmyr.fonts()).length,
      version = await Fenmyr.version(),
      build = await Fenmyr.appBuild(),
      update = await Fenmyr.updateCheck('stable'),
      // no installer was started, so there is no update to say anything about
      progress = await Fenmyr.updateProgress(),
      ended = await Fenmyr.updateEnded(),
      usage = typeof (await Fenmyr.usage()).today.asks,
      // a link that isn't Spotify's is answered with nothing and no request, so this never reaches the internet
      song = await Fenmyr.songLookup({ url: 'https://example.com/not-a-spotify-song', title: 'Song', by: 'Artist' }),
      speech = await Fenmyr.speechStatus();
    // a video goes in by chunks and comes back through fenmyrmedia:// with byte ranges
    const blob = new Blob([new Uint8Array(5000).fill(7)], { type: 'video/mp4' }),
      media = await Fenmyr.saveMedia(blob),
      part = await fetch(media, { headers: { Range: 'bytes=100-199' } }),
      range = [part.status, (await part.arrayBuffer()).byteLength];
    const png = await Fenmyr.exportRect({ x: 0, y: 0, w: 300, h: 200, name: 'shot', pdf: false, scale: 2 }),
      pdf = await Fenmyr.exportRect({ x: 0, y: 0, w: 300, h: 200, name: 'shot', pdf: true, scale: 2 }),
      docx = await Fenmyr.saveFile(btoa('hello'), 'Doc', 'docx'),
      docPDF = await Fenmyr.docPDF(
        '<!doctype html><link rel="stylesheet" href="__WEB__/fonts.css"><h1 style="font-family:DM Sans">Hello</h1><p>' +
          'words '.repeat(2000) +
          '</p>',
        'Doc',
        'a4',
      );
    const conn = await Fenmyr.connections(),
      models = await Fenmyr.models(),
      ask = await Fenmyr.ask('sort these', { cards: [], n: Infinity }, false, { mobbin: true, higgs: false }),
      usage2 = (await Fenmyr.usage()).today,
      // nothing is running under these ids, so there is nothing to stop
      stopNone = [await Fenmyr.askStop('none'), await Fenmyr.protoBuildStop('none')];
    // a real webm voice memo, recorded from a tone, goes through the WAV conversion
    const ac = new AudioContext(),
      osc = ac.createOscillator(),
      dst = ac.createMediaStreamDestination();
    osc.connect(dst);
    osc.start();
    const rec = new MediaRecorder(dst.stream),
      chunks: Blob[] = [];
    rec.ondataavailable = e => chunks.push(e.data);
    await new Promise(res => {
      rec.onstop = res;
      rec.start();
      setTimeout(() => rec.stop(), 600);
    });
    const memo = await new Promise<string>(res => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.readAsDataURL(new Blob(chunks, { type: rec.mimeType }));
    });
    const transcribe = await Fenmyr.transcribe(memo);
    return {
      native: Fenmyr.native,
      linux: document.documentElement.classList.contains('linux'),
      first,
      save,
      bad,
      bigOk,
      bigMs,
      list,
      folders,
      fonts,
      version,
      build,
      update,
      progress,
      ended,
      usage,
      song,
      speech,
      media,
      range,
      png,
      pdf,
      docx,
      docPDF,
      conn,
      models,
      ask,
      usage2,
      stopNone,
      memoType: rec.mimeType,
      transcribe,
    };
  });
  const prompt = () => fs.readFileSync(path.join(data, 'prompt.txt'), 'utf8'),
    args = fs.readFileSync(path.join(data, 'args.txt'), 'utf8'),
    asked = prompt(),
    wav = fs.readFileSync(path.join(data, 'wav-magic.txt'), 'utf8');
  t.check('native', !!r.native && r.linux);
  t.check('save', !!r.save && r.bad === 0 && r.list && r.folders === 1 && r.fonts > 0, {
    save: r.save,
    bad: r.bad,
    list: r.list,
    folders: r.folders,
    fonts: r.fonts,
  });
  t.check('big', r.bigOk, r.bigMs);
  t.check(
    'songLookup',
    JSON.stringify(r.song) === JSON.stringify({ genres: [], moodTags: [], about: '', aboutUrl: '', lyrics: '' }),
    r.song,
  );
  t.checkAll('appBuild', {
    version: r.build.version === r.version,
    install: r.build.install === (process.env.FENMYR_APP ? 'clone' : 'checkout'),
    commit: /^[0-9a-f]{40}$/.test(r.build.commit ?? ''),
    short: r.build.short === r.build.commit?.slice(0, 7),
    system: r.build.platform === 'linux' && !!r.build.arch && !!r.build.electron && !!r.build.chrome,
  });
  // a clone install answers for the channel it was asked about; a checkout has none
  t.checkAll('updateCheck', {
    channel: process.env.FENMYR_APP ? 'channel' in r.update && r.update.channel === 'stable' : !('channel' in r.update),
    answer:
      'offline' in r.update ||
      ('behind' in r.update && typeof r.update.behind === 'number' && Array.isArray(r.update.notes)),
  });
  t.check('updateProgress', r.progress === null, r.progress);
  t.check('updateEnded', r.ended === null, r.ended);
  t.check('range', r.range[0] === 206 && r.range[1] === 100, r.range);
  t.checkAll('first', {
    name: r.first.name === 'My first board',
    cards: r.first.cards === 15,
    tray: r.first.tray === 5,
    kanban: r.first.kanban,
  });
  t.check('connections', r.conn.mobbin === true && r.conn.higgsfield === false, r.conn);
  // Claude Code with its four models in the order the picker lists them, each at every effort level, and no local ones
  const [claudeCode, ...otherProviders] = r.models;
  t.checkAll('models', {
    provider:
      claudeCode?.provider === 'claude-code' &&
      claudeCode.name === 'Claude Code' &&
      !otherProviders.some(p => p.models.length),
    ids: claudeCode?.models.map(m => m.id).join() === MODELS.map(m => m.id).join(),
    efforts: !!claudeCode?.models.every(m => m.efforts.join() === 'low,medium,high,xhigh,max'),
  });
  t.check('ask', typeof r.ask === 'string' && JSON.parse(r.ask).say === 'hi from fake claude', r.ask);
  t.check('usage', r.usage2.asks === 1 && r.usage2.tokensIn === 15, r.usage2);
  t.check('stopNone', JSON.stringify(r.stopNone) === '[false,false]', r.stopNone);
  t.checkAll('prompt', {
    question: asked.includes('The person asked you: sort these'),
    icons: asked.includes('Icons are names from this list'),
    board: asked.includes('"n":0'),
    higgsOff: asked.includes('Higgsfield is TURNED OFF'),
    version: asked.includes('what version they are on'),
    mobbin: args.includes('mcp__claude_ai_Mobbin__search_screens'),
  });
  t.check(
    'speechStatus',
    r.speech.program === path.join(data, '.local/bin/whisper-cli') && r.speech.model === 'ready',
    r.speech,
  );
  t.check('wav', wav === 'RIFF', wav);
  t.check('transcribe', r.transcribe === 'hello from whisper', r.transcribe);
  // Claude Code hooks are always off for Myra's calls; the web (search and public pages) is only on when Settings → Connections says so
  const runs = await page.evaluate(async () => {
    const argsAfter = async (fn: () => Promise<unknown>) => {
      await fn();
      return window.__readArgs();
    };
    return {
      hooksOff: await argsAfter(() => Fenmyr.ask('again', {}, false, { mobbin: false, higgs: false })),
      hooksRewrite: await argsAfter(() => Fenmyr.rewrite('text', 'shorter', 'Doc', '')),
      webOn: await argsAfter(() => Fenmyr.ask('look this up', {}, false, { mobbin: false, higgs: false, web: true })),
    };
  });
  const webPromptOn = prompt().includes('search the web and read public pages');
  const webOff = await page.evaluate(async () => {
    await Fenmyr.ask('and this', {}, false, { mobbin: false, higgs: false });
    return window.__readArgs();
  });
  t.checkAll('claudeArgs', {
    hooksOff: runs.hooksOff.includes('disableAllHooks') && !runs.hooksOff.includes('WebSearch'),
    hooksRewrite: runs.hooksRewrite.includes('disableAllHooks'),
    webOn:
      runs.webOn.includes('WebSearch') && runs.webOn.includes('WebFetch') && runs.webOn.includes('disableAllHooks'),
    webOff: !webOff.includes('WebSearch'),
    webPromptOn,
    webPromptOff: prompt().includes('switched off in Settings'),
  });
  // a file the host set aside is listed once it exists, with the time in its name
  const none = await page.evaluate(() => Fenmyr.keptAside());
  fs.writeFileSync(path.join(data, 'fenmyr', 'boards', 'gone.json.bad-1700000000000'), '{');
  const listed = await page.evaluate(() => Fenmyr.keptAside());
  fs.rmSync(path.join(data, 'fenmyr', 'boards', 'gone.json.bad-1700000000000'));
  t.check(
    'keptAside',
    none.length === 0 &&
      JSON.stringify(listed) ===
        JSON.stringify([{ name: 'gone.json.bad-1700000000000', kind: 'board', at: 1700000000000 }]),
    { none, listed },
  );
  await hostPieces(t);
}

// the picture, PDF and Word files the bridge checks saved, and the board file itself
export async function exportsWritten(t: Smoke) {
  await t.page.screenshot({ path: path.join(t.out, 'window.png') });
  const files = fs.readdirSync(t.out),
    png = fs.readFileSync(path.join(t.out, 'shot.png')),
    pages = (fs.readFileSync(path.join(t.out, 'Doc.pdf'), 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  t.checkAll('exports', {
    pngAtScale: png.readUInt32BE(16) === 600,
    pdfPages: pages >= 2,
    pdf: files.includes('shot.pdf'),
    docx: files.includes('Doc.docx'),
    boardOnDisk: fs.existsSync(path.join(t.data, 'fenmyr/boards/smoke1.json')),
  });
}

// What the page has no method of its own for, or only reaches through another: an operation sent by name as the bridge
// sends it (an unknown one is refused, and so is one whose id or path is not one), a video in its three pieces, your own
// templates, the Caelestia scheme, the usage Myra keeps being cleared, and the page's error reaching the host's log.
async function hostPieces(t: Smoke) {
  const r = await t.page.evaluate(async () => {
    let seq = 0;
    const refused = (p: Promise<unknown>) =>
        p.then(
          () => '',
          e => (e instanceof Error ? e.message : String(Reflect.get(Object(e), 'message') ?? e)),
        ),
      op = (name: string, args: object) =>
        new Promise<unknown>((res, rej) => {
          const id = 900000 + ++seq,
            was = window.__fenmyrReply;
          window.__fenmyrReply = (i, ok, v) => {
            if (i !== id) return was?.(i, ok, v);
            window.__fenmyrReply = was;
            // a refusal stays the host's own { code, message }, as it crossed the bridge
            return ok ? res(v) : rej(v);
          };
          window.fenmyrHost?.post({ id, op: name, args });
        });
    const unknown = await op('nope', {}).then(
      () => null,
      (e: unknown) => e,
    );
    // the code a call is refused with, or `accepted` when it ran
    const codeOf = (p: Promise<unknown>) =>
      p.then(
        () => 'accepted',
        (e: unknown) => String(Reflect.get(Object(e), 'code')),
      );
    // a slash in an id would lead out of the folder it names a file in; boards are filed by their id, so a board the
    // refused calls name is made first, to show none of them reaches it
    await Fenmyr.save({ id: 'keepme', name: 'Keep me', color: 'mint', cards: [] });
    const refusedIds = {
      loadNumber: await codeOf(op('load', { id: 5 })),
      loadSlash: await codeOf(op('load', { id: '../keepme' })),
      loadNothing: await codeOf(op('load', {})),
      removeSlash: await codeOf(op('remove', { id: '../keepme' })),
      removeDots: await codeOf(op('remove', { id: '..' })),
      templateSlash: await codeOf(op('removeTemplate', { id: 'a/b' })),
      vaultNumber: await codeOf(op('vaultNote', { id: 5, rel: 'a.md', allow: [''] })),
      vaultNoRel: await codeOf(op('vaultNote', { id: 'v', rel: '', allow: [''] })),
      vaultAllow: await codeOf(op('vaultSearch', { id: 'v', allow: 'all', query: 'x' })),
      vaultFolder: await codeOf(op('vaultAdd', { path: 'relative/folder' })),
      repoRoot: await codeOf(op('protoFiles', { root: 'relative', dir: 'prototypes/x' })),
      repoPath: await codeOf(op('gitStatus', { path: 7 })),
      mediaSlash: await codeOf(op('mediaEnd', { name: 'a/b.mp4' })),
    };
    // well formed, but there is no such vault: that is the call's own failure, not a refusal of its arguments
    const unknownVault = await codeOf(op('vaultNote', { id: 'no-such-vault', rel: 'a.md', allow: [''] }));
    const keptBoard = (await Fenmyr.load('keepme'))?.id,
      normalCall = Reflect.get(Object(await op('load', { id: 'smoke1' })), 'id');
    await Fenmyr.remove('keepme');
    const video = String(await op('mediaBegin', { ext: 'webm?!' }));
    await op('mediaChunk', { name: video, data: btoa('abc') });
    await op('mediaChunk', { name: video, data: btoa('def') });
    const address = String(await op('mediaEnd', { name: video })),
      emptyChunk = await refused(op('mediaChunk', { name: video, data: '' })),
      served = await (await fetch(address)).text();
    const tpl = { id: 'smoke-tpl', name: 'Smoke template', cards: [] },
      tplSaved = await Fenmyr.saveTemplate(tpl),
      tplListed = (await Fenmyr.templates()).some(x => x.id === tpl.id),
      tplNoId = await codeOf(op('saveTemplate', { template: { ...tpl, id: '' } })),
      tplRemoved = await Fenmyr.removeTemplate(tpl.id),
      tplGone = !(await Fenmyr.templates()).some(x => x.id === tpl.id);
    const scheme = await Fenmyr.caelestia();
    const logged = await Fenmyr.log({
      kind: 'error',
      message: 'Error: smoke log check',
      source: 'file:///x/app.js',
      line: 3,
    });
    const asks = (await Fenmyr.usage()).all.asks,
      reset = await Fenmyr.resetUsage(),
      cleared = await Fenmyr.usage();
    return {
      unknown,
      refusedIds,
      unknownVault,
      keptBoard,
      normalCall,
      video,
      address,
      emptyChunk,
      served,
      tpl: { tplSaved, tplListed, tplNoId, tplRemoved, tplGone },
      scheme,
      logged,
      usage: { asks, reset, all: cleared.all.asks, since: cleared.since },
    };
  });
  t.check(
    'unknownOp',
    JSON.stringify(r.unknown) === JSON.stringify({ code: 'unknown-op', message: 'unknown op nope' }),
    r.unknown,
  );
  // a call whose id or path isn't one is refused with `bad-args` before it does anything, and a call that is well formed
  // still runs
  t.checkAll('badArgs', {
    ...Object.fromEntries(Object.entries(r.refusedIds).map(([name, code]) => [name, code === 'bad-args'])),
    unknownVaultIsNotBadArgs: r.unknownVault === 'failed',
    refusedCallsLeftBoardsAlone: r.keptBoard === 'keepme',
    normalCall: r.normalCall === 'smoke1',
  });
  // the host knows the file by its name and ends it at an address under the media folder
  const kept = path.join(t.data, 'fenmyr', 'media', r.video);
  t.checkAll('mediaPieces', {
    named: /^[0-9a-f-]{36}\.webm$/.test(r.video),
    written: fs.existsSync(kept) && fs.readFileSync(kept, 'utf8') === 'abcdef',
    address: r.address === `fenmyrmedia://media/${r.video}` && r.served === 'abcdef',
    emptyRefused: r.emptyChunk === "Couldn't save that video.",
  });
  t.checkAll('ownTemplates', {
    saved: r.tpl.tplSaved === true && r.tpl.tplListed,
    noIdRefused: r.tpl.tplNoId === 'bad-args',
    removed: r.tpl.tplRemoved === true && r.tpl.tplGone,
  });
  // with no scheme file under the state folder there is none to follow; a real one has its surface and accent
  t.check('caelestia', r.scheme === null || (!!r.scheme.colours.primary && !!r.scheme.colours.surface), r.scheme);
  // the page's error is a line of the host's log, written before the call was answered
  const logFile = path.join(t.data, 'fenmyr', 'logs', 'fenmyr.log');
  const pageLine = fs
    .readFileSync(logFile, 'utf8')
    .split('\n')
    .find(row => row.includes('smoke log check'));
  t.check(
    'log',
    r.logged === true &&
      !!pageLine &&
      pageLine.includes('"kind":"page-error"') &&
      pageLine.includes('"message":"Error: smoke log check"') &&
      pageLine.includes('"source":"app.js"'),
    pageLine,
  );
  t.check(
    'resetUsage',
    r.usage.reset === true && r.usage.asks > 0 && r.usage.all === 0 && r.usage.since === 0,
    r.usage,
  );
}
