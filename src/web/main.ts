// Runs each module's start-up code in a fixed order, so modules can import each other freely.

import { initAssistive } from './app/assistive.ts';
import { initBetaBoard } from './app/betaBoardMaker.ts';
import { initErrorLog } from './app/errorLog.ts';
import { initLearn } from './app/learn.ts';
import { initNews } from './app/news.ts';
import { initOnboarding } from './app/onboarding.ts';
import { initStart } from './app/start.ts';
import { runSteps, type Step } from './app/startUp.ts';
import { initTestHooks } from './app/testHooks.ts';
import { initTour } from './app/tour.ts';
import { initUpdates } from './app/updates.ts';
import { initBridge } from './bridge.ts';
import { initArrowMove } from './canvas/arrowMove.ts';
import { initCardFocus, initCardKeys } from './canvas/cardFocus.ts';
import { initClipboard } from './canvas/clipboard.ts';
import { initDrop } from './canvas/drop.ts';
import { initGridShape } from './canvas/gridShape.ts';
import { initGrounds } from './canvas/grounds.ts';
import { initHandles } from './canvas/handles.ts';
import { initOffView } from './canvas/offView.ts';
import { initPointer } from './canvas/pointer.ts';
import { initWires } from './canvas/wires.ts';
import { initKanban } from './cards/kanban.ts';
import { initPictureWatch } from './cards/pictureWatch.ts';
import { initCardIcons } from './cards/shapes.ts';
import { initSession } from './core/base.ts';
import { initDom } from './core/dom.ts';
import { initDocEditor } from './docs/editor.ts';
import { initDocMenus } from './docs/menuActions.ts';
import { initWordExport } from './docs/word.ts';
import { initDueReminders } from './features/due.ts';
import { initContextMenus } from './features/export.ts';
import { initFind } from './features/find.ts';
import { initCapture } from './features/focus.ts';
import { initTags } from './features/tags.ts';
import { initTemplates } from './features/templates.ts';
import { initTimer } from './features/timer.ts';
import { initGoo } from './goo.ts';
import { initIcons } from './icons.ts';
import { initShortcuts } from './input/shortcuts.ts';
import { initTouch } from './input/touch.ts';
import { initDeleting } from './library/deleting.ts';
import { initDemoProject } from './library/demoProject.ts';
import { initHome } from './library/home.ts';
import { initRowMenu } from './library/rowMenu.ts';
import { initLibrary } from './library/tree.ts';
import { initZipDrops } from './library/zipImport.ts';
import { initAudio } from './media/audio.ts';
import { initCloseRecording } from './media/closeRecording.ts';
import { initVideo } from './media/video.ts';
import { initMyraAnim } from './myra/anim.ts';
import { initBirthday } from './myra/birthday.ts';
import { initChat } from './myra/chat.ts';
import { initChatWindow } from './myra/chatWindow.ts';
import { initGoos } from './myra/goos.ts';
import { initGreeting } from './myra/greet.ts';
import { initConnections, startHelperRows } from './myra/helpers.ts';
import { initMyraIdle } from './myra/idle.ts';
import { initModelPicker } from './myra/modelPicker.ts';
import { initPasted } from './myra/pasted.ts';
import { initSeesAdd } from './myra/seesAdd.ts';
import { initVibeNudge } from './myra/vibeNudge.ts';
import { initLayers } from './panels/layers.ts';
import { initTray } from './panels/tray.ts';
import { initZoomMenu } from './panels/zoomMenu.ts';
import { initOsWords } from './platform/osWords.ts';
import { initPhone } from './platform/phone.ts';
import { initWindowButtons } from './platform/windowButtons.ts';
import { initCardNames } from './proto/cardNames.ts';
import { initChecks } from './proto/checksPut.ts';
import { initGapPut } from './proto/gapPut.ts';
import { initGuessPut } from './proto/guessPut.ts';
import { initRail } from './proto/rail.ts';
import { initSpecCard } from './proto/specCard.ts';
import { initTriesPut } from './proto/triesPut.ts';
import { initClashReview } from './repo/clashReview.ts';
import { initGitBar } from './repo/gitbar.ts';
import { initReadIn } from './repo/readIn.ts';
import { initSync } from './repo/sync.ts';
import { initSelbar } from './selbar/selbar.ts';
import { initAbout } from './settings/about.ts';
import { initCardStyleChoice } from './settings/cardStyleChoice.ts';
import { initCardStyleKey } from './settings/cardStyleKey.ts';
import { initColours } from './settings/colors.ts';
import { initCursor } from './settings/cursor.ts';
import { initLicences } from './settings/licenses.ts';
import { initLocalServer } from './settings/localServer.ts';
import { initMatteKey } from './settings/matteKey.ts';
import { initFitAtFold } from './settings/panelHeights.ts';
import { initPanelsChoice } from './settings/panelsChoice.ts';
import { initSettings } from './settings/settings.ts';
import { initSettingsField } from './settings/settingsField.ts';
import { initSettingsResults } from './settings/settingsResults.ts';
import { initThemeKey } from './settings/themeKey.ts';
import { initUsage } from './settings/usage.ts';
import { initWidgets } from './settings/widgets.ts';
import { initPen } from './tools/draw.ts';
import { initPenEdit } from './tools/penEdit.ts';
import { initPlacing } from './tools/place.ts';
import { initScreenTool } from './tools/screenTool.ts';
import { initShapeTool } from './tools/shapes.ts';
import { initStamps } from './tools/stamps.ts';
import { initAway } from './ui/away.ts';
import { initBoxes } from './ui/boxes.ts';
import { initClearButton } from './ui/clearButton.ts';
import { initColourPicker } from './ui/colorPicker.ts';
import { initDropdowns } from './ui/dropdown.ts';
import { initMenuKeys } from './ui/menuKeys.ts';
import { initRails } from './ui/rails.ts';
import { startSegs } from './ui/seg.ts';
import { startSliders } from './ui/slider.ts';
import { initTipLayer } from './ui/tipLayer.ts';
import { initToolbar } from './ui/toolbar.ts';
import { initToolbarSettings, renderTools } from './ui/toolbarConfig.ts';
import { initVaults } from './vault/ask.ts';
import { initSectionTabs } from './wireframe/sectionTabs.ts';
import { initTilt } from './wireframe/tilt.ts';
import { initWireframes } from './wireframe/wireframes.ts';

// No module does anything when it is imported (tools/import-check.ts), so this file is the whole of start-up. The error
// log and the bridge start outside the list: the log is what a failed step reports to, so it goes first, and every later
// step and the log itself talk to the host through the bridge (window.Fenmyr), so without it there is nothing to start.
initErrorLog();
initBridge();

// Each step that throws is reported by its name and the next one starts. reportError raises it as an uncaught error, so
// it reaches the error log (and Copy diagnostics) and fails a test's launch() like any other page error.
const STEPS: Step[] = [
  // the globals every module calls (Icon, Goo) and the menus' keys, before anything else
  ['icons', initIcons],
  ['Goo', initGoo],
  ['menu keys', initMenuKeys],
  ['dropdowns', initDropdowns],
  // before every other step: start-up code looks the tool buttons up by their data-add, and binds every switch it finds
  ['toolbar buttons', renderTools],
  ['helper rows', startHelperRows],
  ['page elements', initDom],
  ['clear button', initClearButton],
  ['shortcut words', initOsWords],
  ['session', initSession],
  // asks the host at once, before the steps that draw cards and Layers rows, so a part that leaves some out can read it
  ['assistive technology', initAssistive],
  // before any step can save a board: save() lays out the kanbans before it writes
  ['kanban layout', initKanban],
  ['library', initLibrary],
  ['library row menu', initRowMenu],
  ['deleting', initDeleting],
  ['tooltips', initTipLayer],
  ['demo project', initDemoProject],
  ['home', initHome],
  ['resize handles', initHandles],
  ['cards far from the view', initOffView],
  ['cards the keyboard reaches', initCardFocus],
  ['card icons', initCardIcons],
  ['pictures too big for the repo', initPictureWatch],
  ['wires', initWires],
  ['path editing', initPenEdit],
  ['layers', initLayers],
  ['zoom menu', initZoomMenu],
  ['tags', initTags],
  ['pointer', initPointer],
  ['Unsorted tray', initTray],
  ['widget rail', initRail],
  ['quick capture', initCapture],
  ['toolbar settings', initToolbarSettings],
  ['shortcuts', initShortcuts],
  // after the shortcuts, which take Enter first while a path, the pen or a crop is being edited
  ['keys on a focused card', initCardKeys],
  ['arrow keys moving the selection', initArrowMove],
  ['toolbar', initToolbar],
  ['clipboard', initClipboard],
  ['paste and drop', initDrop],
  ['Myra on the board', initGoos],
  ['settings', initSettings],
  ['widgets', initWidgets],
  ['grid shape', initGridShape],
  ['cursor', initCursor],
  ['colours', initColours],
  ['usage', initUsage],
  ['panels choice', initPanelsChoice],
  ['card style choice', initCardStyleChoice],
  ['card style key', initCardStyleKey],
  ['theme key', initThemeKey],
  ['matte key', initMatteKey],
  ['rails', initRails],
  ['licences', initLicences],
  ['the local models’ server', initLocalServer],
  ['settings search', initSettingsField],
  ['settings search results', initSettingsResults],
  ['chat window', initChatWindow],
  // after the chat window, which shortens the column it is over
  ['Unsorted fitted as a side folds', initFitAtFold],
  ['chat', initChat],
  ['pasted', initPasted],
  ['seesAdd', initSeesAdd],
  ['git bar', initGitBar],
  ['project repos', initSync],
  ['reading in from other computers', initReadIn],
  ['the review of clashes', initClashReview],
  ['vibe offer', initVibeNudge],
  ['due reminders', initDueReminders],
  ['greeting', initGreeting],
  ['find', initFind],
  ['Myra animations', initMyraAnim],
  ['Myra idle', initMyraIdle],
  ['away', initAway],
  ['birthday', initBirthday],
  ['timer', initTimer],
  ['vaults', initVaults],
  ['helper connections', initConnections],
  ['placing', initPlacing],
  ['templates', initTemplates],
  ['right-click menus', initContextMenus],
  ['audio', initAudio],
  ['video', initVideo],
  ['close while recording', initCloseRecording],
  ['wireframes', initWireframes],
  ['name tabs of nested sections', initSectionTabs],
  ['the ground each card rests on', initGrounds],
  ['tilt', initTilt],
  ['screen tool', initScreenTool],
  ['zip drops', initZipDrops],
  ['pen', initPen],
  ['stamps', initStamps],
  ['shape tool', initShapeTool],
  ['doc editor', initDocEditor],
  ['Word export', initWordExport],
  ['doc menus', initDocMenus],
  ['spec card', initSpecCard],
  ['tries on the board', initTriesPut],
  ['questions about the time', initGapPut],
  ['questions about the numbers', initGuessPut],
  ['checks in the preview', initChecks],
  ['card names in the preview', initCardNames],
  ['selection bar', initSelbar],
  ['colour picker', initColourPicker],
  ['boxes', initBoxes],
  ['updates', initUpdates],
  ['onboarding', initOnboarding],
  ['tour', initTour],
  ['learn', initLearn],
  ['beta board', initBetaBoard],
  ['news', initNews],
  ['phone', initPhone],
  ['touch', initTouch],
  ['first board', initStart],
  ['test hooks', initTestHooks],
  ['about', initAbout],
  ['window buttons', initWindowButtons],
  ['model picker', initModelPicker],
  ['sliders', startSliders],
  ['segmented controls', startSegs],
];

runSteps(STEPS, reportError);
