import type { Ops } from '../../shared/ops.ts';
import type { Untrusted } from '../util.ts';

export type Handlers = {
  [K in keyof Ops]: (args: Untrusted<Ops[K]['args']>) => Ops[K]['result'] | Promise<Ops[K]['result']>;
};
