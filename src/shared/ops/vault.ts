import type { None } from './common.ts';

export type Vault = {
  id: string;
  name: string;
  path: string;
  obsidian: string;
  off: string[];
  obsidianFolder: boolean;
};
export type VaultPatch = { name?: string; obsidian?: string; off?: string[] };
export type VaultScan = { folders: string[]; notes: number };
export type NoteProps = [key: string, value: string][];
export type VaultListItem = { rel: string; title: string; folder: string; mtime: number };
export type VaultNote = {
  rel: string;
  title: string;
  props: NoteProps;
  tags: string[];
  excerpt: string;
  links: number;
  mtime: number;
  body?: string;
  truncated?: boolean;
};
export type VaultHit = {
  rel: string;
  title: string;
  tags: string[];
  props: NoteProps;
  excerpt: string;
  score: number;
  mtime: number;
  text: string;
};

// an unfinished task from a vault note: top-level, with its sub-tasks as a checklist (due: from a 📅 date or a "due::" field)
export type VaultTask = {
  rel: string;
  title: string;
  heading: string;
  text: string;
  due?: string;
  kids: { t: string; done: boolean }[];
};
export type VaultTasks = {
  tasks: VaultTask[];
  // open top-level tasks found, how many are sent (matching the request's words, up to a cap), and how many notes they come from
  open: number;
  sent: number;
  notes: number;
  scanned: number;
  // the scan ran out of time before every note was read
  stopped: boolean;
  // only tasks matching the request's own words were kept
  filtered: boolean;
};
export type VaultTaskForMyra = VaultTask & { vault: string };

export type VaultOps = {
  vaults: { args: None; result: Vault[] };
  vaultPick: { args: None; result: string | null };
  vaultAdd: { args: { path: string }; result: Vault };
  vaultUpdate: { args: { id: string; patch: VaultPatch }; result: Vault };
  vaultRemove: { args: { id: string }; result: true };
  vaultScan: { args: { id: string }; result: VaultScan };
  vaultSearch: { args: { id: string; allow: string[]; query: string }; result: VaultHit[] };
  vaultTasks: { args: { id: string; allow: string[]; query: string }; result: VaultTasks };
  vaultNotes: { args: { id: string; allow: string[]; query: string }; result: VaultListItem[] };
  vaultNote: {
    args: { id: string; rel: string; allow: string[]; full?: boolean };
    result: VaultNote & { url: string };
  };
};
