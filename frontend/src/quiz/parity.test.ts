import cases from '../../../backend/internal/quiz/testdata/parity.json';
import { applyAnswer, nextQuestionId, pendingSlot, prune, slotInputs } from './engine';
import { computeResult } from './scoring';
import { pickFollowUp } from './selector';
import type { Answers, Picks } from './types';

/** The Go test (backend/internal/quiz/parity_test.go) checks the same file. */
test.each(cases.map((c, i) => [i, c] as const))('quiz %i gives the same result as the Go backend', async (_i, c) => {
  let answers: Answers = {};
  let picks: Picks = {};
  for (const [qid, oid] of c.answers) {
    expect(nextQuestionId(answers, picks)).toBe(qid);
    answers = applyAnswer(answers, picks, qid, oid);
    for (let slot = pendingSlot(answers, picks); slot; slot = pendingSlot(answers, picks)) {
      picks = { ...picks, [slot.id]: await pickFollowUp(slot.id, slotInputs(slot, answers)!) };
    }
    answers = prune(answers, picks);
  }
  const r = computeResult('parity', answers, picks);
  expect({
    score: r.score,
    areas: Object.fromEntries(r.areas.map((a) => [a.area, a.score])),
    insights: r.insights.map((x) => x.id),
    suggestions: r.suggestions.map((x) => x.id),
    whatIf: r.whatIf.flatMap((w) => w.alternatives.map((a) => `${w.questionId}=${a.optionId}:${a.score}`)),
    answerCode: r.answerCode,
  }).toEqual({
    score: c.score,
    areas: c.areas,
    insights: c.insights,
    suggestions: c.suggestions,
    whatIf: c.whatIf,
    answerCode: c.answerCode,
  });
});
