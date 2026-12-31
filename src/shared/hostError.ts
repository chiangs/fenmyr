import { isRecord } from './model.ts';

// What an error says about itself when it crosses the bridge. The page branches on the code, never on the words, which
// are for a person to read and change with the wording.
export const ERROR_CODES = [
  'failed', // anything not named below: the words are all there is
  'missing', // what was asked for isn't there
  'bad-args',
  'unknown-op',
  'timeout',
  'not-sent', // the question was refused before any of it left, and the words say why
  'no-claude', // Claude Code isn't on this computer
  'signin', // Claude Code is here but not signed in
  'no-server', // the local model's server isn't answering
  'no-model', // that server no longer has the model
  'not-local', // a local model is chosen and this job needs Claude
  'bad-reply', // the local model's answer was still unusable after one more try
  'refused', // the host won't do it as things stand, and its own words say why
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** The code a value names, or undefined when it names none we know. */
export const asCode = (x: unknown): ErrorCode | undefined => ERROR_CODES.find(c => c === x);

// not a parameter property: Node runs this file by stripping types, and a parameter property is more than types
export class HostError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'HostError';
    this.code = code;
  }
}

/** The failure reply the host sends for an operation. */
export type ErrorReply = { code: ErrorCode; message: string };

/** What the host sends back for whatever an operation threw: a HostError keeps its code, anything else is `failed`. */
export const errorReply = (err: unknown): ErrorReply => ({
  code: err instanceof HostError ? err.code : 'failed',
  message: err instanceof Error && err.message ? err.message : String(err),
});

/** The page's side of the boundary: a reply with a code we know becomes that HostError, and anything else is `failed`
 *  with its own words. */
export function readHostError(value: unknown): HostError {
  if (value instanceof HostError) return value;
  if (isRecord(value) && typeof value.message === 'string')
    return new HostError(asCode(value.code) ?? 'failed', value.message);
  return new HostError('failed', value instanceof Error ? value.message : String(value));
}
