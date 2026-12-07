// The smoke checks for the sidebar's rows, their order and deleting a project, a folder or a board, in an app of their own.
import { rowHover } from './smoke/board.ts';
import { boardOrder } from './smoke/chrome.ts';
import { deleteConfirm, deleteCurrent, deleteLastBoard } from './smoke/deletes.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of boards', async t => {
  await rowHover(t);
  await boardOrder(t);
  await deleteConfirm(t);
  await deleteCurrent(t);
  await deleteLastBoard(t);
}).catch(crashed('Smoke test of boards'));
