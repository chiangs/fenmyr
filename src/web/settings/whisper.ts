import type { SpeechStatus } from '../../shared/ops.ts';
import { $ } from '../core/dom.ts';
import { installCommand } from '../repo/install.ts';
import { closestTo, esc } from '../ui/dom.ts';

// Settings → Connections → whisper.cpp: whether the program that writes recordings out is here, and how to get it.
const REPO = 'https://github.com/ggml-org/whisper.cpp';
const REPO_NAME = 'whisper.cpp on GitHub';
const MODEL: Record<SpeechStatus['model'], string> = {
  ready: 'Speech model downloaded.',
  downloading: 'Speech model downloading…',
  missing:
    'Speech model not downloaded yet. It downloads once, about 140 MB, the first time you write a recording out.',
};
type Found = { speech: SpeechStatus; command: string | null };
let found: Found | null = null;
// why the first check failed, so the row says so where it would go on saying "Checking…"
let failed = '';

const button = (action: string, label: string) => `<button class="set-btn" data-w="${action}">${label}</button>`;

function connected(program: string, model: SpeechStatus['model']) {
  const shown = esc(program),
    words = MODEL[model];
  return `<div class="conn on"><span class="dot"></span>Connected</div><code class="rl-path">${shown}</code><small>${words}</small>`;
}

function repoLink() {
  const name = REPO_NAME,
    glyph = Icon('github', { size: 15 });
  return `<button type="button" class="wh-repo" data-w="repo" aria-label="${name}" data-tip="${name}">${glyph}</button>`;
}

function notFound(command: string | null) {
  const again = button('check', 'Check again'),
    repo = repoLink(),
    head = `<div class="wh-state"><div class="conn"><span class="dot"></span>Not found</div>${again}</div>`;
  // the icon stays with the last word, so it never wraps to a line of its own, where its tooltip runs off a phone
  if (!command)
    return `${head}<small>See the repo for instructions, then check <span class="wh-end">again. ${repo}</span></small>`;
  const shown = esc(command),
    copy = button('copy', 'Copy');
  return `${head}<small>Run this in a terminal, then check again. Or see the repo for <span class="wh-end">instructions. ${repo}</span></small><div class="rl-cmd"><code>${shown}</code>${copy}</div>`;
}

function draw() {
  const el = $('whisperSetup');
  el.onclick = e => {
    const action = closestTo(e.target, '[data-w]')?.dataset.w;
    if (action === 'check') void renderWhisper();
    if (action === 'copy')
      // ignores on purpose: the clipboard can refuse a write, and copying is all the button does
      navigator.clipboard.writeText(found?.command ?? '').catch(() => {});
    if (action === 'repo') Fenmyr.openURL(REPO);
  };
  if (!found) {
    const said = esc(failed),
      again = button('check', 'Check again');
    el.innerHTML = failed ? `<small>${said}</small>${again}` : '<small>Checking…</small>';
    return;
  }
  const { speech, command } = found;
  el.innerHTML = speech.program === null ? notFound(command) : connected(speech.program, speech.model);
}

export async function renderWhisper() {
  failed = '';
  draw();
  try {
    const [speech, command] = await Promise.all([Fenmyr.speechStatus(), installCommand('whisper')]);
    found = { speech, command };
  } catch (e) {
    failed = `Couldn't check just now: ${e instanceof Error ? e.message : String(e)}`;
  }
  draw();
}
