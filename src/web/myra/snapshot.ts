import { buildLine } from '../../shared/build.ts';
import { mainKeyOf, mainWords, nameOf, titleOf } from '../../shared/cardTypes.ts';
import type { ChatMsg } from '../../shared/chat.ts';
import type { Card } from '../../shared/model.ts';
import { vibeNow } from '../../shared/vibe.ts';
import { kindOf, type Listed, parentFirst } from '../../shared/wireKind.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { inBranchOrder } from '../../shared/wireOrder.ts';
import { appState, session } from '../core/state.ts';
import { hasDue } from '../features/due.ts';
import { myTpls } from '../features/templates.ts';
import { foldersIn, looseFolders } from '../library/tree.ts';
import { building, liveOf } from '../proto/buildSlot.ts';
import { homeProject } from '../repo/codeFolder.ts';
import { repoFacts } from '../repo/states.ts';
import { canonical } from '../richtext/dialect.ts';
import { currentBuild, currentChannel } from '../settings/about.ts';
import { settings } from '../settings/settings.ts';
import { FONTS } from '../wireframe/wireframes.ts';
import { birthdayFacts } from './birthday.ts';
import { chatKeep, chatLog } from './chatLog.ts';
import { SLASH } from './greet.ts';
import { boardSketches } from './sketchSees.ts';

// a line as she reads it back: a build's block has no words of its own, so it reads as how the build went
const saidIn = (m: ChatMsg) => {
  const block = m.acts?.find(a => a.kind === 'build');
  return block?.kind === 'build' ? buildLine(block, liveOf(block.build)) : m.text;
};

// how far a card's words are cut when the board has to be shortened to fit: a note's body, a card's plain words, and a
// doc's body
const CUT = { note: 300, plain: 300, body: 600 };

const upTo = (s: string, n: number, cut: boolean) => (cut ? s.slice(0, n) : s);

// the words she sees as `text`, `sample` or `transcript`, by the part that holds them: a note's are its body, so it has none
const ownText = (c: Card) => (mainKeyOf(c.type) === 'body' ? '' : (mainWords(c) ?? ''));
const plainAs = (c: Card, key: 'text' | 'sample' | 'transcript', cut: boolean) =>
  mainKeyOf(c.type) === key ? upTo(ownText(c), CUT.plain, cut) : undefined;
// a note's body is shown in the markers she writes in, a doc's as it is stored
const bodyOf = (c: Card) => {
  if (c.type === 'note') return c.rich ? canonical(c.body ?? '') : (c.body ?? '');
  return 'body' in c ? (c.body ?? '') : '';
};
const bodyCut = (c: Card) => (c.type === 'note' ? CUT.note : CUT.body);

/** Whether cutting the card's words short would lose any of them. A vault note sends none, so it is never long. */
export const isLong = (c: Card) =>
  c.type !== 'vaultNote' && (ownText(c).length > CUT.plain || bodyOf(c).length > bodyCut(c));

/** Whether a snapshot sends the card. A card the app can't read is left out: she has nothing she could act on. So is a
 *  hidden stroke, which is in no sketch. */
export const sendable = (c: Card) => c.type !== 'unknown' && !(c.type === 'drawing' && c.hidden);

/** A card as Myra reads it, with its words whole or, when `cut`, shortened. A stroke is read as part of its sketch. */
export const brief = (c: Card, selected: ReadonlySet<string>, cut: boolean) =>
  c.type === 'vaultNote'
    ? { id: c.id, type: 'vaultNote', x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) }
    : {
        id: c.id,
        type: c.type,
        x: Math.round(c.x),
        y: Math.round(c.y),
        w: Math.round(c.w),
        h: Math.round(c.h),
        color: c.color,
        title: titleOf(c),
        text: plainAs(c, 'text', cut),
        sample: plainAs(c, 'sample', cut),
        transcript: plainAs(c, 'transcript', cut),
        font: c.font,
        name: nameOf(c),
        icon: 'icon' in c ? c.icon : undefined,
        kids: 'kids' in c ? c.kids : undefined,
        description: 'description' in c ? c.description : undefined,
        // a song's, album's or podcast's facts from Spotify's page, which she can't hear, what a lookup found of it and her
        // own reading of its lyrics: not the page its background came from, nor that it was looked up
        by: 'by' in c ? c.by : undefined,
        album: 'album' in c ? c.album : undefined,
        released: 'released' in c ? c.released : undefined,
        seconds: 'seconds' in c ? c.seconds : undefined,
        genres: 'genres' in c ? c.genres : undefined,
        moodTags: 'moodTags' in c ? c.moodTags : undefined,
        about: 'about' in c ? c.about : undefined,
        lyricThemes: 'lyricThemes' in c ? c.lyricThemes : undefined,
        body: bodyOf(c) ? upTo(bodyOf(c), bodyCut(c), cut) : undefined,
        shape: 'shape' in c ? c.shape : undefined,
        label: c.label,
        tags: (c.tags || []).length ? c.tags : undefined,
        due: hasDue(c) ? c.due : undefined,
        items: 'items' in c && c.items ? c.items.map(i => i.t) : undefined,
        hex: c.hex,
        url: 'url' in c ? c.url : undefined,
        selected: selected.has(c.id) || undefined,
        // she sees only the start of its words, so she must never write them back whole: that would delete the rest
        cut: (cut && isLong(c)) || undefined,
      };

// A wire is the two cards it joins; with an arrowhead, which ends have one ("end" at the second card, "both" at each, and
// "start" at the first only, which a hierarchy wire shows when drawn from the child up: it is listed from its parent);
// with words, those; dashed, `dash`, which means an optional path; angled, `angled`, which is square corners; and with a
// kind, `kind`, flow for a step to the next or hierarchy for part of, never plain. Without any of them it stays a pair,
// which costs her less of her window. Where an angled wire turns is how it is drawn, so she is not told.
const wireOf = ({ wire: l, a, b, heads }: Listed) => {
  const label = cleanLabel(l.label),
    dash = !!l.dash,
    angled = !!l.angled,
    kind = kindOf(l);
  return heads === 'none' && !label && !dash && !angled && kind === 'plain'
    ? [a, b]
    : {
        a,
        b,
        ...(heads === 'none' ? {} : { arrow: heads }),
        ...(label ? { label } : {}),
        ...(dash ? { dash } : {}),
        ...(angled ? { angled } : {}),
        ...(kind === 'plain' ? {} : { kind }),
      };
};

// the doc card a process's spec was put on, while it is still on the board
const specIn = (cards: readonly Card[], id: string | undefined) => (cards.some(c => c.id === id) ? id : undefined);

// the cards of questions about a process's time, none when there are none
const questionsIn = (cards: readonly Card[]) => {
  const ids = cards.filter(c => c.asks).map(c => c.id);
  return ids.length ? ids : undefined;
};

/** short: the cards whose words go cut short. drop: the cards left out, and the wires that touch them. */
type Trim = { short: ReadonlySet<string>; drop: ReadonlySet<string> };
export const UNTRIMMED: Trim = { short: new Set(), drop: new Set() };

// what Myra sees: the cards, where they are, which are selected, and what's in Unsorted. `selected`: the cards a
// question was sent with, which may differ from what is selected when her turn comes. `trim`: what a board too big for
// her window gives up; with any, she is told in "cutToFit" so she doesn't say a card isn't there. `asking`: the person's
// line for the question this is sent with, left out of recentChat since the question goes as itself, so the board sent is
// the one the chip's estimate measured before the line was there.
export function snapshot(selected: ReadonlySet<string> = session.sel, trim: Trim = UNTRIMMED, asking?: ChatMsg) {
  const build = currentBuild(),
    said = chatLog().filter(m => m !== asking);
  const gone = new Set([
    ...[...session.board.cards, ...session.board.tray].filter(c => !sendable(c)).map(c => c.id),
    ...trim.drop,
  ]);
  const shown = (cards: Card[]) => cards.filter(c => !gone.has(c.id));
  const cards = shown(session.board.cards),
    unsorted = shown(session.board.tray),
    places = new Map(session.board.cards.map(c => [c.id, c]));
  const shortened = [...cards, ...unsorted].filter(c => trim.short.has(c.id) && isLong(c)).length,
    entry = (c: Card) => brief(c, selected, trim.short.has(c.id));
  return {
    today: `${new Date().toDateString()}, ${new Date().toTimeString().slice(0, 5)}`,
    name: session.board.name,
    boardTags: session.board.tags || [],
    myTemplates: myTpls.map(t => t.name),
    cards: boardSketches(cards, session.board.cards, selected, entry),
    wires: inBranchOrder(
      session.board.wires.filter(l => !gone.has(l.a) && !gone.has(l.b)).map(l => parentFirst(l, id => places.get(id))),
      id => places.get(id),
    ).map(wireOf),
    unsorted: boardSketches(unsorted, session.board.tray, selected, entry),
    cutToFit: trim.short.size || trim.drop.size ? { left: trim.drop.size, shortened } : undefined,
    boardColors: session.board.palette,
    fontsOnThisComputer: FONTS.filter(f => !/^(\.|Apple |System|STIX|Noto Sans [A-Z][a-z]+ [A-Z])/.test(f)).slice(
      0,
      400,
    ),
    recentChat: (chatKeep() === 'off' ? said.slice(-2) : said.slice(-8)).map(
      m => `${m.who === 'me' ? 'Person' : 'Myra'}: ${saidIn(m)}`,
    ),
    myraStyle: { name: settings.name || '', chat: settings.chat, emoji: !!settings.emoji }, // the host turns these into words (TONES in linux/prompts.js)
    commands: SLASH.filter(c => !c.dev).map(c => ({ cmd: c.cmd, arg: c.arg, desc: c.desc, ex: c.ex, opts: c.opts })),
    // building: a build runs or waits, so one she asks for now waits its turn. vibe: the last build was a vibe build, so
    // the next stays one unless she is asked to follow the design. spec: the doc card a process's spec was put on, which
    // she is told is a snapshot and not the process. questions: the cards of questions she wrote about its time, which she
    // is told are no steps
    prototype:
      session.board.kind === 'prototype'
        ? {
            stack: session.board.proto.stack,
            kind: session.board.proto.kind,
            purpose: session.board.proto.purpose,
            device: session.board.proto.device,
            building: building() || undefined,
            vibe: vibeNow(session.board.chat ?? [], b => liveOf(b) !== null) ? true : undefined,
            spec: specIn(session.board.cards, session.board.proto.spec),
            questions: questionsIn(session.board.cards),
          }
        : undefined,
    // which Fenmyr this is, for "what version am I on?" and for writing up a bug
    fenmyr: build
      ? { version: build.version, commit: build.short, changes: build.changes, channel: currentChannel() }
      : undefined,
    person: birthdayFacts(), // the slash commands, so she knows every one (the host puts them in her instructions)
    library: {
      // the project whose Home is in view, when that is what they are looking at and not the board
      onHomeOf: homeProject()?.name,
      projects: appState.projects.map(p => ({
        name: p.name,
        folders: foldersIn(p.id).map(f => f.name),
        prototypingFolders: foldersIn(p.id)
          .filter(f => f.kind === 'prototyping')
          .map(f => f.name),
        repo: p.repo ? { folder: p.repo.path, github: p.repo.github ?? null, git: repoFacts(p.repo.path) } : null,
      })),
      foldersNotInAProject: looseFolders().map(f => f.name),
      boards: appState.boardList.map(b => ({
        id: b.id,
        name: b.name,
        folder: appState.folders.find(f => f.id === b.folder)?.name || null,
        current: b.id === session.board.id || undefined,
        prototype: b.kind === 'prototype' || undefined,
      })),
    },
  };
}
