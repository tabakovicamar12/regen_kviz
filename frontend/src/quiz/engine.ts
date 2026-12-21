import { FOLLOWUP_BY_ID, SLOTS, reasonFor, type Slot } from './followups';
import { QUESTIONS, QUESTION_BY_ID, publicQuestion } from './questions';
import { slotKey } from './selector';
import { ApiError, type Answers, type Picks, type Question, type QuizState } from './types';

/*
 * Question path. Pure functions: the same answers and picks always give the same path.
 *  - base questions: fixed order, branching with showIf (training_days 0–1 -> training_barrier)
 *  - adaptive slots: after a slot's anchor question, the follow-up the server picked for it
 */

/** Base questions on the path (no follow-ups). */
export function basePath(answers: Answers): string[] {
  return QUESTIONS.filter((q) => !q.showIf || q.showIf(answers)).map((q) => q.id);
}

/** The answers a slot is based on: base questions up to and including its anchor. */
export function slotInputs(slot: Slot, answers: Answers): Answers | null {
  const path = basePath(answers);
  const upTo = path.slice(0, path.indexOf(slot.after) + 1);
  if (!upTo.length || upTo.some((id) => answers[id] === undefined)) return null; // not reached yet
  return Object.fromEntries(upTo.map((id) => [id, answers[id]]));
}

/** A slot's pick counts only while the answers it was based on are unchanged. */
function validPick(slot: Slot, answers: Answers, picks: Picks): string | null {
  const inputs = slotInputs(slot, answers);
  const p = picks[slot.id];
  return inputs && p && p.key === slotKey(slot.id, inputs) ? p.questionId : null;
}

export function visiblePath(answers: Answers, picks: Picks = {}): string[] {
  const out: string[] = [];
  for (const id of basePath(answers)) {
    out.push(id);
    const slot = SLOTS.find((s) => s.after === id);
    const pick = slot && validPick(slot, answers, picks);
    if (pick) out.push(pick);
  }
  return out;
}

/** First slot that has been reached but has no (valid) pick yet; the server must pick before answering. */
export function pendingSlot(answers: Answers, picks: Picks): Slot | null {
  for (const slot of SLOTS) {
    const inputs = slotInputs(slot, answers);
    if (!inputs) return null;
    if (!validPick(slot, answers, picks)) return slot;
  }
  return null;
}

/** Remove answers to questions that are no longer on the path (e.g. after changing a branching answer). */
export function prune(answers: Answers, picks: Picks = {}): Answers {
  const path = new Set(visiblePath(answers, picks));
  const out: Answers = {};
  for (const [qid, oid] of Object.entries(answers)) if (path.has(qid)) out[qid] = oid;
  // A second pass: removing an answer may hide further questions.
  return Object.keys(out).length === Object.keys(answers).length ? out : prune(out, picks);
}

/**
 * Estimated path length for the counter and progress bar. Before the branching question is answered,
 * we assume the more common branch (regular training); every slot always gets a follow-up.
 */
const ESTIMATE_DEFAULTS: Answers = { training_days: '2_3' };
export function estimatedTotal(answers: Answers): number {
  return basePath({ ...ESTIMATE_DEFAULTS, ...answers }).length + SLOTS.length;
}

export function nextQuestionId(answers: Answers, picks: Picks = {}): string | null {
  return visiblePath(answers, picks).find((id) => answers[id] === undefined) ?? null;
}

/** All base questions answered (enough for the score). */
export function baseComplete(answers: Answers): boolean {
  return basePath(answers).every((id) => answers[id] !== undefined);
}

export function isComplete(answers: Answers, picks: Picks = {}): boolean {
  return nextQuestionId(answers, picks) === null && pendingSlot(answers, picks) === null;
}

const defOf = (id: string) => QUESTION_BY_ID[id] ?? FOLLOWUP_BY_ID[id];

/** Check that the answer is valid: the question exists, is on the path, and the option belongs to it. */
export function validateAnswer(answers: Answers, picks: Picks, questionId: string, optionId: string): void {
  const q = defOf(questionId);
  if (!q) throw new ApiError('INVALID_QUESTION', `Neznano vprašanje: ${questionId}`);
  const path = visiblePath(answers, picks);
  if (!path.includes(questionId)) {
    throw new ApiError('INVALID_QUESTION', `Vprašanje ${questionId} ni na trenutni poti.`);
  }
  // A question may be answered only once all questions before it on the path are answered.
  const firstOpen = path.find((id) => answers[id] === undefined);
  if (firstOpen && path.indexOf(questionId) > path.indexOf(firstOpen)) {
    throw new ApiError('INVALID_QUESTION', `Najprej odgovori na ${firstOpen}.`);
  }
  if (!q.options.some((o) => o.id === optionId)) {
    throw new ApiError('INVALID_OPTION', `Neveljaven odgovor "${optionId}" za ${questionId}.`);
  }
}

/**
 * Apply an answer (validated). Returns the new answers, NOT yet pruned: the server first re-picks
 * the slots whose inputs changed, then prunes – so a follow-up that is picked again keeps its answer.
 * Same answer = same object (idempotent).
 */
export function applyAnswer(answers: Answers, picks: Picks, questionId: string, optionId: string): Answers {
  validateAnswer(answers, picks, questionId, optionId);
  if (answers[questionId] === optionId) return answers;
  return { ...answers, [questionId]: optionId };
}

/** Question as the client sees it: internal rules stripped, follow-ups carry "why this question". */
function clientQuestion(id: string, answers: Answers, picks: Picks): Question {
  const f = FOLLOWUP_BY_ID[id];
  if (!f) return publicQuestion(QUESTION_BY_ID[id]);
  const pick = Object.values(picks).find((p) => p.questionId === id);
  const { slot: _s, eligible: _e, priority: _p, because: _b, purpose: _u, ...q } = f;
  return { ...q, adaptive: { reason: reasonFor(f, answers), chosenBy: pick?.chosenBy ?? 'rules' } };
}

export function buildState(sessionId: string, revision: number, answers: Answers, picks: Picks): QuizState {
  const path = visiblePath(answers, picks);
  const nextId = nextQuestionId(answers, picks);
  const answeredPath = path.filter((id) => answers[id] !== undefined);
  return {
    sessionId,
    revision,
    answers,
    current: nextId ? clientQuestion(nextId, answers, picks) : null,
    position: nextId ? path.indexOf(nextId) + 1 : path.length,
    total: nextId ? Math.max(estimatedTotal(answers), path.length) : path.length,
    answeredPath,
    history: answeredPath.map((id) => clientQuestion(id, answers, picks)),
  };
}
