// The rows of Myra's model menu and of the two flyouts it opens, as markup. modelPicker.ts says what each one does.
import type { LocalFigures } from '../../shared/localFigures.ts';
import { noteFor } from '../../shared/localJobs.ts';
import type { ModelEntry } from '../../shared/models.ts';
import { esc } from '../ui/dom.ts';

const HERE = 'These run on this computer, through Ollama. Nothing they are sent leaves it.';

export const keyHtml = (key: string) => `<span class="mm-key">${key}</span>`;

/** A row of any of the menus: a radio with its tick, its name and what ends it, which is a key or a note. */
export function radioRow(attrs: string, on: boolean, name: string, end = '') {
  const tick = on ? '✓' : '',
    checked = String(on);
  return `<button type="button" role="menuitemradio" aria-checked="${checked}" ${attrs}><span class="dm-ck">${tick}</span><span class="mm-name">${name}</span>${end}</button>`;
}

export type Fly = 'effort' | 'local';
/** A row that opens a flyout, with what is chosen in it. `picked`: the model chosen is in there, so it has the tick. `off`:
 *  why it opens nothing. */
export function openerRow(fly: Fly, name: string, value: string, { picked = false, off = '' } = {}) {
  const tick = picked ? '✓' : '',
    why = off ? `aria-disabled="true" data-tip="${esc(off)}"` : '',
    here = picked ? 'data-picked' : '',
    caret = Icon('caret-right', { size: 10 }),
    said = esc(value);
  return `<button type="button" role="menuitem" class="mm-${fly}" data-fly="${fly}" aria-haspopup="menu" aria-expanded="false" ${why} ${here}><span class="dm-ck">${tick}</span><span class="mm-name">${name}</span><span class="mm-val">${said}</span>${caret}</button>`;
}

const sizeOf = (bytes: number) => {
  const gb = bytes / 1e9;
  return `${gb < 10 ? Math.round(gb * 10) / 10 : Math.round(gb)} GB`;
};

type LocalRow = { entry: ModelEntry; away?: true };
const AWAY = { words: 'Not available now', usable: false };

// A name can be longer than its row, so the tip has all of it
function localRow({ entry, away }: LocalRow, i: number, on: boolean, figures: LocalFigures) {
  const note = away ? AWAY : noteFor(entry, figures),
    facts = [entry.quant, entry.bytes === undefined ? undefined : sizeOf(entry.bytes)].filter(Boolean).join(' · '),
    tip = esc([entry.name, facts].filter(Boolean).join('\n')),
    off = note?.usable === false ? 'aria-disabled="true"' : '',
    end = note ? `<span class="mm-note">${note.words}</span>` : '';
  return radioRow(`data-local="${i}" data-tip="${tip}" ${off}`, on, esc(entry.name), end);
}

/** The flyout of the models on this computer. `chosen` is the id of the one Myra runs on, if it is one of them. One that is
 *  `away` is chosen and not listed. */
export function localHtml(models: readonly LocalRow[], chosen: string | undefined, figures: LocalFigures) {
  const rows = models.map((m, i) => localRow(m, i, m.entry.id === chosen, figures)).join('');
  return `<p id="mcModelHelp">${HERE}</p>${rows}`;
}
