import { isRecord } from '../../shared/model.ts';
import type { ProviderId } from '../../shared/models.ts';
import type { Ops } from '../../shared/ops.ts';
import { call, desktopOnly } from '../hostCall.ts';
import type { RunOn } from './runOn.ts';

type PretendCard = { type: string; id: string; x: number; y: number };
const isPretendCard = (c: unknown): c is PretendCard =>
  isRecord(c) &&
  typeof c.type === 'string' &&
  typeof c.id === 'string' &&
  typeof c.x === 'number' &&
  typeof c.y === 'number';

export const myraOps = {
  usage: () => call('usage'),
  resetUsage: () => call('resetUsage'),
  rewrite: (
    text: string,
    how: string,
    title: string,
    around: string,
    { before = '', after = '', id }: Partial<Pick<Ops['rewrite']['args'], 'before' | 'after' | 'id'>> = {},
    on?: RunOn,
  ) => call('rewrite', { text, how, title, around, before, after, id }, on),
  ask: (
    prompt: string,
    board: Ops['ask']['args']['board'],
    confirmed = false,
    opts: Partial<Ops['ask']['args']> = {},
    on?: RunOn,
  ) => call('ask', { prompt, board, confirmed, ...opts }, on),
  askStop: (id: string) => call('askStop', { id }),
  models: (provider?: ProviderId) => call('models', provider ? { provider } : {}),
  localServer: () => call('localServer'),
  localServerSet: (address: string) => call('localServerSet', { address }),
  transcribe: (audio: string) => call('transcribe', { audio }),
  speechStatus: () => call('speechStatus'),
  higgsQuote: (o?: Ops['higgsQuote']['args'], on?: RunOn) => call('higgsQuote', o ?? {}, on),
  higgsMake: (o: Ops['higgsMake']['args'], on?: RunOn) => call('higgsMake', o, on),
  drawFill: (o: Ops['drawFill']['args'], on?: RunOn) => call('drawFill', o, on),
};

export const myraFallbacks: typeof myraOps = {
  async models() {
    return [];
  },
  localServer: desktopOnly,
  localServerSet: desktopOnly,
  usage: desktopOnly,
  async resetUsage() {
    return true;
  },
  async speechStatus() {
    return { program: null, model: 'missing' };
  },
  async higgsQuote() {
    throw new Error('Higgsfield works in the desktop app');
  },
  async higgsMake() {
    throw new Error('Higgsfield works in the desktop app');
  },
  async drawFill() {
    throw new Error('Drawing illustrations works in the desktop app');
  },
  async transcribe() {
    throw new Error('Writing out voice memos works in the desktop app');
  },
  async rewrite() {
    throw new Error('Myra rewrites text with Claude in the desktop app');
  },
  // the pretend Myra answers on her own, so there is nothing running to stop
  async askStop() {
    return false;
  },
  // a pretend Myra for the browser: she still tidies things up so the canvas can be tried without the app
  async ask(prompt: string, sent: Ops['ask']['args']['board']) {
    await new Promise(r => setTimeout(r, 900));
    const board = { cards: Array.isArray(sent.cards) ? sent.cards.filter(isPretendCard) : [] };
    const notes = board.cards.filter(c => c.type === 'note');
    if (/group|sort|organi[sz]e|tidy/i.test(prompt) && notes.length) {
      const cx = Math.min(...board.cards.map(c => c.x)),
        cy = Math.min(...board.cards.map(c => c.y));
      return JSON.stringify({
        say: `I lined up your ${notes.length} notes into one tidy column. (In the desktop app I'd really sort them by theme with Claude.)`,
        titles: [{ text: 'Sorted', x: cx, y: cy - 90 }],
        move: notes.map((n, i) => ({ id: n.id, x: cx + (i % 3) * 250, y: cy + Math.floor(i / 3) * 170 })),
      });
    }
    return JSON.stringify({
      say: "Here's a little starter set! (This is pretend Myra in the browser. In the desktop app I think with Claude Code.)",
      add: [
        { type: 'note', body: 'What is this for?', color: 'butter' },
        { type: 'note', body: 'Who will see it?', color: 'mint' },
        { type: 'note', body: 'What does done look like?', color: 'lilac' },
      ],
    });
  },
};
