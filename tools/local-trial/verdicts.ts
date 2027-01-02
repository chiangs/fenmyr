// What the judge's scores come to for each model, and whether the judge can be trusted: what it made of the answers put there
// to be failed, how far its two rounds agree, whether its scores go with length, and how often the maintainer agreed.
import {
  type Answer,
  answerOf,
  answersOf,
  isJudged,
  type Judged,
  KEPT,
  plantedFor,
  ROUNDS,
  type Tags,
  type Verdict,
} from './judge.ts';
import type { Run } from './raw.ts';

const mean = (of: readonly number[]) => of.reduce((a, b) => a + b, 0) / of.length;

/** Each answer's score: the middle of its rounds. Throws when one is without all of them, since a part would be read as all. */
export function scoresOf(answers: readonly Answer[], verdicts: readonly Verdict[]): Map<string, number> {
  const by = Map.groupBy(verdicts, v => v.answer),
    left = answers.filter(a => new Set(by.get(a.id)?.map(v => v.round)).size < ROUNDS);
  if (left.length) throw new Error(`${left.length} answers aren't judged yet. Start the judge again to go on.`);
  return new Map(answers.map(a => [a.id, mean((by.get(a.id) ?? []).map(v => v.score))]));
}

/** How far scores go up with length, from -1 to 1, among answers to the same task, since tasks differ in both. */
export function lengthPull(answers: readonly Answer[], scores: ReadonlyMap<string, number>): number {
  const pairs = [...Map.groupBy(answers, a => a.task).values()].flatMap(same => {
    const long = mean(same.map(a => a.text.length)),
      high = mean(same.map(a => scores.get(a.id) ?? 0));
    return same.map(a => [a.text.length / long - 1, (scores.get(a.id) ?? 0) - high] as const);
  });
  const sum = (f: (x: number, y: number) => number) => pairs.reduce((all, [x, y]) => all + f(x, y), 0),
    spread = Math.sqrt(sum(x => x * x) * sum((_, y) => y * y));
  return spread ? sum((x, y) => x * y) / spread : 0;
}

type JudgedRow = {
  tag: string;
  job: Judged;
  calls: number;
  /** The share of its answers that are right by rule and that the judge would keep, with the lowest and highest of the
   *  times each task was run. */
  kept: { rate: number; low: number; high: number };
  /** The middle score of the ones that are right by rule, when there are any. */
  score?: number;
  /** Each task with answers the judge wouldn't keep, and what it said of the worst. */
  short: Record<string, { answers: number; why: string }>;
};
export type JudgedFigures = {
  rows: JudgedRow[];
  /** Answers put there to be failed, and how many of them passed. */
  planted: { answers: number; passed: number };
  /** The share of the models' answers that both rounds would keep, or both wouldn't, when there are any. Two judgings
   *  of the same answers differ by more: up to 10 points for one model on 2 January 2027. */
  steady?: number;
  lengthPull: Record<Judged, number>;
};

function rowOf(
  tag: string,
  job: Judged,
  runs: readonly Run[],
  scores: ReadonlyMap<string, number>,
  verdicts: readonly Verdict[],
): JudgedRow {
  const read = runs.map(run => {
      const a = answerOf(run),
        score = a && scores.get(a.id);
      return { run, a, score, kept: score !== undefined && score >= KEPT };
    }),
    rates = [...Map.groupBy(read, r => r.run.run).values()].map(round => mean(round.map(r => Number(r.kept)))),
    scored = read.flatMap(r => r.score ?? []),
    short = Map.groupBy(
      read.filter(r => r.a && !r.kept),
      r => r.run.task,
    );
  const whyOf = (ids: ReadonlySet<string | undefined>) =>
    verdicts.filter(v => ids.has(v.answer)).sort((a, b) => a.score - b.score)[0]?.why ?? '';
  return {
    tag,
    job,
    calls: runs.length,
    kept: { rate: mean(read.map(r => Number(r.kept))), low: Math.min(...rates), high: Math.max(...rates) },
    ...(scored.length ? { score: mean(scored) } : {}),
    short: Object.fromEntries(
      [...short].map(([task, of]) => [task, { answers: of.length, why: whyOf(new Set(of.map(r => r.a?.id))) }]),
    ),
  };
}

export function judgedFigures(runs: readonly Run[], tags: Tags, verdicts: readonly Verdict[]): JudgedFigures {
  const all = answersOf(runs, tags),
    scores = scoresOf(all, verdicts),
    planted = new Set(all.map(a => plantedFor(a.job, a.task).id)),
    given = all.filter(a => !planted.has(a.id)),
    kept = (id: string) => (scores.get(id) ?? 0) >= KEPT,
    rounds = Map.groupBy(verdicts, v => v.answer);
  const pull = (job: Judged) =>
    lengthPull(
      given.filter(a => a.job === job),
      scores,
    );
  const rows = (['rewrite', 'ask'] as const).flatMap(job =>
    tags[job].map(tag => {
      const own = runs.filter(r => r.tag === tag && r.job === job && isJudged(r));
      if (!own.length) throw new Error(`There are no answers of ${tag} to judge.`);
      return rowOf(tag, job, own, scores, verdicts);
    }),
  );
  const agree = given.filter(a => new Set(rounds.get(a.id)?.map(v => v.score >= KEPT)).size === 1);
  return {
    rows,
    planted: { answers: planted.size, passed: [...planted].filter(kept).length },
    ...(given.length ? { steady: agree.length / given.length } : {}),
    lengthPull: { rewrite: pull('rewrite'), ask: pull('ask') },
  };
}
