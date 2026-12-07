// The smoke checks for your own templates and Obsidian vaults, in an app of their own.
import { library } from './smoke/library.ts';
import { crashed, runSmoke } from './smoke/session.ts';

runSmoke('Smoke test of templates and vaults', library).catch(crashed('Smoke test of templates and vaults'));
