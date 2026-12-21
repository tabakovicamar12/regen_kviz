import type { QuizResult, QuizState } from '../quiz/types';
import { ApiError } from '../quiz/types';
import { mockApi } from './mock';

/**
 * API contract (identical for the mock and the Go/Lambda backend):
 *   POST /sessions                          -> QuizState   (new anonymous session)
 *   GET  /sessions/{id}                     -> QuizState   (resume after a page refresh)
 *   PUT  /sessions/{id}/answers/{questionId} {optionId} -> QuizState
 *        PUT is idempotent: a repeated identical request does not change the state.
 *   GET  /sessions/{id}/result              -> QuizResult  (409 if the quiz is not finished)
 *   DELETE /sessions/{id}                   -> 204         (erase all answers; idempotent, a missing session is fine)
 */
export interface QuizApi {
  createSession(): Promise<QuizState>;
  getSession(sessionId: string): Promise<QuizState>;
  answer(sessionId: string, questionId: string, optionId: string): Promise<QuizState>;
  getResult(sessionId: string): Promise<QuizResult>;
  deleteSession(sessionId: string): Promise<void>;
}

const BASE = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Ni povezave s strežnikom. Preveri internet in poskusi znova.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.code ?? 'SESSION_NOT_FOUND', data.message ?? `Napaka ${res.status}`);
  return data as T;
}

const httpApi: QuizApi = {
  createSession: () => call('POST', '/sessions'),
  getSession: (id) => call('GET', `/sessions/${encodeURIComponent(id)}`),
  answer: (id, qid, optionId) =>
    call('PUT', `/sessions/${encodeURIComponent(id)}/answers/${encodeURIComponent(qid)}`, { optionId }),
  getResult: (id) => call('GET', `/sessions/${encodeURIComponent(id)}/result`),
  deleteSession: (id) => call('DELETE', `/sessions/${encodeURIComponent(id)}`),
};

/** Without EXPO_PUBLIC_API_URL the app uses the local mock (same logic as the server). */
export const api: QuizApi = BASE ? httpApi : mockApi;
export const usingMock = !BASE;
