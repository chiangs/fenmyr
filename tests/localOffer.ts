// What Myra says when the model a call was to run on can't take it, and which local model she offers in Claude's place:
// the last one the person chose, and only while the server lists it and it can do the job.
import assert from 'node:assert';
import { ERROR_CODES } from '../src/shared/hostError.ts';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import { localInstead, stoppedWords } from '../src/shared/localOffer.ts';
import type { LocalChoice, ModelEntry, ProviderModels } from '../src/shared/models.ts';
import { checks } from './support/checks.ts';

const c = checks();
const model = (id: string, context = 32_000): ModelEntry => ({ id, name: id.toUpperCase(), efforts: [], context });
const local = (...models: ModelEntry[]): ProviderModels => ({ provider: 'ollama', name: 'Ollama', models });
const claude: ProviderModels = { provider: 'claude-code', name: 'Claude Code', models: [model('opus')] };
const last = (id: string): LocalChoice => ({ provider: 'ollama', id });
const figures = {
  ...LOCAL_FIGURES,
  jobs: {
    ask: { ...LOCAL_FIGURES.jobs.ask, cleared: false },
    rewrite: { ...LOCAL_FIGURES.jobs.rewrite, cleared: true },
  },
};
const instead = (lists: ProviderModels[], chosen?: LocalChoice) => localInstead('rewrite', chosen, lists, figures);

await c.check('each way a local model can fail to take a call names the model and what to do', () => {
  const words = ERROR_CODES.filter(code => stoppedWords(code, 'small:4b') !== undefined);
  assert.deepStrictEqual(words, ['no-server', 'no-model', 'not-local', 'bad-reply']);
  for (const code of words) assert.match(stoppedWords(code, 'small:4b') ?? '', /small:4b/, code);
});
await c.check('a choice that couldn’t be read has no name to say, whatever went wrong', () => {
  for (const code of ERROR_CODES) assert.match(stoppedWords(code, '') ?? '', /can’t tell which local model/, code);
});
await c.check('the last local model is the one offered, by its name', () => {
  const found = instead([claude, local(model('a'), model('b'))], last('b'));
  assert.deepStrictEqual(found?.run, last('b'));
  assert.match(found?.words ?? '', /on B, on this computer/);
});
await c.check('with none chosen before, or that one gone, she says one could and picks none', () => {
  for (const chosen of [undefined, last('gone')]) {
    const found = instead([local(model('a'))], chosen);
    assert.ok(found && found.run === undefined);
    assert.match(found.words, /pick one from my model menu/);
  }
});
await c.check('a last model whose window is too small is not offered', () => {
  const tiny = model('tiny', 500);
  assert.strictEqual(instead([local(tiny)], last('tiny')), undefined);
  assert.strictEqual(instead([local(tiny, model('a'))], last('tiny'))?.run, undefined);
});
await c.check('nothing is offered with no local model there, and Claude’s own are never it', () => {
  assert.strictEqual(instead([], last('a')), undefined);
  assert.strictEqual(instead([claude], last('opus')), undefined);
});
await c.check('a job no local model is cleared for is not offered to one', () => {
  assert.strictEqual(localInstead('ask', last('a'), [local(model('a'))], figures), undefined);
});
c.done();
