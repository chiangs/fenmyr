// The one dropdown (DESIGN.md's Dropdown). CARET is the mark every button that opens a list draws, an empty element that
// web/style.css draws as a chevron in the soft ink, the shape a select's own icon is drawn in too.
export const CARET = '<i class="dd-caret" aria-hidden="true"></i>';

// A select's list is drawn in the page, not by the system, so a key pressed in it reaches the page's own keys: Esc would close
// the Settings, setup or dialog the select is in as well, and a letter typed to find an option would be a shortcut. Every key
// pressed while a list is open is the list's, so it stops here, before them, and the select still does what the key asks.
export function initDropdowns() {
  window.addEventListener(
    'keydown',
    e => {
      if (e.target instanceof Element && e.target.closest('select')?.matches(':open')) e.stopPropagation();
    },
    true,
  );
}
