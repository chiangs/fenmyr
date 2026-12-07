// The smoke checks for Myra herself: perching on the chat, curiosity, Esc and M, and /animate, in an app of their own.
import { myra } from './smoke/myra.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of Myra', myra).catch(crashed('Smoke test of Myra'));
