import type {} from '../shared/bridgeWindow.ts';
import type { TestHooks } from './app/testHooks.ts';
import type { FenmyrApi } from './bridge.ts';
import type { DocxBundle, EditorBundle } from './docs/editorTypes.ts';
import type { TimerLine } from './features/timer.ts';
import type { Goo as makeGoo } from './goo.ts';
import type { BirthdayDue, BirthdayLine } from './myra/birthday.ts';
import type { Phone } from './platform/phone.ts';

declare global {
  function Icon(name: string, opts?: { size?: number; cls?: string; title?: string; fill?: boolean }): string;
  function hydrateIcons(root?: ParentNode): void;
  function iconKnown(name: string): boolean;
  function iconClosed(name: string): boolean;
  function iconList(): { name: string; kw: string }[];
  interface Window {
    __boardsChanged?: () => unknown;
    // the host named boards in a linked repo whose file another program changed (repo/readIn.ts)
    __outsideEdits?: (data: unknown) => void;
    // Only a launch with --fenmyr-test has it (testHooks.ts). Typed as always there because only the tests read it,
    // and they always launch with the flag; the app's own code must not read it.
    __fenmyr: TestHooks;
    // set from the Myra setting: calm keeps her still, muted (calmest) also softens her colours
    myraCalm?: boolean;
    myraMuted?: boolean;
    // what Myra is called, if someone renamed her
    myraName?: string;
    Goo: typeof makeGoo;
    __phone?: Phone;
    // the doc editor and Word export, once their scripts have loaded
    FenmyrEditor?: EditorBundle;
    FenmyrDocx?: DocxBundle;
    // tests set the clock, whether the window counts as focused, and the model's birthday and timer lines
    __bdNow?: number | string | null;
    __bdFocus?: boolean | null;
    __birthdayLineStub?: ((due: BirthdayDue) => Promise<BirthdayLine>) | null;
    __timerLineStub?: ((kind: 'warn' | 'done', t: unknown) => Promise<TimerLine>) | null;
    Fenmyr: FenmyrApi;
  }
  const Fenmyr: FenmyrApi;
  const Goo: typeof makeGoo;
}
