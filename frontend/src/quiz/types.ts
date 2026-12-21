// Shared quiz contract. The Go backend (backend/internal/quiz/types.go) returns exactly these shapes,
// so the UI does not change when the mock API is swapped for the real one.

export type AreaId = 'sleep' | 'training' | 'wellbeing' | 'stress';

export type QuestionKind = 'scale' | 'choice';

export interface Option {
  id: string;
  label: string;
  /** Points 0–100 the answer contributes to its area. null = the answer only drives branching/suggestions. */
  points: number | null;
}

export interface Question {
  id: string;
  area: AreaId;
  kind: QuestionKind;
  text: string;
  /** Short, factual note under the answers (general knowledge, never medical advice). */
  note?: string;
  options: Option[];
  /** Set on adaptive follow-up questions: why this question was chosen for you. */
  adaptive?: { reason: string; chosenBy: 'ai' | 'rules' };
}

export type Answers = Record<string, string>; // questionId -> optionId

/**
 * Follow-up chosen for a slot. `key` fingerprints the answers the choice was based on:
 * when those answers change, the choice is made again (same answers -> same choice).
 */
export interface Pick {
  questionId: string;
  key: string;
  chosenBy: 'ai' | 'rules';
}
export type Picks = Record<string, Pick>; // slotId -> pick

export interface QuizState {
  sessionId: string;
  /** Version of the answers; increases with every accepted change. Protects against double submission. */
  revision: number;
  answers: Answers;
  /** The current question (null = quiz finished). */
  current: Question | null;
  /** 1-based position of the current question on the current path. */
  position: number;
  /** Estimated length of the path for the current answers (changes with branching). */
  total: number;
  /** Ids of already answered questions, in path order (for the "Back" button). */
  answeredPath: string[];
  /** The answered questions themselves (same order), so the client can show them again without its own copy of the question bank. */
  history: Question[];
}

export interface AreaScore {
  area: AreaId;
  label: string;
  score: number; // 0–100
}

export interface Suggestion {
  id: string;
  title: string;
  body: string;
  /** Answers that led to the suggestion: question text + selected answer. */
  because: { questionId: string; question: string; answer: string }[];
}

/** How one area's score was computed: average of the answer points, plus combination rules. */
export interface AreaBreakdown {
  area: AreaId;
  label: string;
  /** Share of the total score (0–1); the four weights add up to 1. */
  weight: number;
  score: number;
  items: { questionId: string; question: string; answer: string; points: number }[];
  /** Combination rules that moved the area score (e.g. hard training with no rest day: -15). */
  adjustments: { label: string; points: number }[];
}

/** "What if": the server re-scores the same answers with one answer changed (nothing is saved). */
export interface WhatIf {
  questionId: string;
  /** Short name of the question for the picker, e.g. "Ure spanja". */
  label: string;
  question: string;
  current: { optionId: string; label: string };
  alternatives: { optionId: string; label: string; score: number; delta: number }[];
}

/** How two or three answers affect each other (text from our reviewed library). */
export interface Insight {
  id: string;
  text: string;
  /** Answers the text is based on (short label + the chosen answer). */
  basedOn: { questionId: string; label: string; answer: string }[];
}

export interface QuizResult {
  sessionId: string;
  score: number; // 0–100
  areas: AreaScore[];
  breakdown: AreaBreakdown[];
  /** 1–2 connections between answers, chosen from the library. */
  insights: Insight[];
  suggestions: Suggestion[];
  /** Who chose the insights and suggestions from the library (the texts are always ours). */
  chosenBy: 'ai' | 'rules';
  /** Ordered: questions behind the suggestions first. */
  whatIf: WhatIf[];
  /** Deterministic code of the answers: same answers → same code → same result. */
  answerCode: string;
}

export type ApiErrorCode =
  | 'SESSION_NOT_FOUND'
  | 'INVALID_QUESTION'
  | 'INVALID_OPTION'
  | 'STALE_REVISION'
  | 'QUIZ_NOT_FINISHED';

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string) {
    super(message);
  }
}
