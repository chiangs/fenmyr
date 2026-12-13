import { useSyncExternalStore } from 'react';
import { type CardNames, readCardNames } from './engine/cardNames.ts';

// What the board's cards are called, for the cards the flow names, as Fenmyr's preview posts them as `fenmyrCards` when the
// preview starts and whenever a card's name changes. It is none until the first message, and outside Fenmyr always, so a view
// says only that a card said a number. Only the parent window is listened to, and nothing is ever sent back.
let current: CardNames | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

addEventListener('message', e => {
  if (e.source !== parent) return;
  const got = readCardNames(e.data);
  if (got === undefined) return;
  current = got;
  for (const l of listeners) l();
});

export const useCardNames = (): CardNames | null => useSyncExternalStore(subscribe, () => current);
