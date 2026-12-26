import { text } from './util.ts';

// The names Windows keeps for devices. It takes one for the device whatever ending follows it.
const DEVICE = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?= *(?:\.|$))/i;

/** The name a save dialog starts on, without its ending, from what a person called the thing. The rule is Windows' on
 *  every system, because a file made on one is opened on another. */
export function suggestedName(called: unknown, fallback: string) {
  const name = text(called)
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '-')
    .replace(/[. ]+$/, '');
  // a title of nothing but refused characters is no name either
  return (/[^-]/.test(name) ? name : fallback).replace(DEVICE, '$&_');
}
