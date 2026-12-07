import { dialog } from 'electron';
import { isRecord, strings, text } from '../util.ts';
import * as vault from '../vault.ts';
import * as vaultTasks from '../vaultTasks.ts';
import { theWindow } from '../windowState.ts';
import type { Handlers } from './types.ts';

export const vaultHandlers = {
  vaults: () => vault.vaults(),
  vaultPick: async () => {
    const r = await dialog.showOpenDialog(theWindow(), {
      title: 'Choose your Obsidian vault',
      properties: ['openDirectory'],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  vaultAdd: a => vault.add(text(a.path)),
  vaultUpdate: a => vault.update(text(a.id), isRecord(a.patch) ? a.patch : {}),
  vaultRemove: a => vault.remove(text(a.id)),
  vaultScan: a => vault.scan(vault.byId(text(a.id))),
  vaultSearch: a => vault.search(vault.byId(text(a.id)), strings(a.allow), text(a.query)),
  vaultTasks: a => vaultTasks.tasks(vault.byId(text(a.id)), strings(a.allow), text(a.query)),
  vaultNotes: a => vault.list(vault.byId(text(a.id)), strings(a.allow), text(a.query)),
  vaultNote: a => {
    const v = vault.byId(text(a.id));
    const rel = text(a.rel);
    return { ...vault.note(v, rel, strings(a.allow), !!a.full), url: vault.obsidianURL(v, rel) };
  },
} satisfies Partial<Handlers>;
