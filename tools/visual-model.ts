import type { Group, Step } from './visual-myra.ts';

// The pill under her input, its open menu, and the Effort flyout beside it, with Sonnet at Medium chosen so the menu
// shows its tick and the Effort row has a level. A checkout without the picker has no pill: the steps leave the open
// chat as it is, and the states are listed as meant.
// The id is one saved before the menu listed families, which a checkout from then lists and one from now reads as Sonnet.
const SONNET = { provider: 'claude-code', id: 'claude-sonnet-5-5', effort: 'medium' };
const openChat: Step = async page => {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.click('#mPill');
  await page.mouse.move(1, 1);
};
// a local model such as Ollama's, listed after the Claude ones as a provider will, and chosen: the pill and its row in the
// open menu take as much of their width as they have and are cut with an ellipsis. Esc steps back out of a menu and its
// flyout left open, and only while one is, since Esc in the chat alone closes the chat.
const LOCAL = 'qwen3-coder-30b-a3b-instruct-q4_K_M';
const longName: Step = async page => {
  for (let i = 0; i < 2 && (await page.locator('#mcModelMenu').count()); i++) await page.keyboard.press('Escape');
  await page.evaluate(id => {
    const real = window.Fenmyr.models;
    window.Fenmyr.models = async () =>
      (await real()).map(p =>
        p.provider === 'claude-code'
          ? { ...p, models: [...p.models, { id, name: id, efforts: ['low', 'medium', 'high'] }] }
          : p,
      );
  }, LOCAL);
  const pill = page.locator('#mcModel');
  if (!(await pill.count())) return;
  await pill.click();
  await page.locator('#mcModelMenu [data-model]', { hasText: LOCAL }).click();
  await pill.click();
  await page.waitForSelector('#mcModelMenu', { timeout: 2000 }).catch(() => undefined);
  await page.mouse.move(1, 1);
};
// three local models in More models: one that only rewrites, whose name is cut, one chosen, and one too small to pick
const localModels: Step = async page => {
  await page.evaluate(() => {
    const real = window.Fenmyr.models;
    window.Fenmyr.models = async only => [
      ...(await real(only)).filter(p => p.provider === 'claude-code'),
      {
        provider: 'ollama',
        name: 'Ollama',
        models: [
          { id: 'a', name: 'qwen3-coder-30b-a3b-instruct-q4_K_M', efforts: [], context: 16_000, params: 30.5 },
          { id: 'b', name: 'small:4b', efforts: [], context: 8_000, params: 4.3 },
          { id: 'c', name: 'tiny:270m', efforts: [], context: 2_000, params: 0.3 },
        ],
      },
    ];
  });
  await openChat(page);
  await page.click('#mcModel');
  const more = page.locator('#mcModelMenu .mm-local');
  if (await more.count()) await more.click();
  await page.mouse.move(1, 1);
};
const localPicker = (settings: Record<string, unknown>): Group => ({
  settings: { ...settings, myraModel: { provider: 'ollama', id: 'b' } },
  states: [['more', localModels]],
});
const modelPicker = (settings: Record<string, unknown>, more: [string, Step][] = []): Group => ({
  settings: { ...settings, myraModel: SONNET },
  states: [
    ['pill', openChat],
    [
      'menu',
      async page => {
        const pill = page.locator('#mcModel');
        if (await pill.count()) await pill.click();
        await page.waitForSelector('#mcModelMenu', { timeout: 2000 }).catch(() => undefined);
        await page.mouse.move(1, 1);
      },
    ],
    [
      'effort',
      async page => {
        const row = page.locator('#mcModelMenu .mm-effort');
        if (await row.count()) await row.click();
        await page.waitForSelector('.mc-modelfly', { timeout: 2000 }).catch(() => undefined);
        await page.mouse.move(1, 1);
      },
    ],
    ...more,
  ],
});
// the narrowest the chat is placed (CHAT.minW in src/web/myra/chatRules.ts), which no window gives on a desktop, so the
// width is set the way the chat sets it
const narrow: Group = {
  settings: { myraModel: SONNET },
  states: [
    [
      'pill',
      async page => {
        await openChat(page);
        await page.evaluate(() => document.getElementById('myra')?.style.setProperty('--chat-w', '320px'));
      },
    ],
    ['long', longName],
  ],
};

export const MODEL_GROUPS = {
  'model-picker': modelPicker({}, [['long', longName]]),
  'model-picker-dark': modelPicker({ theme: 'dark' }),
  'model-picker-clear': modelPicker({ theme: 'light', lightTheme: 'clear' }),
  'model-picker-lantern': modelPicker({ theme: 'dark', darkTheme: 'lantern' }),
  'model-picker-narrow': narrow,
  'model-picker-local': localPicker({}),
  'model-picker-local-dark': localPicker({ theme: 'dark' }),
};
