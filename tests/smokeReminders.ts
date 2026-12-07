// The smoke checks for due dates, Myra's greeting and her birthday, in an app of their own.
import { birthday } from './smoke/birthday.ts';
import { reminders } from './smoke/reminders.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of reminders and birthdays', async t => {
  await reminders(t);
  await birthday(t);
}).catch(crashed('Smoke test of reminders and birthdays'));
