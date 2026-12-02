import type { SpeechStatus } from '../../shared/ops.ts';
import { $ } from '../core/dom.ts';
import { installCommand } from '../repo/install.ts';
import { closestTo, esc } from '../ui/dom.ts';

// Settings → Connections → whisper.cpp: whether the program that writes recordings out is here, and how to get it.
const REPO = 'https://github.com/ggml-org/whisper.cpp';
const MODEL: Record<SpeechStatus['model'], string> = {
  ready: 'Speech model downloaded.',
  downloading: 'Speech model downloading…',
  missing:
    'Speech model not downloaded yet. It downloads once, about 140 MB, the first time you write a recording out.',
};
type Found = { speech: SpeechStatus; command: string | null };
let found: Found | null = null;

const button = (action: string, label: string) => `<button class="set-btn" data-w="${action}">${label}</button>`;

function connected(program: string, model: SpeechStatus['model']) {
  const shown = esc(program),
    words = MODEL[model],
    again = button('check', 'Check again');
  return `<div class="conn on"><span class="dot"></span>Connected</div><code class="rl-path">${shown}</code><small>${words}</small><div class="gs-btns">${again}</div>`;
}

function notFound(command: string | null) {
  const again = button('check', 'Check again'),
    repo = button('repo', 'whisper.cpp on GitHub ↗'),
    head = '<div class="conn"><span class="dot"></span>Not found</div>';
  if (!command)
    return `${head}<small>Install it from the whisper.cpp project, then check again.</small><div class="gs-btns">${again}${repo}</div>`;
  const shown = esc(command),
    copy = button('copy', 'Copy');
  return `${head}<small>Run this in a terminal, then check again.</small><div class="rl-cmd"><code>${shown}</code></div><div class="gs-btns">${copy}${again}${repo}</div>`;
}

function draw() {
  const el = $('whisperSetup');
  el.onclick = e => {
    const action = closestTo(e.target, '[data-w]')?.dataset.w;
    if (action === 'check') renderWhisper();
    if (action === 'copy') navigator.clipboard.writeText(found?.command ?? '').catch(() => {});
    if (action === 'repo') Fenmyr.openURL(REPO);
  };
  if (!found) {
    el.innerHTML = '<small>Checking…</small>';
    return;
  }
  const { speech, command } = found;
  el.innerHTML = speech.program === null ? notFound(command) : connected(speech.program, speech.model);
}

export async function renderWhisper() {
  draw();
  const [speech, command] = await Promise.all([Fenmyr.speechStatus(), installCommand('whisper')]);
  found = { speech, command };
  draw();
}
