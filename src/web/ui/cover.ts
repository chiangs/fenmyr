/** Whether Settings, a dialog made with showDialog(), setup or the What's new card (it has setup's class) is over the
 *  board. Tab can still leave a cover for a button behind it (#1428). */
export const covered = () => document.querySelector('.settings.on, .tdlg-wrap, .onboard.on') !== null;

/** Listens on the window for the board, and stays quiet under a cover. The event itself goes on as it was, so typing,
 *  copying and pasting in the cover's own fields still work. */
export function onBoard<K extends 'keydown' | 'keyup' | 'paste' | 'copy' | 'cut'>(
  type: K,
  fn: (e: WindowEventMap[K]) => void,
) {
  addEventListener(type, e => {
    if (!covered()) fn(e);
  });
}
