// What the tests of Myra's swim lanes share (#464): the reply that drafts a leave request in four lanes, who does each step, and
// where the lanes and steps ended up. Plain Node, no page.
import { sitsIn } from '../../src/shared/processSeed.ts';
import { byTitle, type Lists, sections } from './chartPlan.ts';

// "draft the leave request: the employee asks, their manager approves, HR records it, over 10 days needs the director"
export const step = (key: string, title: string) => ({ type: 'note', key, title });
export const LEAVE = {
  add: [
    step('start', 'Start'),
    step('ask', 'Ask for leave'),
    step('approve', 'Approve the request'),
    step('record', 'Record the leave'),
    step('long', 'Approve long leave'),
    step('end', 'End'),
  ],
  connect: [
    { a: 'start', b: 'ask', kind: 'flow' },
    { a: 'ask', b: 'approve', kind: 'flow' },
    { a: 'approve', b: 'record', kind: 'flow', label: '10 days or under' },
    { a: 'approve', b: 'long', kind: 'flow', label: 'over 10 days' },
    { a: 'long', b: 'record', kind: 'flow' },
    { a: 'record', b: 'end', kind: 'flow' },
  ],
  charts: [
    {
      shape: 'lanes',
      name: 'Leave request',
      lanes: [
        { name: 'Employee', cards: ['start', 'ask'] },
        { name: 'Manager', cards: ['approve'] },
        { name: 'HR', cards: ['record', 'end'] },
        { name: 'Director', cards: ['long'] },
      ],
    },
  ],
};
export const WHO = [
  ['Start', 'Employee'],
  ['Ask for leave', 'Employee'],
  ['Approve the request', 'Manager'],
  ['Record the leave', 'HR'],
  ['End', 'HR'],
  ['Approve long leave', 'Director'],
] as const;
export const EMPTY: Lists = { cards: [], tray: [], wires: [] };
export const lanesOf = (b: Lists) => sections(b);
export const inLanes = (b: Lists, title: string) => lanesOf(b).filter(s => sitsIn(s, byTitle(b, title)));
