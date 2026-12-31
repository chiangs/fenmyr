import { partWord } from '../../shared/cardTypes.ts';
import type { Card, CardOf } from '../../shared/model.ts';
import { countBadge } from '../cards/collection.ts';
import { cropping } from '../cards/crop.ts';
import { linkMarkup } from '../cards/links.ts';
import { CIC, shapeSVG } from '../cards/shapes.ts';
import { spEmbed } from '../cards/spotify.ts';
import { appState } from '../core/state.ts';
import { tagChips } from '../features/tags.ts';
import { fmtT, MIC, PLAY } from '../media/audio.ts';
import { devName } from '../media/devices.ts';
import { wordsOf } from '../media/transcribe.ts';
import { cams, SPK } from '../media/video.ts';
import { worthAsking } from '../myra/canThink.ts';
import { captureTag } from '../proto/capture.ts';
import { htmlOf } from '../richtext/render.ts';
import { settings } from '../settings/settings.ts';
import { inkPath } from '../tools/ink.ts';
import { pathD } from '../tools/pen.ts';
import { pxSrc } from '../tools/stamps.ts';
import { esc } from '../ui/dom.ts';
import { CARET } from '../ui/dropdown.ts';
import { vaultNoteFull, vaultNoteMarkdown } from '../vault/notes.ts';
import { isLocalFont, useFont } from '../wireframe/tilt.ts';
import { docPill } from './docPill.ts';
import { videoGone, whyGone } from './notIncluded.ts';
import { isTooBig, pictureTooBig } from './pictureGone.ts';
import { skStyle } from './render.ts';

// a piece of markup, or nothing
const when = (on: unknown, html: string) => (on ? html : '');
const cls = (name: string, on: unknown) => (on ? ` ${name}` : '');

function note(c: CardOf<'note'>) {
  const title = esc(c.title || ''),
    text = htmlOf(c),
    mv = cls(`mv-${c.myraMv}`, c.myraMv),
    img = esc(c.myraImg || 'stamps/myra-wave.png'),
    head = c.myra
      ? `<div class="nm-head"><img class="nmyra${mv}" src="${img}" alt=""><div class="note-title">${title}</div></div>`
      : `<div class="note-title">${title}</div>`,
    tags = when((c.tags || []).length, tagChips(c));
  return `${head}<div class="note-body">${text}</div>${tags}`;
}

function stamp(c: CardOf<'stamp'>) {
  const emoji = c.emoji || '⭐',
    src = c.src ? esc(c.src) : pxSrc(emoji),
    shown = esc(emoji),
    face = src ? `<img src="${src}" alt="">` : `<span>${shown}</span>`,
    // a spinning picture would turn its shadow with it, so it keeps the stamp's own (style.css, .edge)
    edge = src && c.mv && c.mv !== 'spin' ? `<img class="edge" src="${src}" alt="" aria-hidden="true">` : '';
  return `<div class="st">${edge}${face}</div>`;
}

const SPOTIFY_LOGO =
  '<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="11" fill="#1ed760"/><path d="M6.6 9.4c3.6-1.1 7.8-.8 11 1M7.2 12.6c3-.9 6.3-.6 9 .9M7.8 15.6c2.4-.6 4.9-.4 7 .8" stroke="#121212" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>';

function spotify(c: CardOf<'spotify'>) {
  const title = esc(c.title || 'Spotify'),
    embed = esc(spEmbed(c)),
    image = esc(c.image),
    art = when(c.image, `<img class="sp-art" src="${image}" alt="">`);
  return (
    `<div class="sp-head">${SPOTIFY_LOGO}<span>${title}</span></div>` +
    `<div class="sp-wrap">${art}<iframe class="sp-frame" data-src="${embed}" src="${embed}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="${title}"></iframe><div class="sp-shield" data-tip="Click to select, then play"></div></div>`
  );
}

// a recorded video: the player, and its written-out words when they're showing
function videoPlayer(c: CardOf<'video'>) {
  const time = fmtT(c.dur || 0),
    muted = cls('off', c.muted),
    hasText = cls('on', c.transcript),
    captions = Icon('captions', { size: 15 }),
    written = wordsOf(c),
    words = esc(written.words),
    waiting = c.transcript ? '' : ' wait',
    notesBtn = when(worthAsking(), '<button data-act="vd-notes">✦ Turn into notes</button>'),
    acts = c.transcript
      ? `<div class="vd-txt-acts">${notesBtn}<button data-act="vd-copy">Copy</button></div>`
      : when(written.canWrite, '<div class="vd-txt-acts"><button data-act="vd-tx">✦ Write it out</button></div>'),
    transcript = when(c.txShown, `<div class="vd-txt"><div class="vd-txt-body${waiting}">${words}</div>${acts}</div>`);
  return (
    `<div class="vd-stage"><video class="vd-v"></video><button class="vd-play" data-act="vd-play" aria-label="Play">${PLAY}</button></div><div class="vd-bar"><button class="vd-pp" data-act="vd-play" aria-label="Play or pause">${PLAY}</button><div class="vd-prog" data-act="vd-seek"><i></i></div><span class="vd-time">${time}</span><button class="vd-mute${muted}" data-act="vd-mute" aria-label="Sound">${SPK}</button><button class="vd-txb${hasText}" data-act="vd-tx" aria-label="Write it out" data-tip="Write it out" data-tip-at="above-end">${captions}</button></div>` +
    transcript
  );
}

// the camera before and while recording
function videoCamera(c: CardOf<'video'>) {
  const cam = cams.get(c.id),
    idle = !c.rec && !c.camErr,
    err = esc(c.camErr),
    notice = c.camErr
      ? `<div class="vd-msg"><b>${err}</b></div>`
      : when(
          c.camRest,
          '<button class="vd-msg vd-wake" data-act="vd-wake"><b>Your camera is resting</b><span>Click to turn it on</span></button>',
        ),
    count = when(c.count, `<div class="vd-count">${c.count}</div>`),
    recDot = when(c.rec && !c.count, '<div class="vd-recdot"><i></i><span class="vd-rtime">0:00</span></div>'),
    camIcon = Icon('camera', { size: 13 }),
    camName = esc(devName(cam?.stream.getVideoTracks()[0], 'Camera')),
    device = when(
      idle && cam,
      `<button class="vd-dev" data-act="vd-dev">${camIcon}<span>${camName}</span>${CARET}</button>`,
    ),
    flipOn = settings.camFlip === false ? '' : 'on',
    flipIcon = Icon('flip'),
    flip = when(
      idle && cam,
      `<div class="vd-look"><button class="${flipOn}" data-act="vd-flip" data-tip="Flip" aria-label="Flip the camera">${flipIcon}</button></div>`,
    ),
    wideOn = c.vert ? '' : 'on',
    tallOn = c.vert ? 'on' : '',
    shape = when(
      idle,
      `<div class="vd-shape"><button data-act="vd-wide" class="${wideOn}"><i class="w"></i>Wide</button><button data-act="vd-tall" class="${tallOn}"><i class="t"></i>Phone</button></div>`,
    ),
    startLabel = c.vert ? 'Record' : 'Start recording',
    fileLabel = c.vert ? Icon('upload', { size: 16 }) : 'Use a video file',
    bar = c.rec
      ? '<button class="vd-stop" data-act="vd-stop"><i></i>Stop</button>'
      : `<button class="vd-start" data-act="vd-start"><span class="rec-dot"></span>${startLabel}</button><button class="vd-file" data-act="vd-file" data-tip="Use a video file" aria-label="Use a video file">${fileLabel}</button>`;
  return (
    `<div class="vd-stage live"><video class="vd-live"></video>${notice}${count}${recDot}${device}${flip}${shape}</div>` +
    `<div class="vd-bar">${bar}</div>`
  );
}

function video(c: CardOf<'video'>) {
  if (c.src || c.notIncluded) return c.src ? videoPlayer(c) : videoGone(c);
  if (c.saving) {
    const pct = Math.round((c.pct || 0) * 100),
      title = esc(c.title || 'Video');
    return `<div class="vd-stage"><div class="vd-msg"><b>Saving your video…</b><span>${pct}%</span></div></div><div class="vd-bar"><span class="vd-title">${title}</span></div>`;
  }
  return videoCamera(c);
}

function voiceMemoReady(c: CardOf<'voiceMemo'>) {
  const title = esc(c.title || 'Voice memo'),
    mic = esc(devName(appState.warm?.getAudioTracks?.()[0], 'Microphone'));
  return `<div class="memo-top"><span class="memo-mic">${MIC}</span><span class="text">${title}</span></div><button class="memo-start" data-act="memo-start"><span class="rec-dot"></span>Start recording</button><button class="memo-dev" data-act="memo-dev">${MIC}<span>${mic}</span>${CARET}</button>`;
}

function voiceMemoRecording(c: CardOf<'voiceMemo'>) {
  const waiting = c.count || c.starting,
    dot = cls('wait', waiting),
    state =
      c.count === 'connecting'
        ? 'Connecting to voice…'
        : c.count
          ? 'Start talking in…'
          : c.starting
            ? 'Starting…'
            : c.paused
              ? 'Paused'
              : 'Recording…',
    soft = cls('soft', typeof c.count === 'string'),
    counting = c.count === 'connecting' ? '<i></i><i></i><i></i>' : c.count || '',
    meter = waiting
      ? `<div class="memo-count${soft}">${counting}</div>`
      : '<canvas class="memo-live" width="520" height="68"></canvas>',
    pause = c.paused ? 'Resume' : 'Pause';
  return `<div class="memo-top"><span class="memo-dot${dot}"></span><b>${state}</b><span class="memo-time">0:00</span></div>${meter}<div class="memo-acts"><button data-act="memo-pause">${pause}</button><button data-act="memo-stop" class="solid">Stop</button></div>`;
}

function voiceMemoRecorded(c: CardOf<'voiceMemo'>) {
  const title = esc(c.title || 'Voice memo'),
    bars = (c.wave || Array(40).fill(0.2))
      .map(v => {
        const h = Math.max(8, v * 100);
        return `<i style="height:${h}%"></i>`;
      })
      .join(''),
    time = fmtT(c.dur || 0),
    waiting = c.transcript ? '' : ' wait',
    written = wordsOf(c),
    words = esc(written.words),
    more = c.transcript
      ? '<button data-act="memo-notes">✦ Turn into notes</button>'
      : when(written.canWrite, '<button data-act="memo-tx">✦ Write it out</button>');
  return (
    `<div class="memo-top"><span class="text">${title}</span></div><div class="memo-row"><button class="memo-play" data-act="memo-play">${PLAY}</button><div class="memo-wave" data-act="memo-seek">${bars}</div><span class="memo-time">${time}</span></div>` +
    `<div class="memo-tx${waiting}">${words}</div><div class="memo-acts"><button data-act="memo-replace">Replace</button>${more}</div>`
  );
}

const voiceMemo = (c: CardOf<'voiceMemo'>) =>
  c.ready && !c.rec && !c.src ? voiceMemoReady(c) : c.rec ? voiceMemoRecording(c) : voiceMemoRecorded(c);

function penShape(c: CardOf<'penShape'>) {
  const d = pathD(c.pts, c.closed, c.radius || 0, c.ow / Math.max(1, c.w)),
    fill = c.closed && c.fill ? c.fill : 'none',
    sw = c.sw ?? 0,
    stroke = c.stroke && sw > 0 ? c.stroke : 'none',
    width = c.sw || 0,
    style = skStyle(c),
    dashes =
      style === 'dash'
        ? ` stroke-dasharray="${c.dl ?? 8} ${c.dg ?? 6}"`
        : style === 'dot'
          ? ` stroke-dasharray="0 ${(c.dg ?? 6) + sw}"`
          : '';
  return `<svg class="pen-shape" viewBox="0 0 ${c.ow} ${c.oh}" preserveAspectRatio="none"><path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dashes} vector-effect="non-scaling-stroke"/></svg>`;
}

function drawing(c: CardOf<'drawing'>) {
  const strokes = inkPath(c.pts, c.pen ?? 'pen', c.size, c.ink, true);
  return `<svg viewBox="0 0 ${c.ow} ${c.oh}" preserveAspectRatio="none">${strokes}</svg>`;
}

function box(c: CardOf<'box'>) {
  const icon = Icon('image'),
    label = esc(c.img),
    spot = when(c.img && !c.src, `<div class="bx-ph">${icon}<span class="bx-l">${label}</span></div>`);
  return `<div class="bx"></div>${spot}`;
}

function font(c: CardOf<'font'>) {
  const f = esc(c.font || 'Figtree'),
    where = isLocalFont(c.font) ? 'On your computer' : 'Google Fonts',
    sample = esc(c.sample || 'The quick brown fox jumps over the lazy dog'),
    tip = `Double-click to type your own ${partWord('font', 'sample')}`;
  useFont(c.font);
  return `<div class="fs-aa" style="font-family:'${f}', system-ui">Aa</div><div class="fs-meta"><b>${f}</b><span class="fs-src">${where}</span></div><div class="fs-sample text" data-tip="${tip}" style="font-family:'${f}', system-ui">${sample}</div>`;
}

function collection(c: CardOf<'collection'>) {
  const name = esc(c.name),
    heads = when(c.kanban, '<div class="kb-heads"></div>'),
    empty = when(!(c.kids || []).length && !c.kanban, '<div class="collection-empty">Drop cards here</div>'),
    badge = when(!!c.count && c.head !== false, countBadge((c.kids || []).length));
  return `<div class="collection-header"><span class="text">${name}</span>${badge}</div><div class="collection-paper"></div>${heads}${empty}`;
}

// the crop box while cropping, placed as fractions of the picture
function cropUi(b: { x: number; y: number; w: number; h: number }, corners: string) {
  const left = b.x * 100,
    top = b.y * 100,
    width = b.w * 100,
    height = b.h * 100;
  return `<div class="crop-ui"><div class="crop-box" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%">${corners}</div></div>`;
}

// a crop shows a window onto the picture: the picture is scaled up and shifted so only the kept part shows
function image(c: CardOf<'image'>) {
  if (c.src && isTooBig(c.src)) return pictureTooBig();
  const k = !c.cropEdit && c.crop,
    st = k
      ? `position:absolute;width:${100 / k.w}%;height:${100 / k.h}%;left:${(-k.x / k.w) * 100}%;top:${(-k.y / k.h) * 100}%;object-fit:fill;border-radius:0`
      : '',
    b = c.cropEdit && cropping ? cropping.box : null,
    corners = ['nw', 'ne', 'sw', 'se'].map(h => `<i data-h="${h}"></i>`).join(''),
    ui = b ? cropUi(b, corners) : '',
    src = esc(c.src),
    palette = Icon('palette', { size: 16 }),
    pull = when(!c.cropEdit, `<button class="chip" data-act="colors">${palette}<span>Pull colours</span></button>`),
    tag = captureTag(c);
  return `<div class="imgwrap"><img src="${src}" alt="" style="${st}">${ui}</div>${tag}${pull}`;
}

function vaultNote(c: CardOf<'vaultNote'>) {
  const gone = c.blocked || c.missing || c.notIncluded,
    back = c.side === 'back',
    full = vaultNoteFull.get(c.id),
    sm = c.props ?? [],
    notebook = Icon('notebook'),
    title = esc(c.title || 'Note'),
    flipTip = back
      ? `Show the ${partWord('vaultNote', 'title')} and ${partWord('vaultNote', 'tags')}`
      : 'Show the content',
    refresh = Icon('refresh'),
    head = `<div class="vn-head">${notebook}<span class="vn-title text">${title}</span><button class="vn-flip" data-act="vn-flip" data-tip="${flipTip}" aria-label="${flipTip}">${refresh}</button></div>`,
    fullLabel = full ? 'Show less' : 'Show full text',
    open = Icon('open'),
    fullBtn = when(back && !gone, `<button class="vn-btn" data-act="vn-full">${fullLabel}</button>`),
    foot = `<div class="vn-foot">${fullBtn}<button class="vn-btn" data-act="vn-open" data-tip="Open in Obsidian">${open}<span>Obsidian</span></button></div>`;
  if (gone) {
    const why = whyGone(c);
    return `${head}<div class="vn-gone text">${why}</div>${foot}`;
  }
  if (!back) {
    const tags = (c.tags ?? [])
        .slice(0, 6)
        .map(t => {
          const tag = esc(t);
          return `<i>#${tag}</i>`;
        })
        .join(''),
      props = sm
        .slice(0, 5)
        .map(([k, v]) => {
          const key = esc(k),
            value = esc(v);
          return `<span><em>${key}</em>${value}</span>`;
        })
        .join(''),
      tagRow = when(tags, `<div class="vn-tags">${tags}</div>`),
      propRow = when(props, `<div class="vn-props text">${props}</div>`);
    return `${head}${tagRow}${propRow}<div class="vn-fill"></div>${foot}`;
  }
  const md = full ? vaultNoteMarkdown(full.body) : '',
    cut = when(full?.truncated, '<p class="vn-cut">That is the first part. The rest is in the note.</p>'),
    excerpt = esc(c.excerpt || ''),
    body = full ? `<div class="vn-md text">${md}${cut}</div>` : `<div class="vn-ex text">${excerpt}</div>`;
  return `${head}${body}${foot}`;
}

function checklist(c: CardOf<'checklist'>) {
  const title = esc(c.title),
    close = Icon('close'),
    items = (c.items || [])
      .map((it, i) => {
        const done = it.done ? 'done' : '',
          checked = it.done ? 'checked' : '',
          words = esc(it.t);
        return `<li class="${done}" data-i="${i}"><input type="checkbox" ${checked}><span>${words}</span><button class="li-x" data-act="item-x" data-tip="Remove" aria-label="Remove this item">${close}</button></li>`;
      })
      .join('');
  return `<div class="checklist-title">${title}</div><ul>${items}</ul><button class="add-item" data-act="item">+ add</button>`;
}

function colour(c: CardOf<'colour'>) {
  const shown = esc(c.name || c.hex.toUpperCase()),
    hex = esc(c.hex.toUpperCase()),
    name = when(!c.hideName, `<b>${shown}</b>`),
    code = when(!c.hideHex, `<span>${hex}</span>`);
  return `<div class="chipcol"></div><div class="hex">${name}${code}</div>`;
}

// the words-only cards, with the class their text sits in
const textCard = (cls: string, text: string | undefined) => {
  const words = esc(text);
  return `<div class="${cls}">${words}</div>`;
};

export function inner(c: Card): string {
  switch (c.type) {
    case 'note':
      return note(c);
    case 'doc':
      return docPill(c);
    case 'canvas': {
      const title = esc(c.title);
      return `<div class="cv-head">${CIC.canvas}<span class="text">${title}</span></div><div class="cv-prev"><em>empty canvas</em></div>`;
    }
    case 'shape':
      return shapeSVG(c) + textCard('text', c.text || '');
    case 'stamp':
      return stamp(c);
    case 'spotify':
      return spotify(c);
    case 'video':
      return video(c);
    case 'voiceMemo':
      return voiceMemo(c);
    case 'penShape':
      return penShape(c);
    case 'drawing':
      return drawing(c);
    case 'screen': {
      const name = esc(c.name || 'Screen');
      return `<div class="screen-paper"></div><div class="screen-name">${name}</div>`;
    }
    case 'section': {
      // a sketch's section starts with no name, so the tag shows its Name placeholder
      const name = esc(c.look === 'sketch' ? c.name : c.name || 'Section');
      return `<div class="sec-glass"></div><div class="sec-name"><span class="text">${name}</span></div>`;
    }
    case 'box':
      return box(c);
    case 'font':
      return font(c);
    case 'icon':
      return Icon(c.icon || 'star', { cls: 'ci', fill: !!c.fill && c.fill !== 'none' });
    case 'text':
      return textCard('text tx', c.text || '');
    case 'collection':
      return collection(c);
    case 'bigTitle':
      return textCard('text', c.text);
    case 'image':
      return image(c);
    case 'vaultNote':
      return vaultNote(c);
    case 'link':
      return linkMarkup(c);
    case 'checklist':
      return checklist(c);
    case 'colour':
      return colour(c);
  }
  return '';
}
