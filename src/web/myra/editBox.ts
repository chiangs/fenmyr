import { DRAFT_MAX } from '../../shared/chat.ts';
import { chatKey } from './chatKeys.ts';

// The box a message is edited in, in its own place in the chat. Only its words can be changed: what went with it goes
// again as it was.

const LATE = 'This goes as a new message now.';

/** `send` is called with words, never without. The keys are those of the box at the bottom, and Esc cancels. */
export function editBox(words: string, act: { send: (words: string) => void; cancel: () => void }) {
  const box = document.createElement('form'),
    text = box.appendChild(document.createElement('textarea')),
    row = box.appendChild(document.createElement('div')),
    note = row.appendChild(document.createElement('small')),
    cancel = row.appendChild(document.createElement('button')),
    send = row.appendChild(document.createElement('button'));
  box.className = 'mc-editing';
  row.className = 'mc-editrow';
  note.setAttribute('role', 'status');
  text.ariaLabel = 'Edit your message';
  text.maxLength = DRAFT_MAX;
  text.value = words;
  cancel.type = 'button';
  cancel.className = 'mc-btn';
  cancel.textContent = 'Cancel';
  cancel.onclick = act.cancel;
  send.className = 'mc-resend';
  text.oninput = () => {
    send.disabled = !text.value.trim();
    // it grows as lines are added, and would push its buttons out of sight
    box.scrollIntoView({ block: 'nearest' });
  };
  box.onkeydown = e => {
    const { type } = chatKey(e, 'text');
    if (type === 'pass') return;
    // the chat closes on Esc and the board has its own Enter
    e.stopPropagation();
    if (type === 'send' || type === 'close') e.preventDefault();
    if (type === 'send') box.requestSubmit(send);
    if (type === 'close') act.cancel();
  };
  box.onsubmit = e => {
    e.preventDefault();
    const now = text.value.trim();
    if (now) act.send(now);
  };
  return { box, text, words: () => text.value.trim() };
}

/** Says whether the box still sends in the message's place, or, once it is too late for that, as a new message. */
export function paintEditBox(box: HTMLElement, late: boolean) {
  const send = box.querySelector('.mc-resend'),
    note = box.querySelector('small');
  if (send) send.textContent = late ? 'Send' : 'Resend';
  if (note) note.textContent = late ? LATE : '';
}
