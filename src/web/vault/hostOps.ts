import type { Ops } from '../../shared/ops.ts';
import { call, desktopOnly } from '../hostCall.ts';

export const vaultOps = {
  vaults: () => call('vaults'),
  vaultPick: () => call('vaultPick'),
  vaultAdd: (path: string) => call('vaultAdd', { path }),
  vaultUpdate: (id: string, patch: Ops['vaultUpdate']['args']['patch']) => call('vaultUpdate', { id, patch }),
  vaultRemove: (id: string) => call('vaultRemove', { id }),
  vaultScan: (id: string) => call('vaultScan', { id }),
  vaultSearch: (id: string, allow: string[], query: string) => call('vaultSearch', { id, allow, query }),
  vaultTasks: (id: string, allow: string[], query: string) => call('vaultTasks', { id, allow, query }),
  vaultNotes: (id: string, allow: string[], query: string) => call('vaultNotes', { id, allow, query }),
  vaultNote: (id: string, rel: string, allow: string[], full?: boolean) =>
    call('vaultNote', { id, rel, allow, ...(full === undefined ? {} : { full }) }),
};

export const vaultFallbacks: typeof vaultOps = {
  // vaults are folders on a computer; a browser can't read them
  async vaults() {
    return [];
  },
  async vaultPick() {
    return null;
  },
  async vaultAdd() {
    throw new Error('Connecting a vault works in the desktop app');
  },
  vaultUpdate: desktopOnly,
  async vaultRemove() {
    return true;
  },
  async vaultScan() {
    return { folders: [], notes: 0 };
  },
  async vaultSearch() {
    return [];
  },
  async vaultTasks() {
    return { tasks: [], open: 0, sent: 0, notes: 0, scanned: 0, stopped: false, filtered: false };
  },
  async vaultNotes() {
    return [];
  },
  async vaultNote() {
    throw new Error('Vault notes work in the desktop app');
  },
};
