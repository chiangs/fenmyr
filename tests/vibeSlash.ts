// /vibe in Myra's chat, before she reads anything: with no words she asks what to make; with nothing to feel she says so
// and New mood board opens the Moodboard template; with one card she asks first, and Read just this asks for her reading of
// it; with more she is asked for her reading at once, and it names what she read, a sketch once; the person's line shows once
// in each of the first three cases. It is in the menu under Make something and in /help, and no answer without a reading
// reaches the bridge's ask.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { templateChat } from './support/templateChat.ts';

const card = { x: 0, y: 0, w: 120, h: 150, r: 0 };
const board = (id: string, cards: object[]) => ({
  id,
  name: id,
  cards,
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
});
const stroke = (id: string, x: number) => ({
  id,
  type: 'drawing',
  x,
  y: 0,
  w: 30,
  h: 30,
  pts: [[0, 0]],
  ow: 30,
  oh: 30,
});
const colour = { ...card, id: 'c', type: 'colour', hex: '#f0b04a', name: 'cloudberry' };
// the app waits for a card to draw, so the board with nothing to feel has a note: notes say nothing alone
const note = { ...card, id: 'n', type: 'note', w: 220, h: 140, body: 'A note' };

const l = await launch({
  boards: [
    board('plain', [note]),
    board('one', [colour]),
    board('many', [stroke('s1', 300), stroke('s2', 320), stroke('s3', 340), colour]),
  ],
  open: 'plain',
  claude: true,
});
const { page } = l;
const { openChat, typed, heard, lines, boardId, goTo, opened, menuRows, menuShown } = templateChat(page);

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}
const mine = async (text: string) => (await lines()).filter(m => m.who === 'me' && m.text === text).length;
const asked = (): Promise<string[]> => page.evaluate(() => Reflect.get(window, 'asked') ?? []);
const press = (label: string) => page.locator('#mcList .m-acts button', { hasText: label }).last().click();

try {
  await page.evaluate(() => {
    window.Fenmyr.ask = async (prompt: string) => {
      Reflect.set(window, 'asked', [...(Reflect.get(window, 'asked') ?? []), prompt]);
      return JSON.stringify({ say: 'Sure.', vibe: { mood: 'Calm', palette: [] } });
    };
  });
  await openChat();

  await check('with no words she asks what to make', async () => {
    const said = await heard(await typed('/vibe'), 'What should I make?');
    assert.strictEqual(said[0]?.text, 'What should I make? For example, /vibe landing page or /vibe mobile menu.');
    assert.deepStrictEqual(said[0]?.acts, [], 'with no button');
    assert.strictEqual(await mine('/vibe'), 1, 'the person’s line shows once');
  });

  await check('a board with nothing to feel says so, and New mood board opens the Moodboard template', async () => {
    const said = await heard(await typed('/vibe landing page'), 'nothing here for me to feel yet');
    assert.strictEqual(
      said[0]?.text,
      "There's nothing here for me to feel yet. Add photos, colours, a song or a sketch, or start a mood board ✦",
    );
    assert.deepStrictEqual(said[0]?.acts, ['New mood board']);
    assert.strictEqual(await mine('/vibe landing page'), 1, 'the person’s line shows once');
    const id = await boardId();
    await press('New mood board');
    await opened('Moodboard');
    assert.notStrictEqual(await boardId(), id, 'a new board');
    assert.ok(
      await page.evaluate(() =>
        window.__fenmyr.curBoard().cards.some(c => c.type === 'bigTitle' && c.text === 'Moodboard'),
      ),
      'with the Moodboard’s title',
    );
  });

  await check('one card gets a question first, and Read just this goes on', async () => {
    await goTo('one');
    await openChat();
    const said = await heard(await typed('/vibe landing page'), 'only have one card to go on');
    assert.match(
      said[0]?.text ?? '',
      /^I only have one card to go on: cloudberry\. Add a few more photos, colours, songs or sketches/,
    );
    assert.match(said[0]?.text ?? '', /or shall I read just this one\?$/);
    assert.deepStrictEqual(said[0]?.acts, ['Read just this']);
    assert.strictEqual(await mine('/vibe landing page'), 1, 'the person’s line shows once');
    const mark = (await lines()).length;
    await press('Read just this');
    const read = await heard(mark, 'Mood: Calm');
    assert.match(
      read.find(m => m.text.includes('Mood: Calm'))?.text ?? '',
      /^What to make: landing page\nRead: cloudberry\nMood: Calm/,
    );
    assert.deepStrictEqual(await asked(), ['/vibe landing page'], 'her reading of the one card is asked for');
  });

  await check('more than one piece is read at once, a sketch once however many strokes', async () => {
    await goTo('many');
    await openChat();
    const mark = await typed('/vibe weather app');
    const read = await heard(mark, 'Mood: Calm');
    assert.match(
      read.find(m => m.text.includes('Mood: Calm'))?.text ?? '',
      /^What to make: weather app\nRead: a sketch, cloudberry\nMood: Calm/,
    );
    assert.deepStrictEqual(await asked(), ['/vibe landing page', '/vibe weather app']);
    assert.strictEqual(await mine('/vibe weather app'), 1, 'the person’s line shows once');
  });

  await check('it is in the menu under Make something and in /help, and /vi finds it', async () => {
    await page.fill('#mcInput', '/');
    assert.ok(await menuShown());
    const row = (await menuRows()).find(r => r.key === 'vibe');
    assert.deepStrictEqual(
      [row?.name, row?.tag, row?.line],
      ['/vibe', '<what to make>', 'Make a prototype from the mood of the board'],
    );
    await page.fill('#mcInput', '/vi');
    assert.deepStrictEqual(
      (await menuRows()).map(r => r.key),
      ['vibe'],
      'and /vi finds only it',
    );
    await page.fill('#mcInput', '');
    const said = await heard(await typed('/help'), '/template <name>');
    assert.ok(
      (said[0]?.text ?? '').split('\n').includes('/vibe <what to make>  Make a prototype from the mood of the board'),
      '/help says it',
    );
  });

  assert.deepStrictEqual(
    await asked(),
    ['/vibe landing page', '/vibe weather app'],
    'and nothing else reached the ask',
  );
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeSlash: ok');
} finally {
  await l.close();
}
