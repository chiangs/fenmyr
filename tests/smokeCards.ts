// The smoke checks for connectors, tags and pictures on the board, in an app of their own.
import { connectors, noteTags, tags } from './smoke/board.ts';
import { docTags } from './smoke/docTags.ts';
import { pictures } from './smoke/pictures.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of cards', async t => {
  await connectors(t);
  await tags(t);
  await noteTags(t);
  await docTags(t);
  await pictures(t);
}).catch(crashed('Smoke test of cards'));
