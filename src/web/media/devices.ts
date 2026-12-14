import type { CardOf } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { clamp } from '../core/base.ts';
import { cardsEl } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { appState, session, stillOn } from '../core/state.ts';
import type { MenuItem } from '../features/export.ts';
import { boardMenu } from '../features/export.ts';
import { ask } from '../myra/chat.ts';
import { removeSelected } from '../myra/helpers.ts';
import { say } from '../myra/say.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { cardEl, esc } from '../ui/dom.ts';
import { fmtT, live, PAUSE, PLAY, players, warmMic, warmT } from './audio.ts';
import { keptSrc } from './keep.ts';
import { addRecording, dropRecording } from './recordings.ts';
import { offerToWrite, transcribe } from './transcribe.ts';
import { privacy } from './video.ts';

type VoiceMemoCard = CardOf<'voiceMemo'>;
type DeviceKind = [kind: MediaDeviceKind, title: string, setting: 'micId' | 'camId'];
const errorName = (e: unknown) => (e instanceof Error ? e.name : '');

// ---------- which camera and microphone: the person picks, Myra remembers, and falls back to the default if one is unplugged ----------
const micC = () => (settings.micId ? { deviceId: { exact: settings.micId } } : true);

export const stopTracks = (stream: MediaStream) => {
  for (const t of stream.getTracks()) t.stop();
};

export async function openMedia(video: boolean) {
  const want = () => ({
    audio: micC(),
    video: video
      ? {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          ...(settings.camId ? { deviceId: { exact: settings.camId } } : {}),
        }
      : false,
  });
  try {
    return await navigator.mediaDevices.getUserMedia(want());
  } catch (e) {
    if (!/Overconstrained|NotFound|NotReadable/.test(errorName(e)) || !(settings.micId || settings.camId)) throw e;
    delete settings.micId;
    delete settings.camId;
    applySettings();
    return navigator.mediaDevices.getUserMedia(want());
  }
}

export const devName = (track: { label?: string } | null | undefined, fallback: string) =>
  (track?.label || fallback)
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
    .replace(/^(Default|Communications) - /, '')
    .trim() || fallback;

const deviceLabel = (on: boolean, name: string) => {
  const tick = on ? '✓' : '',
    shown = esc(name);
  return `<span class="dm-ck">${tick}</span>${shown}`;
};

// the little menu: cameras (for video) and microphones, the one in use checked
export async function devicePick(e: MouseEvent, kinds: DeviceKind[], onPick: () => unknown) {
  let list: MediaDeviceInfo[] = [];
  try {
    list = await navigator.mediaDevices.enumerateDevices();
    // ignores on purpose: a list that can't be read shows no devices
  } catch (_er) {}
  const items: MenuItem[] = [];
  for (const [kind, title, key] of kinds) {
    const ds = list.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'communications');
    if (!ds.length) continue;
    if (items.length) items.push('-');
    items.push({ label: `<span class="dm-h">${title}</span>`, run: () => {} });
    const def = ds.find(d => d.deviceId === 'default'),
      cur =
        settings[key] ||
        ((def && ds.find(d => d.deviceId !== 'default' && d.groupId === def.groupId)) || def || ds[0])?.deviceId; // "default" is a stand-in: check the real device behind it
    ds.filter(d => !(d.deviceId === 'default' && ds.length > 1)).forEach(d => {
      items.push({
        label: deviceLabel(d.deviceId === cur, devName(d, title)),
        run: () => {
          settings[key] = d.deviceId;
          applySettings();
          onPick();
        },
      });
    });
  }
  if (!items.length) items.push({ label: 'No devices found', run: () => {} });
  boardMenu(e, items);
}

export async function readyToRecord() {
  if (appState.micOK) {
    if (!appState.warm)
      try {
        warmMic(await openMedia(false));
        // ignores on purpose: warming the microphone only saves a moment, and starting to record asks for it again
      } catch (_e) {}
    return true;
  }
  try {
    warmMic(await openMedia(false));
  } catch (_e) {
    say(`Fenmyr needs the microphone for voice memos. Turn it on in ${privacy('Microphone')}, then try again ✦`, 10000);
    return false;
  }
  appState.micOK = true;
  return true;
}

async function record(c: VoiceMemoCard) {
  let stream = appState.warm?.active ? appState.warm : null;
  appState.warm = null;
  clearTimeout(warmT);
  const boardId = session.board.id;
  try {
    if (!stream) stream = await openMedia(false);
  } catch (_e) {
    if (!stillOn(boardId)) return;
    say(`I can't hear you yet. Let Fenmyr use the microphone (${privacy('Microphone')}), then try again.`, 9000);
    if (!c.src) {
      session.sel = new Set([c.id]);
      removeSelected();
    }
    return;
  }
  // the microphone was asked for on a board that has been left while it was allowed: nothing records for a card not here
  if (!stillOn(boardId)) return stopTracks(stream);
  const chunks: Blob[] = [],
    recorder = new MediaRecorder(stream),
    ac = new AudioContext(),
    an = ac.createAnalyser();
  an.fftSize = 256;
  ac.createMediaStreamSource(stream).connect(an);
  const saved = Promise.withResolvers<void>(),
    L = { recorder, stream, ac, start: Date.now(), paused: 0, pausedAt: 0, saved: saved.promise, stopping: false };
  live.set(c.id, L);
  addRecording({
    card: c.id,
    board: session.board.id,
    kind: 'voiceMemo',
    // once the recorder has stopped it is gone from `live` and its handler is saving: waiting for that is all there is left
    stop: () => (live.has(c.id) ? stopMemo(c) : saved.promise),
    discard: () => {
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
      stopTracks(stream);
      ac.close();
      live.delete(c.id);
      dropRecording(c.id);
      saved.resolve();
    },
  });
  c.rec = true;
  c.ready = false;
  c.paused = false;
  c.starting = true;
  renderCard(c);
  selectOnly([c.id]);
  recorder.onstart = () => {
    c.starting = false;
    L.start = Date.now();
    renderCard(c);
  }; // only say "Recording…" once it's really listening
  recorder.ondataavailable = e => chunks.push(e.data);
  recorder.onstop = async () => {
    try {
      stopTracks(stream);
      ac.close();
      live.delete(c.id);
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/mp4' }),
        url = await new Promise<string>(r => {
          const fr = new FileReader();
          fr.onload = () => r(String(fr.result));
          fr.readAsDataURL(blob);
        });
      let wave: number[] = [],
        dur = (Date.now() - L.start - L.paused) / 1000;
      try {
        const buf = await new AudioContext().decodeAudioData(await blob.arrayBuffer()),
          d = buf.getChannelData(0),
          n = 44,
          step = Math.floor(d.length / n);
        dur = buf.duration;
        for (let i = 0; i < n; i++) {
          let m = 0;
          for (let j = i * step; j < (i + 1) * step; j += 16) m = Math.max(m, Math.abs(d[j] ?? 0));
          wave.push(m);
        }
        const top = Math.max(...wave, 0.01);
        wave = wave.map(v => +(v / top).toFixed(2));
      } catch (_e) {
        wave = Array(44).fill(0.3);
      }
      const when = new Date(),
        src = await keptSrc(url);
      Object.assign(c, {
        rec: false,
        paused: false,
        src,
        dur,
        wave,
        txNote: '',
        title:
          c.title ||
          `Voice memo · ${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`,
      });
      // the words belonged to the recording this one replaces
      delete c.transcript;
      renderCard(c);
      save();
      void offerToWrite(c);
    } finally {
      // listed until the card holds the recording, so leaving the board in the meantime still waits for it
      dropRecording(c.id);
      saved.resolve();
    }
  };
  // count 3·2·1 right away while the mic wakes up in the background; recording starts on "go" once real sound is coming in
  void (async () => {
    const buf = new Uint8Array(an.fftSize),
      awake = () => {
        an.getByteTimeDomainData(buf);
        return buf.some(v => Math.abs(v - 128) > 1);
      };
    for (const n of [3, 2, 1]) {
      c.count = n;
      renderCard(c);
      await new Promise(r => setTimeout(r, 650));
      if (!live.has(c.id)) return;
    }
    const t0 = Date.now();
    if (!awake()) {
      c.count = 'connecting';
      renderCard(c);
    }
    while (!awake() && Date.now() - t0 < 8000) {
      await new Promise(r => setTimeout(r, 60));
      if (!live.has(c.id)) return;
    }
    c.count = 0;
    recorder.start(250);
  })();
  const cv = () => {
      const el = cardsEl.querySelector(`[data-id="${c.id}"] .memo-live`);
      return el instanceof HTMLCanvasElement ? el : null;
    },
    data = new Uint8Array(an.frequencyBinCount);
  (function draw() {
    if (!live.has(c.id)) return;
    const el = cardEl(c.id),
      canvas = cv();
    if (canvas) {
      // the canvas matches the size it's shown at, so the bars grow with the card instead of stretching
      const W = Math.round(canvas.clientWidth * 2),
        H = Math.round(canvas.clientHeight * 2);
      if (W && H && (canvas.width !== W || canvas.height !== H)) {
        canvas.width = W;
        canvas.height = H;
      }
      const g = canvas.getContext('2d');
      an.getByteTimeDomainData(data);
      if (!g) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#e88a24';
      const step = canvas.width / 44,
        bw = step * 0.58,
        r = Math.min(bw / 2, 6);
      for (let i = 0; i < 44; i++) {
        const v = Math.abs((data[Math.floor((i * data.length) / 44)] ?? 128) - 128) / 128,
          h = Math.min(canvas.height, Math.max(bw, v * canvas.height * 2.2));
        g.beginPath();
        g.roundRect(i * step, (canvas.height - h) / 2, bw, h, r);
        g.fill();
      }
    }
    const t = el?.querySelector('.memo-time');
    if (t && !c.paused) t.textContent = fmtT((Date.now() - L.start - L.paused) / 1000);
    // animates in JS: the recording meter is drawn on a canvas from the microphone, a frame at a time
    requestAnimationFrame(draw);
  })();
}

// Stops a memo and resolves once its card holds the recording. One that never began (still counting, or waiting for sound)
// has nothing to save and goes back to ready at once.
function stopMemo(c: VoiceMemoCard): Promise<void> {
  const L = live.get(c.id);
  if (!L) return Promise.resolve();
  if (L.recorder.state !== 'inactive' || L.stopping) {
    // a second press while the stop handler is on its way waits for it too, and is no stop before it began
    L.stopping = true;
    if (L.recorder.state !== 'inactive') L.recorder.stop();
    return L.saved;
  }
  stopTracks(L.stream);
  L.ac.close();
  live.delete(c.id);
  dropRecording(c.id);
  c.rec = false;
  c.count = 0;
  c.starting = false;
  if (!c.src) c.ready = true;
  renderCard(c);
  save();
  return Promise.resolve();
}

export function voiceMemoAct(c: VoiceMemoCard, act: string, e?: MouseEvent) {
  const L = live.get(c.id),
    el = cardEl(c.id);
  if (act === 'memo-stop' && L) void stopMemo(c);
  if (act === 'memo-pause' && L && L.recorder.state === 'inactive') return;
  if (act === 'memo-pause' && L) {
    if (c.paused) {
      L.recorder.resume();
      L.paused += Date.now() - L.pausedAt;
    } else {
      L.recorder.pause();
      L.pausedAt = Date.now();
    }
    c.paused = !c.paused;
    renderCard(c);
  }
  if (act === 'memo-start') {
    void readyToRecord().then(ok => {
      if (ok) void record(c);
    });
    return;
  }
  if (act === 'memo-tx') {
    // her offer can outlast the card's button, and the words there may since have been corrected by hand
    if (!c.transcript) void transcribe(c);
    return;
  }
  if (act === 'memo-dev' && e) {
    const boardId = session.board.id;
    void devicePick(e, [['audioinput', 'Microphone', 'micId']], async () => {
      if (appState.warm) {
        stopTracks(appState.warm);
        appState.warm = null;
      }
      await readyToRecord();
      if (stillOn(boardId)) renderCard(c);
    });
    return;
  }
  if (act === 'memo-replace') {
    players.get(c.id)?.pause();
    players.delete(c.id);
    void record(c);
  }
  if (act === 'memo-notes')
    void ask(
      `This is a voice memo I recorded (card ${c.id}). Turn it into short notes on the board, placed just to the right of that card, grouped if there are a few ideas:\n"${c.transcript}"`,
    );
  if (act === 'memo-play' || act === 'memo-seek') {
    let p = players.get(c.id);
    if (!p) {
      p = new Audio(c.src);
      players.set(c.id, p);
    }
    if (act === 'memo-seek' && e) {
      const wave = el?.querySelector('.memo-wave');
      if (!wave) return;
      const r = wave.getBoundingClientRect();
      p.currentTime = clamp((e.clientX - r.left) / r.width, 0, 1) * (c.dur || p.duration || 0);
      if (p.paused) p.play();
    } else if (p.paused) p.play();
    else p.pause();
    const tick = () => {
      const e2 = cardEl(c.id);
      if (!e2) return;
      const f = (p.currentTime || 0) / (c.dur || p.duration || 1);
      e2.querySelectorAll('.memo-wave i').forEach((b, i, all) => {
        b.classList.toggle('past', i / all.length < f);
      });
      const time = e2.querySelector('.memo-time'),
        pb = e2.querySelector('.memo-play');
      if (time) time.textContent = `${fmtT(p.currentTime || 0)} / ${fmtT(c.dur || 0)}`;
      if (!pb) return;
      pb.innerHTML = p.paused ? PLAY : PAUSE;
      pb.classList.toggle('on', !p.paused);
      // animates in JS: the played-so-far bars and the time follow the audio element's clock, which CSS can't read
      if (!p.paused) requestAnimationFrame(tick);
    };
    p.onended = tick;
    requestAnimationFrame(tick);
  }
}
