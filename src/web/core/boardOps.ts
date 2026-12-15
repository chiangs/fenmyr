import type { Board, StoredBoard } from '../../shared/model.ts';
import { parseBoard } from '../../shared/model.ts';
import type { Ops } from '../../shared/ops.ts';
import { storedBoard } from '../../shared/stored.ts';
import { call } from '../hostCall.ts';

type IndexRow = { id: string };
const LS = 'fenmyr:';

export const boardOps = {
  list: () => call('list'),
  load: async (id: string) => parseBoard(await call('load', { id })),
  save: (board: Board | StoredBoard) => call('save', { board: storedBoard(board) }),
  remove: (id: string) => call('remove', { id }),
  templates: () => call('templates'),
  saveTemplate: (template: Ops['saveTemplate']['args']['template']) => call('saveTemplate', { template }),
  removeTemplate: (id: string) => call('removeTemplate', { id }),
  folders: () => call('folders'),
  saveFolders: (folders: unknown) => call('saveFolders', { folders }),
  keptAside: () => call('keptAside'),
};

export const boardFallbacks: typeof boardOps = {
  async list() {
    return JSON.parse(localStorage.getItem(`${LS}index`) || '[]');
  },
  async load(id: string): Promise<StoredBoard | null> {
    const s = localStorage.getItem(`${LS}board:${id}`);
    return s ? parseBoard(JSON.parse(s)) : null;
  },
  async save(unsaved: StoredBoard) {
    const board = storedBoard(unsaved);
    localStorage.setItem(`${LS}board:${board.id}`, JSON.stringify(board));
    const idx = JSON.parse(localStorage.getItem(`${LS}index`) || '[]').filter((b: IndexRow) => b.id !== board.id);
    idx.unshift({
      id: board.id,
      name: board.name,
      color: board.color,
      folder: board.folder || null,
      parent: board.parent || null,
      updated: Date.now(),
    });
    localStorage.setItem(`${LS}index`, JSON.stringify(idx));
    return true;
  },
  async templates() {
    return JSON.parse(localStorage.getItem(`${LS}templates`) || '[]');
  },
  async saveTemplate(t: IndexRow) {
    const all = JSON.parse(localStorage.getItem(`${LS}templates`) || '[]').filter((x: IndexRow) => x.id !== t.id);
    all.push(t);
    localStorage.setItem(`${LS}templates`, JSON.stringify(all));
    return true;
  },
  async removeTemplate(id: string) {
    localStorage.setItem(
      `${LS}templates`,
      JSON.stringify(JSON.parse(localStorage.getItem(`${LS}templates`) || '[]').filter((x: IndexRow) => x.id !== id)),
    );
    return true;
  },
  async folders() {
    return JSON.parse(localStorage.getItem(`${LS}folders`) || '[]');
  },
  async saveFolders(folders: unknown) {
    localStorage.setItem(`${LS}folders`, JSON.stringify(folders));
    return true;
  },
  // a browser keeps boards in its own storage, which has no file to set aside
  async keptAside() {
    return [];
  },
  async remove(id: string) {
    localStorage.removeItem(`${LS}board:${id}`);
    localStorage.setItem(
      `${LS}index`,
      JSON.stringify(JSON.parse(localStorage.getItem(`${LS}index`) || '[]').filter((b: IndexRow) => b.id !== id)),
    );
    return true;
  },
};
