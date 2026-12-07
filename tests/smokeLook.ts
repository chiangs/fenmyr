// The smoke checks for icons, the default font, the starter boards, the Kanban template, a collection's count and the
// licences, in an app of their own.
import { collectionCount, look } from './smoke/look.ts';
import { licences } from './smoke/panels.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of looks', async t => {
  await look(t);
  await collectionCount(t);
  await licences(t);
}).catch(crashed('Smoke test of looks'));
