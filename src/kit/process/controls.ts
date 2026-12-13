import { useSyncExternalStore } from 'react';
import saved from './tweaks.json';

// The values of the controls in src/tweaks.json, which the starter's src/tweaks.ts holds for a prototype's own code. The kit
// keeps its own so it imports nothing outside its folder (tests/kitAlone.ts), and speaks to Fenmyr in the same two
// messages: Fenmyr sends `fenmyrTweaks`, every control's value, as the preview starts and whenever one is moved or put
// back; a change made in the preview goes up as `type: 'tweak'`, which Keep these values saves.
type Values = Record<string, unknown>;
const isRecord = (x: unknown): x is Values => typeof x === 'object' && x !== null && !Array.isArray(x);

const listeners = new Set<() => void>();
let values: Values = Object.fromEntries(
  Object.entries(saved).map(([key, control]) => [key, isRecord(control) ? control.value : undefined]),
);
const set = (next: Values) => {
  values = { ...values, ...next };
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

addEventListener('message', e => {
  if (e.source === parent && isRecord(e.data) && isRecord(e.data.fenmyrTweaks)) set(e.data.fenmyrTweaks);
});

export const useControls = (): Values => useSyncExternalStore(subscribe, () => values);

// A control the person changed in the preview: it takes effect here at once, and Fenmyr is told so it can keep it. `own` says
// the value is what the flow itself has, so there is nothing to keep of a control that was never kept.
export function setControl(key: string, value: unknown, own = false) {
  set({ [key]: value });
  parent.postMessage(
    { fenmyrPreview: true, type: 'tweak', key, value: JSON.stringify(value), ...(own ? { own } : {}) },
    '*',
  );
}
