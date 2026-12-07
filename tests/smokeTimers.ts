// The smoke checks for /timer, how its end glows, and timers from plain sentences, in an app of their own.
import { crashed, runSmoke } from './smoke/session.ts';
import { timers } from './smoke/timers.ts';

runSmoke('Smoke test of timers', timers).catch(crashed('Smoke test of timers'));
