// The smoke checks for Myra's chat: slash commands and the find bar, her input's keys, earlier chats and her instructions,
// in an app of their own.
import { chatHistory } from './smoke/board.ts';
import { chatInput } from './smoke/chatInput.ts';
import { crashed, runSmoke } from './smoke/session.ts';
import { commandsInPrompt, slash } from './smoke/slash.ts';

runSmoke('Smoke test of the chat', async t => {
  await slash(t);
  await chatInput(t);
  await chatHistory(t);
  await commandsInPrompt(t);
}).catch(crashed('Smoke test of the chat'));
