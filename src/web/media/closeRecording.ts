import { saveBeforeClose, saveNow } from '../core/history.ts';
import { askToLeave } from './leaveRecording.ts';
import { recordingsRunning } from './recordings.ts';

// The window's close button, Ctrl+Q and the Mac menu's Quit all end in the window closing, and Electron lets the page
// cancel that from here without a prompt of its own, so the question is ours. Cancelling a close cancels a quit too.
export function initCloseRecording() {
  addEventListener('beforeunload', e => {
    if (!recordingsRunning().length) return;
    e.preventDefault();
    // Electron cancels the close only when this is set
    e.returnValue = '';
    void closeOnceSaved();
  });
}

// The host holds every close while the page writes the board (src/host/closeFlush.ts), then the page closes the window
// again. That second close reaches beforeunload above, so a running recording still gets its question, and the answer's
// own close goes through the host's hold once more, with nothing left to write.
export async function closeOnceFlushed() {
  await saveBeforeClose();
  closeWindow();
}

function closeWindow() {
  if (window.fenmyrWindow) window.fenmyrWindow.close();
  else window.close();
}

// The stop's save() waits a moment, so the board is written now. By then nothing records, and the window closes at once.
async function closeOnceSaved() {
  if (!(await askToLeave({ type: 'close' }))) return;
  await saveNow();
  closeWindow();
}
