import { $ } from '../core/dom.ts';

// The popups that open from a tool in the toolbar, each with the tool that opens it. A picker says it is open with `on`, and
// the tool's `aria-expanded` follows it (src/web/ui/toolbar.ts), so no route that closes a picker has to remember the button.
const PICKERS: Record<string, string> = {
  collPick: 'coll',
  shapePick: 'shape',
  tplPick: 'tpl',
  stampWheel: 'stamp',
  stampPick: 'stamp',
};
const IDS = Object.keys(PICKERS);

/** The five pickers as one selector, for a rule that must leave them out or take them in. */
export const PICKER_SEL = IDS.map(id => `#${id}`).join(', ');

const isOpen = (id: string) => $(id)?.classList.contains('on') === true;

/** Whether any picker shows. */
export const pickerOpen = () => IDS.some(isOpen);

/** The id of the tool whose picker shows, or null. */
export const openTool = () => {
  const id = IDS.find(isOpen);
  return id === undefined ? null : (PICKERS[id] ?? null);
};

/** Closes every picker. */
export function closePickers() {
  for (const id of IDS) $(id)?.classList.remove('on');
}
