import { candidates, type FollowUpDef, type SlotId } from './followups';
import { QUESTION_BY_ID } from './questions';
import type { Answers, Pick } from './types';

/**
 * Chooses ONE follow-up question for a slot.
 *
 * The server builds the candidate list with fixed rules (followups.ts); a selector can only rank it.
 * The production backend (Go on AWS Lambda) uses Claude on Amazon Bedrock as the selector; it receives
 * only the chosen answer labels (no session id, no free text) and must return one candidate id.
 * Anything else – an unknown id, an error, a refusal or a timeout – falls back to the rules choice.
 */
export interface FollowUpSelector {
  readonly name: 'ai' | 'rules';
  choose(input: SelectorInput): Promise<string>;
}

export interface SelectorInput {
  slot: SlotId;
  /** Answered questions as plain text: what the person chose, nothing else. */
  answers: { question: string; answer: string }[];
  candidates: { id: string; text: string; purpose: string }[];
}

export const rulesSelector: FollowUpSelector = {
  name: 'rules',
  choose: async (input) => input.candidates[0].id, // candidates are already sorted by the rules
};

const TIMEOUT_MS = 2500;

/** Stable fingerprint of the answers a slot depends on (everything answered so far, sorted). */
export function slotKey(slot: SlotId, a: Answers): string {
  return slot + ':' + Object.keys(a).sort().map((k) => `${k}=${a[k]}`).join('&');
}

export function selectorInput(slot: SlotId, a: Answers, list: FollowUpDef[]): SelectorInput {
  return {
    slot,
    answers: Object.entries(a)
      .filter(([qid]) => QUESTION_BY_ID[qid])
      .map(([qid, oid]) => ({
        question: QUESTION_BY_ID[qid].text,
        answer: QUESTION_BY_ID[qid].options.find((o) => o.id === oid)?.label ?? oid,
      })),
    candidates: list.map((q) => ({ id: q.id, text: q.text, purpose: q.purpose })),
  };
}

/** Choose with the given selector, validate, fall back to the rules. Never throws. */
export async function pickFollowUp(slot: SlotId, a: Answers, selector: FollowUpSelector = rulesSelector): Promise<Pick> {
  const list = candidates(slot, a);
  const key = slotKey(slot, a);
  const fallback: Pick = { questionId: list[0].id, key, chosenBy: 'rules' };
  if (selector.name === 'rules' || list.length === 1) return fallback;
  try {
    const id = await Promise.race([
      selector.choose(selectorInput(slot, a, list)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
    ]);
    // The selector may only pick from the server's list.
    return list.some((q) => q.id === id) ? { questionId: id, key, chosenBy: 'ai' } : fallback;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------- result: insights + suggestions

/**
 * On the result, the selector may choose WHICH items from the reviewed library are shown and in which
 * order – never their text. Input: the answers and the applicable items (already filtered by rules).
 */
export interface ResultSelector {
  readonly name: 'ai' | 'rules';
  choose(input: {
    answers: { question: string; answer: string }[];
    insights: { id: string; text: string }[];
    suggestions: { id: string; title: string; text: string }[];
    want: { insights: number; suggestions: number };
  }): Promise<{ insightIds: string[]; suggestionIds: string[] }>;
}

/**
 * Accept a selector's choice only if it is a valid subset: known ids, no repeats, the exact count.
 * Otherwise return null and the rules order is used.
 */
export function validSubset(ids: unknown, allowed: string[], count: number): string[] | null {
  if (!Array.isArray(ids) || ids.length !== Math.min(count, allowed.length)) return null;
  if (new Set(ids).size !== ids.length) return null;
  return ids.every((id) => typeof id === 'string' && allowed.includes(id)) ? (ids as string[]) : null;
}
