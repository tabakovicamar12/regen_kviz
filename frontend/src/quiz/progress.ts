import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AreaId, QuizResult } from './types';

/**
 * "My step" and the comparison with the previous attempt. Kept only on this device and never sent
 * to the server: scores, the chosen step and the date, but no answers.
 */
export interface Attempt {
  sessionId: string;
  date: string; // ISO
  score: number;
  areas: { area: AreaId; label: string; score: number }[];
  step?: { id: string; title: string };
}

export interface Progress {
  latest: Attempt;
  previous?: Attempt;
}

export interface Comparison {
  date: string;
  from: number;
  to: number;
  delta: number;
  areas: { area: AreaId; label: string; score: number; delta: number }[];
  step?: Attempt['step'];
}

/** The same session (refresh, corrected answer) updates the latest attempt; a new one moves it to `previous`. */
export function withResult(p: Progress | null, r: QuizResult, now: Date): Progress {
  const attempt: Attempt = {
    sessionId: r.sessionId,
    date: now.toISOString(),
    score: r.score,
    areas: r.areas.map(({ area, label, score }) => ({ area, label, score })),
  };
  if (p?.latest.sessionId !== r.sessionId) return { latest: attempt, previous: p?.latest };
  const step = r.suggestions.some((s) => s.id === p.latest.step?.id) ? p.latest.step : undefined;
  return { ...p, latest: { ...attempt, date: p.latest.date, step } };
}

/** Choosing the same suggestion again clears the choice. */
export function withStep(p: Progress, step: { id: string; title: string }): Progress {
  return { ...p, latest: { ...p.latest, step: p.latest.step?.id === step.id ? undefined : step } };
}

export function compare({ latest, previous }: Progress): Comparison | null {
  if (!previous) return null;
  return {
    date: previous.date,
    from: previous.score,
    to: latest.score,
    delta: latest.score - previous.score,
    areas: latest.areas.map((a) => ({
      ...a,
      delta: a.score - (previous.areas.find((b) => b.area === a.area)?.score ?? a.score),
    })),
    step: previous.step,
  };
}

/** "15. 12." */
export function shortDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}. ${d.getMonth() + 1}.`;
}

const KEY = 'regen:progress';

/** Storage can be full, blocked or damaged; the quiz has to work without it. */
export async function loadProgress(): Promise<Progress | null> {
  try {
    const p = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as Progress | null;
    return p?.latest && Array.isArray(p.latest.areas) ? p : null;
  } catch {
    return null;
  }
}

export async function saveProgress(p: Progress) {
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
}

export async function clearProgress() {
  await AsyncStorage.removeItem(KEY);
}
