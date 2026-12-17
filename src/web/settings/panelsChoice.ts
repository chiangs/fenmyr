// The Panels row in Settings, Appearance, Look: the theme's own surface, or glass. The groups of Settings that are choices
// are drawn in web/index.html and wired by licenses.ts through their data-seg; this one is drawn here because its first
// word follows the theme, and wired the same way (settings.ts reads 'panels' as the glassPanels flag).
import { $ } from '../core/dom.ts';
import { segHtml } from '../ui/seg.ts';
import { PANELS, settings } from './settings.ts';
import type { Theme } from './themes.ts';

// what the theme's own surface is called: raised for the soft themes, solid for Clear and Lantern, whose panels are opaque
const OWN: Record<Theme['surface'], string> = { raised: 'Raised', solid: 'Solid', glass: 'Glass' };

/** Draws the group into its row, once, before licences.ts wires Settings' choices. */
export function initPanelsChoice() {
  $('panelsSeg').innerHTML = segHtml({
    label: 'Panels',
    value: settings.glassPanels ? PANELS.glass : PANELS.own,
    options: [
      { value: PANELS.own, text: OWN.raised },
      { value: PANELS.glass, text: 'Glass' },
    ],
    attrs: 'data-seg="panels"',
  });
}

/** Names the first choice after the surface of the theme in use. */
export function nameOwnPanels(surface: Theme['surface']) {
  const own = document.querySelector(`#panelsSeg [data-v="${PANELS.own}"]`);
  // settings are applied often, and the group's buttons are watched for a change of size
  if (own && own.textContent !== OWN[surface]) own.textContent = OWN[surface];
}
