import type { BoardGuides } from '../guides.ts';
import type { ModelChoice } from '../models.ts';
import type { TriedChange } from '../triedChanges.ts';
import type { CardPicture } from './myra.ts';

/** Where a process prototype's kit stands against the app's: the engine and views copied into its src/ when it was made.
 *  none: not a process, or no folder. older: the app has a newer kit (have and ready are kit.json's v, a prototype with
 *  none counting as 1). changed: older too, but a file the update would write or remove has changes git hasn't committed,
 *  named by path inside the folder. */
export type KitState =
  | { kind: 'none' }
  | { kind: 'current' }
  | { kind: 'newer' }
  | { kind: 'older'; have: number; ready: number }
  // the kit has never been committed, so an update couldn't be undone
  | { kind: 'uncommitted'; have: number; ready: number }
  | { kind: 'changed'; have: number; ready: number; files: string[] };

export type ProtoOps = {
  // a new prototype's code folder and starter files in a linked repo; a process (kind) is always React and also gets
  // the process kit, so html with it is refused as bad-args
  protoCreate: {
    args: { root: string; name: string; stack: 'react' | 'html'; kind?: 'process' };
    result: { dir: string; stack: 'react' | 'html'; kind?: 'process' };
  };
  protoCopy: { args: { fromRoot: string; dir: string; toRoot: string }; result: { dir: string; files: number } };
  // its folder moved to the computer's trash; gone: there was no folder to move. Nothing is committed
  protoRemove: {
    args: { root: string; dir: string };
    result: { kind: 'removed' } | { kind: 'gone' } | { kind: 'busy' };
  };
  protoExists: { args: { root: string; dir: string }; result: boolean };
  // the prototypes already in a repo's prototypes/ folder, named by their page's title; a process has a src/flow.json
  protoFind: {
    args: { root: string };
    result: { dir: string; stack: 'react' | 'html'; kind?: 'process'; name: string }[];
  };
  protoRename: { args: { root: string; dir: string; name: string }; result: { dir: string } };
  // restored: from the last commit; fresh: starter files, since it was never committed
  protoRestore: {
    args: { root: string; dir: string; name: string; stack: 'react' | 'html'; kind?: 'process' };
    result: 'restored' | 'fresh';
  };
  protoFiles: { args: { root: string; dir: string }; result: string[] };
  // a prototype's files as they were at a commit, by path inside its folder, for showing a capture again; with `only`,
  // just those of them the commit has, which is how a version is checked for a file without reading all of it
  protoAtCommit: {
    args: { root: string; dir: string; commit: string; only?: string[] };
    result: Record<string, string>;
  };
  protoRead: { args: { root: string; dir: string; file: string }; result: string };
  // a built preview, saved as a page and opened in the person's browser
  previewOpen: { args: { html: string; name: string }; result: true };
  // a built preview, kept to be served to the preview frame from an origin of its own, fenmyrpreview://
  previewPage: { args: { html: string }; result: { url: string } };
  // Myra writing a prototype's code: answers with the build's id at once, and protoBuild events follow; busy when a
  // build is already running in the repo
  protoBuild: {
    args: {
      root: string;
      dir: string;
      stack: 'react' | 'html';
      // a process: the builder is told to write only its flow, and never a look, so a vibe build is not one
      kind?: 'process';
      request: string;
      purpose: string;
      device: string;
      // ranked, most worth keeping first, each as the builder reads it, in JSON; the host keeps as many as the model's
      // window has room for
      cards: { id: string; text: string }[];
      // the board's own rules and design from its doc cards: they add to the repo's myra.md and design.md and win where
      // they differ, or replace the repo's text when ignoreRepo is on
      guides: BoardGuides;
      // a vibe build: the design is left out of what the builder is sent and the look is its own call, following the
      // request, which is Myra's reading of the board's mood; the rules are sent as usual
      vibe: boolean;
      // a process: the changes the person tried that this build puts on the board, so the flow it writes is checked against
      // them and the ones it didn't make are in its end. Refused as bad-args when the host can't read them
      tries?: TriedChange[];
      errors: string;
      // what the sketches, screenshots and wireframes look like, as data: URLs, ranked as the cards are; id: the card's
      pictures: CardPicture[];
      // card ids: screens out of view, so no picture was taken; pictures too big to send; and cards past the most
      // pictures a build takes, whose picture wasn't
      unseen: string[];
      tooBig: string[];
      over: string[];
      // the renderer's names for the build and its board, which its end repeats
      build: string;
      board: string;
      myraModel?: ModelChoice;
    };
    result: { kind: 'started'; id: string } | { kind: 'busy' };
  };
  // kills the Claude Code of the build with this id (the one protoBuild answered); false when none is running. The build
  // ends with an error event that says the person stopped it, with the files it had changed
  protoBuildStop: { args: { id: string }; result: boolean };
  // part of the window as a PNG data: URL, for a wireframe's picture
  captureArea: { args: { x: number; y: number; w: number; h: number }; result: string };
  // when: seconds since 1970 of the last commit touching it, 0 when it has none
  protoLastChange: { args: { root: string; dir: string }; result: { branch: string; when: number; subject: string } };
  // a short explanation, in Myra's words, of how the prototype's code works now, starting with these files (paths inside
  // its folder), from a Claude Code run that can only read
  protoExplain: { args: { root: string; dir: string; files: string[]; myraModel?: ModelChoice }; result: string };
  // busy, with nothing put back, while a build runs in the repo
  protoUndo: { args: { root: string; dir: string; snapshot: string }; result: { kind: 'undone' } | { kind: 'busy' } };
  // a process build's own version of its flow, controls and board, from the commit its note kept, over the files Fenmyr put
  // them back to; busy, with nothing changed, while a build runs in the repo
  protoKeepBuild: {
    args: { root: string; dir: string; commit: string };
    result: { kind: 'kept' } | { kind: 'busy' };
  };
  // a file of an installed package, or null when there's none by that name
  protoModule: { args: { root: string; file: string }; result: string | null };
  protoInstall: { args: { root: string; packages: string[] }; result: string[] };
  protoWriteTweaks: { args: { root: string; dir: string; json: string }; result: true };
  // the keys of the readings of a process's board the person said are right before Simulate ran it, kept where no build
  // writes them; none when they have said none is
  protoReadBack: { args: { root: string; dir: string }; result: string[] };
  // keeps `yes` as those keys, the whole list for the flow the page shows; busy, with nothing written, while a build runs in
  // the repo, since it would put the file back
  protoWriteReadBack: {
    args: { root: string; dir: string; yes: string[] };
    result: { kind: 'written' } | { kind: 'busy' };
  };
  // the cases the person wrote for a process with the ends they expect, kept where no build writes them, each as the kit's
  // engine/ownCases.ts reads one and any that doesn't read left out; none when they have written none
  protoOwnCases: { args: { root: string; dir: string }; result: unknown[] };
  // keeps `json`, a JSON list of those cases, as the whole list, refused when any of them doesn't read; busy, with nothing
  // written, while a build runs in the repo, since it would put the file back
  protoWriteOwnCases: {
    args: { root: string; dir: string; json: string };
    result: { kind: 'written' } | { kind: 'busy' };
  };
  protoKitState: { args: { root: string; dir: string }; result: KitState };
  // A process prototype brought up to the app's kit: every kit file but its flow and controls written, and the files under
  // src/engine/ and src/views/ the kit no longer has removed. Its board.json and the starter's files stay as they are,
  // and nothing is committed. Refused, with nothing changed, unless its state is older.
  protoKitUpdate: {
    args: { root: string; dir: string };
    result: { kind: 'updated'; written: number; removed: number };
  };
};
