import * as claude from '../claude.ts';
import { serverState, setServer } from '../localModels.ts';
import { listModels } from '../models.ts';
import * as speech from '../speech.ts';
import { resetUsage, usageSummary } from '../usage.ts';
import { need } from '../util.ts';
import { send } from '../windowState.ts';
import type { Handlers } from './types.ts';

export const myraHandlers = {
  usage: () => usageSummary(),
  resetUsage: () => resetUsage(),
  ask: a => claude.ask(a),
  askStop: a => claude.askStop(need.id(a.id, 'ask id')),
  rewrite: a => claude.rewrite(a, state => send('localModel', state)),
  connections: () => claude.connections(),
  models: a => listModels(a.provider),
  localServer: () => serverState(),
  localServerSet: a => setServer(need.text(a.address, 'address')),
  higgsQuote: a => claude.higgsQuote(a),
  higgsMake: a => claude.higgsMake(a),
  drawFill: a => claude.drawFill(a),
  speechStatus: () => speech.status(),
  transcribe: a => speech.transcribe(need.text(a.audio, 'audio')),
} satisfies Partial<Handlers>;
