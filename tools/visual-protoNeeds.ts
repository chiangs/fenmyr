import os from 'node:os';
import { still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// What a prototype needs, said before anything is made: Templates → Prototype with Myra's thinking off, and with Claude
// Code missing. The base has no such dialog and goes straight on to ask which project the prototype is for.
const fromTemplates: Step = async page => {
  await page.evaluate(() => {
    const H = window.__fenmyr,
      row = H.templateEntries().find(e => e.kind === 'prototype');
    if (row) void H.runTemplate(row);
  });
  await page.waitForSelector('.tdlg');
  await still(page);
};

// Claude Code nowhere the app looks: not where it usually lives, and not on a PATH the login shell could find
const noClaude = {
  PATH: (process.env.PATH ?? '')
    .split(':')
    .filter(p => !p.startsWith(os.homedir()))
    .join(':'),
};

export const PROTO_NEEDS_GROUPS: Record<string, Group> = {
  'needs-thinking': { settings: { ai: false }, states: [['dialog', fromTemplates]] },
  'needs-thinking-dark': { settings: { ai: false, theme: 'dark' }, states: [['dialog', fromTemplates]] },
  'needs-claude': { env: noClaude, states: [['dialog', fromTemplates]] },
  'needs-claude-dark': { env: noClaude, settings: { theme: 'dark' }, states: [['dialog', fromTemplates]] },
  'needs-claude-phone': { env: noClaude, phone: true, states: [['dialog', fromTemplates]] },
};
