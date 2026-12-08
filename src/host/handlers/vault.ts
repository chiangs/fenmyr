import { dialog } from 'electron';
import { isRecord, need, text } from '../util.ts';
import * as vault from '../vault.ts';
import * as vaultTasks from '../vaultTasks.ts';
import { theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

// The vault a call reads and the folders it may read in, checked before the vault is looked up.
const grant = (a: { id?: unknown; allow?: unknown }) => {
  const id = need.id(a.id, 'vault id'),
    allow = need.strings(a.allow, 'allow');
  return { vault: vault.byId(id), allow };
};

export const vaultHandlers = {
  vaults: () => vault.vaults(),
  vaultPick: async () => {
    const r = await dialog.showOpenDialog(theWindow(), {
      title: 'Choose your Obsidian vault',
      properties: ['openDirectory'],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  vaultAdd: a => vault.add(need.path(a.path, 'path')),
  vaultUpdate: a => vault.update(need.id(a.id, 'vault id'), isRecord(a.patch) ? a.patch : {}),
  vaultRemove: a => vault.remove(need.id(a.id, 'vault id')),
  vaultScan: a => vault.scan(vault.byId(need.id(a.id, 'vault id'))),
  vaultSearch: a => {
    const g = grant(a);
    return vault.search(g.vault, g.allow, text(a.query));
  },
  vaultTasks: a => {
    const g = grant(a);
    return vaultTasks.tasks(g.vault, g.allow, text(a.query));
  },
  vaultNotes: a => {
    const g = grant(a);
    return vault.list(g.vault, g.allow, text(a.query));
  },
  vaultNote: a => {
    const rel = need.rel(a.rel, 'rel'),
      g = grant(a);
    return { ...vault.note(g.vault, rel, g.allow, !!a.full), url: vault.obsidianURL(g.vault, rel) };
  },
} satisfies Partial<Handlers>;
