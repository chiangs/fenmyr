import { workUnits } from './clock.ts';
import { hoursText } from './cond.ts';
import type { Flow, Source } from './flow.ts';
import { spanOfDay } from './hours.ts';
import {
  arriveText,
  busyText,
  handlesWords,
  inProgressText,
  meetsWords,
  mixValues,
  peopleText,
  percent,
  volumeText,
} from './numberWords.ts';
import { isSaid } from './volume.ts';
import { personName, stepName } from './words.ts';

// Each number of a flow that a change build is checked for (unaskedNumbers.ts), as a slot: which key of which part holds it,
// and how one version of the flow has it, who said it, the figures in it and how it reads. Pure.

type Said = { cards: string[]; source?: Source };

// the keys that live in the volume, and not in a list of parts
export type InVolume = 'volume' | 'busy' | 'inProgress' | 'arrive';
export type Key =
  | InVolume
  | 'takes'
  | 'takesRange'
  | 'work'
  | 'mix'
  | 'share'
  | 'handles'
  | 'meets'
  | 'people'
  | 'hours';
export const inVolume = (key: Key): key is InVolume =>
  key === 'volume' || key === 'busy' || key === 'inProgress' || key === 'arrive';
export type Slot = { key: Key; id: string };
// the number of a slot as one version has it: who said it, the figures it holds (`rate` is so many a day or a week, `hours` a
// step's time or its work, which `said` doesn't hold, `span` the ends of a step's range and `day` the hours of the day a
// person works from and to) and how it reads. `owners` are the cards a change of which could ask for it when no card said
// it: a step's own, for its time and its work.
export type Read = {
  said: Said;
  plain: number[];
  rate?: number;
  hours?: number;
  span?: number[];
  day?: number[];
  shares: number[];
  words: string;
  owners?: string[];
  // a step's work that is all of it, which holds no figure for a request to say
  all?: true;
  // when cases come in, which holds no figure either: the words of a request say it
  arrive?: 'office' | 'always';
};

// each way a slot reads in a flow: who said it, the figures it holds and how it is told
export function read(f: Flow, { key, id }: Slot): Read | undefined {
  switch (key) {
    case 'volume': {
      if (!f.volume) return undefined;
      const { busy: _apart, inProgress: _alone, arrive: _when, ...volume } = f.volume;
      return {
        said: volume,
        plain: [],
        rate: f.volume.perWeek,
        shares: [],
        words: `how many ${f.volume.many} come in, ${volumeText(f.volume)}`,
      };
    }
    case 'busy': {
      const { volume } = f;
      const busy = volume?.busy;
      if (!volume || !busy) return undefined;
      // the busy weeks are one number, said when each period is, and any change to one of them changes it
      const source = busy.find(b => b.source !== undefined)?.source;
      const told = busy.every(isSaid)
        ? { cards: busy.flatMap(b => b.cards), ...(source ? { source } : {}) }
        : { cards: [] };
      const said = { ...told, busy };
      return {
        said,
        plain: busy.flatMap(b => [b.fromWeek, b.toWeek, b.perWeek]),
        shares: [],
        words: `how many ${volume.many} come in, ${busy.map(b => busyText(volume, b)).join(', and ')}`,
      };
    }
    case 'inProgress': {
      const { volume } = f;
      const going = volume?.inProgress;
      return (
        volume &&
        going && {
          said: going,
          plain: [going.count],
          shares: [],
          words: `how many ${volume.many} are in progress as it starts, ${inProgressText(volume, going)}`,
        }
      );
    }
    case 'arrive': {
      const { volume } = f;
      const when = volume?.arrive;
      return (
        volume &&
        when && {
          said: when,
          plain: [],
          shares: [],
          words: `when ${volume.many} come in, ${arriveText(when.at)}`,
          arrive: when.at,
        }
      );
    }
    case 'takes': {
      const step = f.steps.find(x => x.id === id);
      return (
        step && {
          said: step.takesSaid ?? { cards: [] },
          plain: [],
          hours: step.takes,
          shares: [],
          words: `how long ${step.name} takes, ${hoursText(step.takes)}`,
          owners: step.cards,
        }
      );
    }
    case 'takesRange': {
      const step = f.steps.find(x => x.id === id);
      const r = step?.takesRange;
      if (!step || !r) return undefined;
      const words = `how much ${step.name} varies, ${hoursText(r.from)} to ${hoursText(r.to)}`;
      return { said: r, plain: [], span: [r.from, r.to], shares: [], words, owners: step.cards };
    }
    case 'work': {
      const step = f.steps.find(x => x.id === id);
      if (step?.work === undefined && step?.allWork === true)
        return {
          said: step.workSaid ?? { cards: [] },
          plain: [],
          shares: [],
          words: `how much of ${step.name} is work, all of it`,
          owners: step.cards,
          all: true,
        };
      if (step?.work === undefined) return undefined;
      // said in its role's working days, as the box where it is typed counts them
      const work = step.work === 0 ? 'none' : hoursText(step.work, workUnits(f, step.id).day);
      return {
        said: step.workSaid ?? { cards: [] },
        plain: [],
        hours: step.work,
        shares: [],
        words: `how much of ${step.name} is work, ${work}`,
        owners: step.cards,
      };
    }
    case 'mix': {
      const field = f.fields.find(x => x.id === id);
      const mix = field?.mix;
      if (!field || !mix) return undefined;
      const words = `how ${field.label} varies, ${mixValues(f, field, mix)}`;
      return 'from' in mix
        ? { said: mix, plain: [mix.from, mix.to], shares: [], words }
        : { said: mix, plain: [], shares: Object.values(mix.shares), words };
    }
    case 'share': {
      const move = f.moves.find(x => x.id === id);
      const share = move?.share;
      if (!move || !share) return undefined;
      const words = `how often ${move.choice ?? 'the choice'} is made after ${stepName(f, move.from)}, ${percent(share.of)}`;
      return { said: share, plain: [], shares: [share.of], words };
    }
    case 'handles': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.handles && {
          said: p.handles,
          plain: [],
          rate: p.handles.cases,
          shares: [],
          words: `what ${personName(f, id)} ${handlesWords(p.handles)}`,
        }
      );
    }
    case 'meets': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.meets && {
          said: p.meets,
          plain: [p.meets.everyWeeks, p.meets.upTo],
          shares: [],
          words: `when ${personName(f, id)} ${meetsWords(p.meets)}`,
        }
      );
    }
    case 'people': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.people && {
          said: p.people,
          plain: [p.people.count],
          shares: [],
          words: `how many people ${personName(f, id)} has, ${peopleText(p.people.count)}`,
        }
      );
    }
    case 'hours': {
      const p = f.people.find(x => x.id === id);
      return (
        p?.hours && {
          said: p.hours,
          plain: [],
          day: [p.hours.from, p.hours.to],
          shares: [],
          words: `when ${personName(f, id)} works, ${spanOfDay(p.hours)}`,
        }
      );
    }
    default: {
      const unhandled: never = key;
      return unhandled;
    }
  }
}

// every slot either version has, the volume first, then each step, field, move and person in the order the flow lists them
export function slotsOf(...flows: Flow[]): Slot[] {
  const slots: Slot[] = [
    { key: 'volume', id: '' },
    { key: 'busy', id: '' },
    { key: 'inProgress', id: '' },
    { key: 'arrive', id: '' },
  ];
  const add = (key: Exclude<Key, InVolume>, ids: string[]) => {
    for (const id of ids) if (!slots.some(s => s.key === key && s.id === id)) slots.push({ key, id });
  };
  for (const key of ['takes', 'takesRange', 'work'] as const)
    add(
      key,
      flows.flatMap(f => f.steps.map(x => x.id)),
    );
  add(
    'mix',
    flows.flatMap(f => f.fields.map(x => x.id)),
  );
  add(
    'share',
    flows.flatMap(f => f.moves.map(x => x.id)),
  );
  for (const key of ['handles', 'meets', 'people', 'hours'] as const)
    add(
      key,
      flows.flatMap(f => f.people.map(x => x.id)),
    );
  return slots;
}

export const hasItem = (f: Flow, { key, id }: Slot): boolean =>
  inVolume(key) ||
  ((key === 'takes' || key === 'takesRange' || key === 'work') && f.steps.some(x => x.id === id)) ||
  (key === 'mix' && f.fields.some(x => x.id === id)) ||
  (key === 'share' && f.moves.some(x => x.id === id)) ||
  ((key === 'handles' || key === 'meets' || key === 'people' || key === 'hours') && f.people.some(x => x.id === id));
