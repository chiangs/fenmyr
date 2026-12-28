import type { Project } from './model.ts';
import { type Newer, setAside } from './newer.ts';

// model.ts reads repo links through this file, so it can't lend its own isRecord without an import cycle
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

// A folder is kept as the computer writes it: C:\Users\ann\acme on Windows. A path inside a repo always has /, as git's do.
const WINDOWS_PATH = /^([A-Za-z]:[\\/]|\\\\)/;
const isFullPath = (path: string) => path.startsWith('/') || WINDOWS_PATH.test(path);
// a folder's path with / between its parts and none at its end; Windows takes two spellings in other capitals for one folder
const parted = (path: string) => {
  const on = WINDOWS_PATH.test(path);
  const said = (on ? path.replaceAll('\\', '/') : path).replace(/\/+$/, '');
  return { said, same: on ? said.toLowerCase() : said };
};

/** What people call a folder: the last part of its path. */
export const folderName = (path: string) => parted(path).said.split('/').pop() || path;

/** A path's place inside a folder, with /, or null when it isn't in it. The folder itself is ''. */
export function placeIn(folder: string, path: string): string | null {
  const root = parted(folder),
    at = parted(path);
  if (at.same === root.same) return '';
  return at.same.startsWith(`${root.same}/`) ? at.said.slice(root.said.length + 1) : null;
}
const within = (path: string, root: string) => placeIn(root, path) !== null;

// Another project using this repo, or a repo inside or around it. Two projects in one repo would commit each other's work.
export const repoClash = (projects: Project[], self: string, root: string): Project | null =>
  projects.find(p => p.id !== self && p.repo && (within(root, p.repo.path) || within(p.repo.path, root))) ?? null;

export type GitHubRepo = { owner: string; name: string };

// a repo on github.com from its address, in https, ssh or the short git@ form
export function githubOf(url: string): GitHubRepo | null {
  const m = url.match(
    /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/,
  );
  return m?.[1] && m[2] ? { owner: m[1], name: m[2] } : null;
}

// what GitHub accepts as an account's or an organisation's name, and as a repo's name
export const GH_OWNER = /^[A-Za-z0-9-]{1,39}$/;
export const REPO_NAME = /^[A-Za-z0-9._-]{1,100}$/;
export const repoNameFor = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'prototypes';

type RepoLink = NonNullable<Project['repo']>;
const word = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v) ? v : null);

// A project's repo as read from the library file: an absolute path, and its GitHub copy when every part is sound.
export function readRepoLink(x: unknown): RepoLink | null {
  if (!isRecord(x) || typeof x.path !== 'string' || !isFullPath(x.path)) return null;
  const gh = isRecord(x.github) ? x.github : {},
    owner = word(gh.owner, GH_OWNER),
    name = word(gh.name, REPO_NAME),
    account = word(gh.account, GH_OWNER);
  return {
    path: x.path,
    ...(x.made === true ? { made: true as const } : {}),
    ...(owner && name && account ? { github: { owner, name, account } } : {}),
  };
}

// Where Fenmyr keeps things in a linked repo. The repo can hold the person's own code too, so nothing of Fenmyr's goes
// anywhere but prototypes/ and fenmyr/, folders a repo of the person's won't already have, and every path is built from
// these.
export const PROTOTYPES = 'prototypes';
/** Where a linked project's boards live (boardHome.ts), the pictures they hold, and how they sit (boardCopy.ts). */
export const BOARD_HOME = {
  top: 'fenmyr',
  boards: 'fenmyr/boards',
  media: 'fenmyr/media',
  project: 'fenmyr/project.json',
  // `* -text`: git never changes the line endings of Fenmyr's files, on any system
  attributes: 'fenmyr/.gitattributes',
} as const;
export const boardFile = (id: string) => `${BOARD_HOME.boards}/${id}.json`;
export const mediaFile = (name: string) => `${BOARD_HOME.media}/${name}`;
/** Files the person names and sorts for their prototypes to use: fonts, logos, brand files. */
export const ASSETS = `${PROTOTYPES}/assets`;
/** The repo's own rules and design for the builder, and the packages its prototypes may import. */
export const SHARED = {
  rules: `${PROTOTYPES}/myra.md`,
  design: `${PROTOTYPES}/design.md`,
  packages: `${PROTOTYPES}/package.json`,
  // `* text=auto eol=lf`: git puts every prototype file back with \n on any system, so a checkout or a pull gives the bytes git holds
  attributes: `${PROTOTYPES}/.gitattributes`,
} as const;
export const protoDir = (slug: string) => `${PROTOTYPES}/${slug}`;

/** The biggest picture a repo takes, in bytes, and in words. GitHub warns at 50 MB and refuses a file over 100 MB, which
 *  would block every push after it. A bigger picture stays in Fenmyr's folder on the computer it was added on. */
export const REPO_PICTURE_MAX = 25 * 1024 * 1024;
export const REPO_PICTURE_MAX_WORDS = '25 MB';
/** What the repo holds in place of a picture over the limit, so the other computers can say why theirs is missing. */
export const TOO_BIG = '.too-big';
export const tooBigFile = (name: string) => `${BOARD_HOME.media}/${name}${TOO_BIG}`;
export const overRepoLimit = (bytes: number) => bytes > REPO_PICTURE_MAX;

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '') || 'prototype';

// names Windows keeps for itself, which no folder there can have, so a repo that held one couldn't be checked out
const KEPT_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

// A prototype's folder name under prototypes/, from its board's name. The assets folder's name is taken; a prototype made
// there before it was still opens from the folder its board names.
export const protoSlug = (name: string) => {
  const slug = slugOf(name);
  return protoDir(slug) === ASSETS || KEPT_NAME.test(slug) ? `${slug}-prototype` : slug;
};

// A prototype board's code lives in one folder of its project's repo. The board finds it by dir, never by its name,
// so renaming or refiling the board can't lose it.
// which cards each of a prototype's files came from, by path inside its folder, as the builder reported them
export type Sources = Record<string, string[]>;

export type Proto = Newer & {
  dir: string;
  stack: 'react' | 'html';
  // a process (people, steps and the messages between them, run from its src/flow.json) in place of screens; absent
  // means screens. A process is always React, since it holds the process kit's views
  kind?: 'process';
  // what it's for and the screen it's for, as the person told Myra when it was made
  purpose?: string;
  device?: 'phone' | 'tablet' | 'desktop';
  sources?: Sources;
  // a copy from another project whose code hasn't been asked about yet: Myra asks to commit it when it first opens
  copied?: { from: string; files: number };
  // the newest build started on it: only that build's Undo shows, even when it landed while another board was open
  build?: string;
  // a process's spec on the board as a doc card: the card's id, so the next Put spec on board updates it in place
  spec?: string;
};

const MAX_SOURCE_FILES = 200;
const MAX_CARDS_PER_FILE = 12;

export function readSources(x: unknown): Sources {
  if (!isRecord(x)) return {};
  return Object.fromEntries(
    Object.entries(x)
      .slice(0, MAX_SOURCE_FILES)
      .flatMap(([file, ids]) =>
        Array.isArray(ids) && file.length < 300 && !file.startsWith('/') && !file.split('/').includes('..')
          ? [[file, ids.filter(i => typeof i === 'string' && i.length <= 64).slice(0, MAX_CARDS_PER_FILE)]]
          : [],
      ),
  );
}

function cardsOf(line: string): Sources {
  const found: Sources = {};
  for (const part of line.split(';')) {
    const [file, ids] = part.split('=');
    const f = file?.trim().replace(/^\.\//, '');
    if (f && ids)
      found[f] = ids
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
  }
  return readSources(found);
}

const nextOf = (line: string) =>
  /^none\.?$/i.test(line.trim())
    ? []
    : line
        .split('|')
        .map(s =>
          s
            .trim()
            .replace(/^`(.*)`$/, '$1')
            .trim(),
        )
        .filter(Boolean);

// The key may come in bold or in backticks: **NEXT:**, **NEXT**: or `NEXT:`.
const LAST_LINE = /(?:^|\n)[ \t]*[*`]*(CARDS|NEXT)[*`]*:[*`]*[ \t]*(.*)\s*$/i;

// The builder ends its reply with two lines, in either order: "CARDS: src/App.tsx=a1,b2; src/Field.tsx=c3" (or
// "CARDS: none") and "NEXT: Add a total | Show a receipt" (or "NEXT: none"). Both are taken off what the person reads.
export function splitBuildReply(said: string): { text: string; sources: Sources; next: string[] } {
  let text = said.trim(),
    cards: string | null = null,
    next: string | null = null;
  for (let m = text.match(LAST_LINE); m; m = text.match(LAST_LINE)) {
    const key = m[1]?.toUpperCase();
    if (key === 'CARDS' && cards === null) cards = m[2] ?? '';
    else if (key === 'NEXT' && next === null) next = m[2] ?? '';
    else break;
    text = text.slice(0, m.index).trim();
  }
  return { text, sources: cardsOf(cards ?? ''), next: nextOf(next ?? '') };
}

// flat under prototypes/, so where the board sits in the library never decides where its code is
export const PROTO_DIR = /^prototypes\/[a-z0-9]+(-[a-z0-9]+)*$/;
const STACKS: readonly Proto['stack'][] = ['react', 'html'];
export const DEVICES: readonly NonNullable<Proto['device']>[] = ['phone', 'tablet', 'desktop'];

// What a commit takes: one prototype with what every prototype shares (the files at the top of prototypes/, and its
// assets), or the whole project: all of prototypes/ and the boards in fenmyr/. It never takes the person's other
// files, and a prototype's commit never takes a board.
export type CommitScope = { kind: 'prototype'; dir: string } | { kind: 'project' };

export function inCommit(scope: CommitScope, file: string) {
  const code = file.startsWith(`${PROTOTYPES}/`);
  switch (scope.kind) {
    case 'prototype':
      return (
        code && (file.startsWith(`${scope.dir}/`) || file.startsWith(`${ASSETS}/`) || file.split('/').length === 2)
      );
    case 'project':
      return code || file.startsWith(`${BOARD_HOME.top}/`);
    default: {
      const unhandled: never = scope;
      return unhandled;
    }
  }
}

// what a newer build may say of a prototype that this one can't read, and what stands in for a stack it doesn't know
const KNOWN = {
  kind: { ok: (v: unknown) => v === 'process' },
  stack: { ok: (v: unknown) => STACKS.some(s => s === v), stand: 'react' },
  device: { ok: (v: unknown) => DEVICES.some(d => d === v) },
};
/** A prototype as read from its board, with a field this build doesn't know kept and a value it can't read set aside. */
export function readProto(raw: unknown): Proto | null {
  if (!isRecord(raw) || typeof raw.dir !== 'string' || !PROTO_DIR.test(raw.dir)) return null;
  const x = setAside(raw, KNOWN),
    { dir: _dir, stack, kind, purpose: _p, device: _d, sources: _s, copied: _c, build: _b, spec: _sp, ...rest } = x,
    device = DEVICES.find(d => d === x.device),
    purpose = typeof x.purpose === 'string' ? x.purpose.slice(0, 500) : '',
    sources = readSources(x.sources),
    copied =
      isRecord(x.copied) && typeof x.copied.from === 'string'
        ? { from: x.copied.from.slice(0, 200), files: typeof x.copied.files === 'number' ? x.copied.files : 0 }
        : null,
    build = typeof x.build === 'string' && x.build.length <= 64 ? x.build : '',
    spec = typeof x.spec === 'string' && x.spec.length <= 64 ? x.spec : '';
  return {
    ...rest,
    dir: raw.dir,
    stack: kind === 'process' ? 'react' : (STACKS.find(s => s === stack) ?? 'react'),
    ...(kind === 'process' ? { kind: 'process' as const } : {}),
    ...(purpose ? { purpose } : {}),
    ...(device ? { device } : {}),
    ...(Object.keys(sources).length ? { sources } : {}),
    ...(copied ? { copied } : {}),
    ...(build ? { build } : {}),
    ...(spec ? { spec } : {}),
  };
}

// A capture card: a picture of the preview, the commit it shows, the device and width it was taken at, and when.
// Clicking the card shows that commit in the preview again.
export type Capture = { commit: string; device: string; width: number; at: number };
export const COMMIT = /^[0-9a-f]{7,40}$/;

export function readCapture(x: unknown): Capture | null {
  if (!isRecord(x) || typeof x.commit !== 'string' || !COMMIT.test(x.commit)) return null;
  return {
    commit: x.commit,
    device: typeof x.device === 'string' ? x.device : '',
    width: typeof x.width === 'number' ? x.width : 0,
    at: typeof x.at === 'number' ? x.at : 0,
  };
}
