// What every screen of the Repo… dialog is put together from (linkScreens.ts, linkAgainScreens.ts). The dialog in link.ts
// acts on a button by its data-a.
export const button = (action: string, label: string, look = '') =>
  `<button class="set-btn ${look}" data-a="${action}">${label}</button>`;
export const btns = (buttons: string) => `<div class="tdlg-btns">${buttons}</div>`;
export const note = (words: string) => `<p class="set-note">${words}</p>`;
export const CLOSE = button('done', 'Close', 'hot'),
  BACK = button('back', 'Back');
export const CANCEL = button('done', 'Cancel');
