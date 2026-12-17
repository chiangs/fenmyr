// What of a board, a project and a folder belongs to this computer, and so never goes to another one: where the view
// was left, the chats with Myra, which rows are open in the library, and what names a path, a login or a vault here.
// Everything else is the same on every computer. Each field is in the table, so a field added to a board, a project or
// a folder has to be placed here before tsc passes. A field this build doesn't know, which a newer build wrote, goes with
// the rest.
import { type Board, type Folder, isRecord, type Project } from './model.ts';

type Where = 'here' | 'shared';
type Rows = { readonly [key: string]: Where | Rows };

const BOARD = {
  id: 'shared',
  v: 'shared',
  name: 'shared',
  color: 'shared',
  cards: 'shared',
  wires: 'shared',
  tray: 'shared',
  trayWires: 'shared',
  palette: 'shared',
  view: 'here',
  folder: 'shared',
  parent: 'shared',
  tags: 'shared',
  bg: 'shared',
  chat: 'here',
  chats: 'here',
  chatDraft: 'here',
  // the vaults it may read are linked on this computer, by ids this computer made
  vaultAccess: 'here',
  // what this computer kept of its own where the other changed the same thing, to review here
  clashes: 'here',
  kind: 'shared',
  proto: 'shared',
} as const satisfies { readonly [K in keyof Required<Board>]: Where };

// the repo is the same one everywhere, but its folder and the gh login that reaches it are this computer's
type Repo = NonNullable<Project['repo']>;
type GitHub = NonNullable<Repo['github']>;
const PROJECT = {
  id: 'shared',
  name: 'shared',
  color: 'shared',
  open: 'here',
  cover: 'shared',
  vaults: 'here',
  repo: {
    path: 'here',
    // whether Fenmyr made the folder is about the folder, which is this computer's
    made: 'here',
    github: { owner: 'shared', name: 'shared', account: 'here' } satisfies { readonly [K in keyof GitHub]: Where },
  } satisfies { readonly [K in keyof Required<Repo>]: Where | Rows },
} as const satisfies { readonly [K in keyof Required<Project>]: Where | Rows };

const FOLDER = {
  id: 'shared',
  name: 'shared',
  project: 'shared',
  parent: 'shared',
  open: 'here',
  cover: 'shared',
  // shared, though a Not synced folder is this computer's whole: it and what it holds never reach the repo (boardCopy.ts)
  kind: 'shared',
  // what a newer build wrote that this one can't read (newer.ts) is that build's, wherever it runs
  newer: 'shared',
} as const satisfies { readonly [K in keyof Required<Folder>]: Where };

function sharedPart(x: Record<string, unknown>, rows: Rows): Record<string, unknown> {
  const out = { ...x };
  for (const [key, where] of Object.entries(rows)) {
    const value = out[key];
    if (where === 'here') delete out[key];
    else if (where !== 'shared' && isRecord(value)) out[key] = sharedPart(value, where);
  }
  return out;
}

/** A board as another computer may have it: without what is this computer's. */
export const sharedBoard = (board: Record<string, unknown>) => sharedPart(board, BOARD);
/** A project as another computer may have it. */
export const sharedProject = (project: Record<string, unknown>) => sharedPart(project, PROJECT);
/** A folder as another computer may have it. */
export const sharedFolder = (folder: Record<string, unknown>) => sharedPart(folder, FOLDER);
