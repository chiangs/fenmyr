import type { Message } from '../engine/flow.ts';
import type { State } from '../engine/run.ts';
import { clockText, stepBy } from './walkWords.ts';

// What happened to one person, in the order it happened: the messages that reached them, and the steps of theirs that
// started and finished, with what they chose. Pure, so Node can read it.

export type FeedItem =
  | { kind: 'note'; when: string; text: string }
  | { kind: 'message'; when: string; how: string; reminder: boolean; subject: string; text: string };

const HOW: Record<Message['via'], string> = { email: 'Email', letter: 'Letter', portal: 'Portal', call: 'Call' };

export function feedOf(s: State, person: string): FeedItem[] {
  return s.events.flatMap((e): FeedItem[] => {
    const when = clockText(e.at);
    switch (e.kind) {
      case 'message': {
        if (e.to !== person) return [];
        const sent = s.flow.messages.find(m => m.id === e.message);
        const reminder = s.flow.reminders.some(r => r.send === e.message);
        const how = reminder ? 'Reminder' : HOW[sent?.via ?? 'email'];
        return [{ kind: 'message', when, how, reminder, subject: e.subject, text: e.text }];
      }
      case 'start':
      case 'finish':
      case 'stopped': {
        const step = s.flow.steps.find(x => x.id === e.step);
        if (!step || stepBy(s.flow, e.step) !== person) return [];
        if (e.kind === 'start') return [{ kind: 'note', when, text: `Started ${step.name}` }];
        if (e.kind === 'stopped') return [{ kind: 'note', when, text: `Nothing came after ${step.name}` }];
        const chose = e.choice === undefined ? '' : ` and chose ${e.choice}`;
        return [{ kind: 'note', when, text: `Finished ${step.name}${chose}` }];
      }
      case 'move':
      case 'reminder':
      case 'end':
      case 'broke':
      case 'loop':
        return [];
      default: {
        const unhandled: never = e;
        return unhandled;
      }
    }
  });
}
