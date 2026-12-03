import { appState } from '../core/state.ts';
import { GUIDE } from '../myra/chat.ts';
import { showConnections } from '../myra/helpers.ts';
import { setFlag, settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { child, closestTo } from '../ui/dom.ts';
import { showDialog } from '../ui/popover.ts';

// What a prototype needs that this computer lacks. Myra builds with Claude Code, and only while her thinking is on.
type Need = { kind: 'thinkingOff' } | { kind: 'noClaude' };
type Choice = 'think' | 'guide' | 'recheck' | 'cancel';

// Claude Code counts as missing until the first check has found it
function missing(): Need | null {
  if (!settings.ai) return { kind: 'thinkingOff' };
  if (appState.haveClaude !== true) return { kind: 'noClaude' };
  return null;
}

const button = (c: Choice, label: string, hot = false) => {
  const cls = hot ? 'set-btn hot' : 'set-btn';
  return `<button type="button" class="${cls}" data-need="${c}">${label}</button>`;
};

function wordsFor(n: Need): { text: string; buttons: string } {
  switch (n.kind) {
    case 'thinkingOff':
      return {
        text: 'My thinking is off. I build prototypes with Claude Code, so I need it on before we start.',
        buttons: button('cancel', 'Cancel') + button('think', 'Turn on my thinking', true),
      };
    case 'noClaude':
      return {
        text: 'I build prototypes with Claude Code, and I can’t find it on this computer.',
        buttons:
          button('cancel', 'Cancel') +
          button('recheck', 'Check again') +
          button('guide', 'Show me how to connect', true),
      };
    default: {
      const unhandled: never = n;
      return unhandled;
    }
  }
}

// Before a prototype's project, repo, folder or board is made. True when nothing is missing, so the caller goes on now.
// Otherwise one dialog says what is missing and the caller stops; `then` runs once it is put right, and comes back
// here, so turning thinking on with Claude Code also missing shows the second dialog. Cancel makes nothing.
export function readyToBuild(then: () => unknown): boolean {
  const need = missing();
  if (!need) return true;
  const { text, buttons } = wordsFor(need);
  const d = showDialog(
    `<div class="tdlg pn" role="dialog" aria-modal="true" aria-labelledby="pnSay"><p class="pn-say" id="pnSay">${text}</p><div class="tdlg-btns">${buttons}</div></div>`,
  );
  child(d, '.set-btn.hot').focus();
  const goOn = () => {
    d.remove();
    then();
  };
  const recheck = async (b: HTMLButtonElement) => {
    b.disabled = true;
    await showConnections(true);
    b.disabled = false;
    if (appState.haveClaude) goOn();
  };
  d.onclick = e => {
    if (e.target === d) return d.remove();
    const b = closestTo(e.target, '[data-need]', HTMLButtonElement);
    switch (b?.dataset.need) {
      case 'cancel':
        return d.remove();
      case 'think':
        setFlag('ai', true);
        applySettings();
        return goOn();
      case 'guide':
        return Fenmyr.openURL(GUIDE);
      case 'recheck':
        return recheck(b);
    }
  };
  d.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') d.remove();
  };
  return false;
}
