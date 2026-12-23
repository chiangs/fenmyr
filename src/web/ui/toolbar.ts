import { addImages } from '../cards/spotify.ts';
import { $ } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { filterTpl } from '../features/templates.ts';
import { addBoardHere, addFolderHere } from '../library/addHere.ts';
import { openNewProject } from '../library/newProject.ts';
import { readyToRecord } from '../media/devices.ts';
import { fillVideo } from '../media/videoFile.ts';
import { centerWorld } from '../panels/zoomMenu.ts';
import { renderDockHead } from '../proto/dockHead.ts';
import { offerRename } from '../repo/codeFolder.ts';
import { drawOn, enterDraw, exitDraw } from '../tools/draw.ts';
import { endPen, penT, startPen } from '../tools/pen.ts';
import { placeAt, placing, startPlacing, stopPlacing } from '../tools/place.ts';
import { focusScreenBar, startScreen, wfToolOn } from '../tools/screenTool.ts';
import { renderWheel } from '../tools/stamps.ts';
import { openVaultPicker } from '../vault/ask.ts';
import { nudge } from './away.ts';
import { closestTo, elementById, htmlIn } from './dom.ts';
import { closePickers, openTool, PICKER_SEL, pickerOpen } from './pickers.ts';
import { countAsMenu, openLeftOfPanel } from './popover.ts';

// links get a little paste box under the toolbar (the app can't show the browser's prompt)

// ---------- toolbar ----------
// the select arrow: puts down whatever tool you're holding (placing, drawing, the pen, a picker) so you're just selecting and moving. It lights up whenever no other tool is on
export function toPointer() {
  if (penT) endPen(true);
  stopPlacing();
  if (drawOn) exitDraw();
  closePickers();
  syncPointer();
}

/** Any tool but the select arrow: placing, drawing, the pen or a lit tool button. */
export const toolInHand = () =>
  drawOn || !!placing || !!penT || !!$('tools').querySelector('[data-add]:not([data-add="pointer"]).on');

// A tool that opens a picker says whether it shows, worked out from the pickers here, so no route that closes one has to
// remember its button
function syncOpeners() {
  const open = openTool();
  for (const b of htmlIn($('tools'), '[data-add][aria-haspopup]')) {
    const now = String(b.dataset.add === open);
    if (b.getAttribute('aria-expanded') === now) continue;
    b.setAttribute('aria-expanded', now);
    // ··· says it is expanded for a tucked tool's picker (syncMore, in the frame loop), which this wakes
    nudge();
  }
}

function syncPointer() {
  const p = $('tools').querySelector('[data-add="pointer"]');
  if (!p) return;
  $('tools').querySelector('[data-add="draw"]')?.classList.toggle('on', drawOn);
  p.classList.toggle('on', !toolInHand() && !pickerOpen());
}

export function initToolbar() {
  {
    const mo = new MutationObserver(() => {
      syncPointer();
      syncOpeners();
    });
    mo.observe($('tools'), { subtree: true, attributes: true, attributeFilter: ['class'] });
    mo.observe($('drawbar'), { attributes: true, attributeFilter: ['hidden'] });
    for (const picker of document.querySelectorAll(PICKER_SEL))
      mo.observe(picker, { attributes: true, attributeFilter: ['class'] });
  }
  countAsMenu(pickerOpen);

  $('tools').onclick = e => {
    const b = closestTo(e.target, '[data-add]');
    if (!b) return;
    // an inactive tool does nothing, and doesn't put down the tool in hand either
    if (b.getAttribute('aria-disabled') === 'true') return;
    const t = b.dataset.add ?? '';
    if (t === 'pointer') return toPointer();
    if (t === 'pen') return penT ? endPen(true) : startPen();
    if (penT) endPen(true); // picking another tool finishes the pen line, and drawing
    if (drawOn && t !== 'draw') exitDraw();
    if (t === 'vnote') {
      stopPlacing();
      return openVaultPicker();
    }
    if (t === 'image') return $('filePick').click();
    if (t === 'draw') return drawOn ? exitDraw() : enterDraw();
    if (t === 'stamp') {
      const on = !$('stampWheel').classList.contains('on');
      stopPlacing();
      renderWheel();
      openLeftOfPanel($('stampWheel'), b);
      $('stampWheel').classList.toggle('on', on);
      $('mBubble').classList.remove('on');
      return;
    }
    if (t === 'shape' || t === 'coll') {
      const pick = $(t === 'shape' ? 'shapePick' : 'collPick'),
        on = !pick.classList.contains('on');
      stopPlacing();
      openLeftOfPanel(pick, b);
      pick.classList.toggle('on', on);
      $('mBubble').classList.remove('on');
      return;
    }
    if (t === 'tpl') {
      const on = !$('tplPick').classList.contains('on');
      stopPlacing();
      if (on) {
        elementById('tpSearch', HTMLInputElement).value = '';
        filterTpl();
        openLeftOfPanel($('tplPick'), b);
        setTimeout(() => $('tpSearch').focus(), 30);
      }
      $('tplPick').classList.toggle('on', on);
      $('mBubble').classList.remove('on');
      return;
    }
    if (t === 'frame') {
      if (wfToolOn()) return stopPlacing();
      startScreen();
      // a click with no pointer is Enter or Space, and the keyboard follows the tool into its row
      if (e.detail === 0) focusScreenBar();
      return;
    }
    // Enter or Space on the lit Icon places one mid-view, as the Wireframe row's tools do, so the keyboard alone can
    // place an icon
    if (t === 'icon' && e.detail === 0 && placing?.type === 'icon' && !placing.extra.name)
      return placeAt(centerWorld());
    if (t === 'audio') return readyToRecord().then(ok => ok && startPlacing('audio'));
    startPlacing(t);
  };

  const pick = elementById('filePick', HTMLInputElement);
  pick.onchange = () => {
    const fs = [...(pick.files ?? [])],
      tgt = pick.dataset.into;
    delete pick.dataset.into;
    pick.value = '';
    const c = tgt && byId(tgt),
      v = fs.find(f => f.type.startsWith('video/'));
    if (c && c.type === 'video' && v) void fillVideo(c, v);
    else void addImages(fs);
  };

  const nameField = elementById('boardName', HTMLInputElement);
  nameField.oninput = () => {
    session.board.name = nameField.value || 'Untitled board';
    renderDockHead(session.board);
    save();
  };
  nameField.onchange = () => offerRename(session.board);

  $('newBoard').onclick = () => addBoardHere();

  $('newFolder').onclick = () => addFolderHere();

  $('newProject').onclick = () => openNewProject();
}
