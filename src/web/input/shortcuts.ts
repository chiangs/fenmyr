import { obKeys } from '../app/onboarding.ts';
import { tourKeys } from '../app/tour.ts';
import { copyCards, lastClip, pasteCards, writeClip } from '../canvas/clipboard.ts';
import { fit } from '../canvas/handles.ts';
import { lockSet, toggleLock } from '../canvas/lock.ts';
import { renderCard } from '../canvas/render.ts';
import { backToCard, selectOnly, selectWire } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { cropping, endCrop } from '../cards/crop.ts';
import { copyOf, tilt, uid } from '../core/base.ts';
import { $, stage } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { closeDoc, docCard } from '../docs/editor.ts';
import { endEdit } from '../edit/editing.ts';
import { startFind } from '../features/find.ts';
import { capture, setFocus } from '../features/focus.ts';
import { closeHome, homeAt } from '../library/home.ts';
import { readyToRecord } from '../media/devices.ts';
import { chatOpen, myraOpen } from '../myra/chatWindow.ts';
import { removeSelected } from '../myra/helpers.ts';
import { wonderIfEmpty } from '../myra/perch.ts';
import { zoomFit, zoomStep, zoomTo } from '../panels/zoomMenu.ts';
import { closeSettings } from '../settings/colors.ts';
import { drawOn, enterDraw, exitDraw } from '../tools/draw.ts';
import { drawPen, endPen, penT, startPen } from '../tools/pen.ts';
import { addCard, drawVec, endVec, refit, vec, vecCard } from '../tools/penEdit.ts';
import { placing, startPlacing, stopPlacing } from '../tools/place.ts';
import { startScreen } from '../tools/screenTool.ts';
import { closeColor } from '../ui/colorPicker.ts';
import { clickIn, closestTo, copiesText, isTyping } from '../ui/dom.ts';
import { toPointer } from '../ui/toolbar.ts';
import { closePicker, pickerFor } from '../wireframe/piecePick.ts';
import { wrapSelection } from '../wireframe/sections.ts';
import { groupSel, restack } from '../wireframe/stack.ts';
import { initKeyed, keyedButton } from './keyed.ts';
import { TOOL_KEYS } from './keymap.ts';
import { travel } from './undo.ts';

let CLEAN_EL: Element[] = [];

function setClean(on: boolean) {
  if (on === document.body.classList.contains('clean') || (on && document.body.classList.contains('phone'))) return;
  const fade = (from: number, to: number) =>
    CLEAN_EL.forEach(el => {
      // animates in JS: fades the panels before body.clean (opacity 0 !important) lands 200 ms later; could be a CSS transition, not moved yet
      el.animate([{ opacity: from }, { opacity: to }], { duration: 220, easing: 'ease' });
    });
  if (on) {
    closeColor();
    myraOpen(false);
    fade(1, 0);
    setTimeout(() => document.body.classList.add('clean'), 200);
  } else {
    document.body.classList.remove('clean');
    fade(0, 1);
  }
}
// the board mustn't grab presses on the pill

export const openSettingsKey = () => {
  if (!$('settings').classList.contains('on') && !$('onboard').classList.contains('on')) $('gearBtn').click();
};
export function initShortcuts() {
  // ---------- just the board: every panel tucks away (Ctrl+\, like Figma), and comes back with Ctrl+\ or Esc ----------
  CLEAN_EL = [
    ...['side', 'tray', 'tools', 'modeCard', 'dock', 'modebar', 'keys'].map(id => $(id)),
    document.querySelector('.top'),
  ].filter(el => el !== null);

  $('cleanBack').onclick = () => setClean(false);

  ['pointerdown', 'mousedown', 'dblclick'].forEach(t => {
    $('cleanBack').addEventListener(t, e => e.stopPropagation());
  });

  initKeyed();
  addEventListener('keydown', e => {
    // Space and Enter press a button the keyboard is on, so Enter on the crop bar's Cancel cancels
    if ((e.key === ' ' || e.key === 'Enter') && !e.metaKey && !e.ctrlKey && !e.altKey && keyedButton(e.target)) return;
    const typing = isTyping(e.target);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      capture(true);
      return;
    }
    if (
      (e.metaKey || e.ctrlKey) &&
      !e.shiftKey &&
      !e.altKey &&
      e.key.toLowerCase() === 'f' &&
      !homeAt &&
      !$('settings').classList.contains('on')
    ) {
      e.preventDefault();
      startFind();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === ',' && !e.altKey) {
      e.preventDefault();
      openSettingsKey();
      return;
    } // ⌘, opens Settings, even while typing or at Home
    if ((e.metaKey || e.ctrlKey) && (e.key === '\\' || e.code === 'Backslash') && !homeAt && !docCard) {
      e.preventDefault();
      setClean(!document.body.classList.contains('clean'));
      return;
    }
    if (e.key === 'Escape' && document.body.classList.contains('clean') && !session.editing && !drawOn) {
      setClean(false);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTyping(e.target) && !homeAt) {
      e.preventDefault();
      travel(e.shiftKey ? 1 : -1);
      return;
    } // inside text, ⌘Z undoes typing as usual
    if (vec && !e.metaKey && !e.ctrlKey && !document.activeElement?.closest?.('input, textarea')) {
      // editing points
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        endVec();
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && vec.sel.size) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const c = vecCard(),
          picked = vec.sel;
        if (c?.type === 'penShape' && c.pts.length - picked.size >= 2) {
          remember();
          c.pts = c.pts.filter((_, i) => !picked.has(i));
          if (c.pts.length < 3) c.closed = undefined;
          picked.clear();
          refit(c);
          renderCard(c);
          drawVec();
          save();
        }
        return;
      }
    }
    if (penT && !session.editing && !typing && !e.metaKey && !e.ctrlKey) {
      // the Pen: Enter or Esc finishes, Backspace takes back the last point. Not in a text box, which these keys are
      // for: preventDefault here would stop its Backspace deleting anything
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        endPen(true);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        e.stopImmediatePropagation();
        penT.pts.pop();
        drawPen();
        return;
      }
    }
    if (e.key === 'Escape' && homeAt) {
      closeHome();
      return;
    }
    if (tourKeys(e)) return;
    if ($('onboard').classList.contains('on')) return obKeys(e); // setup has its own keys
    if (e.key === 'Escape' && $('settings').classList.contains('on')) {
      closeSettings();
      return;
    }
    if (e.key === 'Escape' && cropping) {
      endCrop('cancel');
      return;
    }
    if (e.key === 'Enter' && cropping && !isTyping(e.target)) {
      e.preventDefault(); // so a focused card doesn't take it too (canvas/cardFocus.ts)
      endCrop('done');
      return;
    }
    if (e.key === 'Escape' && drawOn) {
      exitDraw();
      return;
    }
    if (e.key === 'Escape' && docCard) {
      closeDoc();
      return;
    }
    if (
      e.key === 'Escape' &&
      (placing ||
        $('shapePick').classList.contains('on') ||
        $('tplPick').classList.contains('on') ||
        $('stampWheel').classList.contains('on') ||
        $('stampPick').classList.contains('on'))
    ) {
      stopPlacing();
      return;
    }
    if (e.key === 'Escape' && pickerFor()) {
      closePicker();
      return;
    }
    if (e.key === 'Escape' && session.selWire) {
      selectWire(null);
      return;
    }
    if (e.key === 'Escape') {
      const typed = session.editing;
      closeColor();
      capture(false);
      endEdit();
      setFocus(false);
      // Escape from typing goes back to the card, so Tab and the keys go on from there, and the next Escape lets it go
      if (backToCard(typed)) return;
      selectOnly([]);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return;
    }
    // Alt+T opens Templates: T is Big title, and Alt is where a tool's second key lives (Alt+N). By code, as Option+T
    // types †. The picker puts the cursor in its search, so from there the same key has to close it.
    if (
      e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      e.code === 'KeyT' &&
      !homeAt &&
      !$('capture').classList.contains('on') &&
      (!typing || closestTo(e.target, '#tplPick'))
    ) {
      e.preventDefault();
      clickIn($('tools'), '[data-add="tpl"]');
      return;
    }
    if (typing || homeAt || $('capture').classList.contains('on')) return; // never fire board shortcuts while quick capture is open
    if (e.key === ' ') {
      session.space = true;
      stage.classList.add('space');
      e.preventDefault();
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && session.selWire) {
      session.board.wires = session.board.wires.filter(l => l.id !== session.selWire);
      session.selWire = null;
      renderWires();
      save();
      return;
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && session.sel.size) removeSelected();
    if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyG') {
      e.preventDefault();
      if (session.sel.size) wrapSelection();
      else startPlacing('section');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g' && session.sel.size) {
      e.preventDefault();
      groupSel(!e.shiftKey);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && ['=', '+', '-', '_', '0'].includes(e.key)) {
      e.preventDefault();
      return e.key === '0' ? zoomTo(1) : zoomStep(e.key === '=' || e.key === '+' ? 1 : -1);
    }
    if (e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'Digit1') {
      e.preventDefault();
      return zoomFit();
    }
    // ⇧⌘L locks or unlocks the selection. Only on the board: a doc has Mod-Shift-L for align left (the open doc is the
    // doc's whether or not its page has the keyboard), and Settings and dialogs have their own keys
    if (
      (e.metaKey || e.ctrlKey) &&
      e.shiftKey &&
      !e.altKey &&
      e.key.toLowerCase() === 'l' &&
      !docCard &&
      !document.querySelector('.settings.on, .tdlg-wrap')
    ) {
      if (session.sel.size) {
        e.preventDefault();
        toggleLock(lockSet([...session.sel]));
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.code === 'BracketRight' || e.code === 'BracketLeft') && session.sel.size) {
      e.preventDefault();
      restack(e.code === 'BracketRight' ? (e.shiftKey ? 'front' : 'forward') : e.shiftKey ? 'back' : 'backward');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase()) && session.sel.size) {
      e.preventDefault();
      const style = { b: 'bold', i: 'italic', u: 'under' }[e.key.toLowerCase()];
      clickIn($('selbar'), `[data-ts="${style}"]`);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      selectOnly(session.board.cards.map(c => c.id));
    }
    if (
      (e.metaKey || e.ctrlKey) &&
      ['c', 'x'].includes(e.key.toLowerCase()) &&
      session.sel.size &&
      !homeAt &&
      !copiesText(e.target)
    ) {
      const r = copyCards();
      if (r) {
        // ignores on purpose: the system clipboard can refuse a write, and the cards are still copied inside the app
        writeClip(r).catch(() => {});
        if (e.key.toLowerCase() === 'x') {
          e.preventDefault();
          removeSelected('cut');
        }
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && !homeAt) {
      appState.pendingPaste = true;
      setTimeout(() => {
        if (appState.pendingPaste && lastClip) pasteCards();
        appState.pendingPaste = false;
      }, 150);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && session.sel.size) {
      e.preventDefault();
      const gm: Record<string, string> = {},
        copies = [...session.sel]
          .map(byId)
          .filter(c => c !== undefined)
          .map(c => ({ ...copyOf(c), id: uid(), r: tilt() }));
      copies.forEach(c => {
        if (c.group) c.group = gm[c.group] ??= uid();
      });
      copies.forEach(c => {
        c.x += 30;
        c.y += 30;
        addCard(c);
      });
      selectOnly(copies.map(c => c.id));
    }
    // Alt+C is Canvas: every letter of its name is another tool's, so it takes its initial on Alt, as Alt+T does. By
    // code, as Option+C types ç. Through the button, so it ends the Pen and drawing as picking it there does.
    if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyC') {
      e.preventDefault();
      clickIn($('tools'), '[data-add="canvas"]');
      return;
    }
    // Alt+I is Icon, on the same rule: I, C, O and N are Image, Checklist, Colour and Note. By code, as Option+I types ˆ.
    if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyI') {
      e.preventDefault();
      clickIn($('tools'), '[data-add="icon"]');
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    // a letter that picks up another tool puts drawing down, as picking it from the toolbar does (Shift+V, video, is
    // checked on its own)
    if (drawOn && (TOOL_KEYS.includes(k) || (k === 'v' && e.shiftKey))) exitDraw();
    if (k === 'f') setFocus(!session.focusSet);
    if (k === 'n') startPlacing('note');
    if (k === 't') startPlacing('title');
    if (k === 'c') startPlacing('todo');
    if (k === 'g') startPlacing('coll');
    if (k === 'r') startPlacing('box');
    if (k === 'x') startPlacing('text');
    if (k === 'o') startPlacing('swatch');
    if (k === 'w') startScreen();
    if (k === 'd') startPlacing('doc');
    if (k === 's') clickIn($('tools'), '[data-add="shape"]');
    if (k === 'e') clickIn($('tools'), '[data-add="stamp"]');
    if (k === 'l') startPlacing('link');
    if (k === 'p' && e.shiftKey) {
      penT ? endPen(true) : startPen();
      return;
    }
    if (k === 'p') drawOn ? exitDraw() : enterDraw();
    if (k === 'a') void readyToRecord().then(ok => ok && startPlacing('audio'));
    if (k === 'v') {
      if (e.shiftKey) startPlacing('video');
      else toPointer();
    }
    if (k === 'i') $('filePick').click();
    if (k === '0') fit(session.board.cards);
    if (k === 'm') {
      e.preventDefault();
      const was = chatOpen();
      myraOpen(true);
      if (!was) wonderIfEmpty();
    }
  });

  addEventListener('keyup', e => {
    if (e.key === ' ') {
      session.space = false;
      stage.classList.remove('space');
    }
  });
}
