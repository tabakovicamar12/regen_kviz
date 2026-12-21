import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { ApiError, type Question, type QuizState } from './types';

const SESSION_KEY = 'regen:sessionId';

export async function getStoredSessionId() {
  return AsyncStorage.getItem(SESSION_KEY);
}
export async function clearStoredSession() {
  await AsyncStorage.removeItem(SESSION_KEY);
}

/**
 * Quiz state on the client. The server is the source of truth; the client only keeps
 * the session id (survives a refresh) and which question it is currently showing.
 *  - refresh: the id is read from storage, the state is fetched again with GET /sessions/{id}
 *  - double submit: `pending` blocks a new request, and the server PUT is idempotent anyway
 *  - invalid input: the server returns 400/409, the UI shows the error and stays on the question
 */
export function useQuizSession() {
  const [state, setState] = useState<QuizState | null>(null);
  const [viewing, setViewing] = useState<string | null>(null); // id of the question being edited (Back)
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const boot = useCallback(async () => {
    setError(null);
    try {
      const id = await AsyncStorage.getItem(SESSION_KEY);
      let s: QuizState | null = null;
      if (id) {
        try {
          s = await api.getSession(id);
        } catch (e) {
          if (!(e instanceof ApiError && e.code === 'SESSION_NOT_FOUND')) throw e;
        }
      }
      if (!s) {
        s = await api.createSession();
        await AsyncStorage.setItem(SESSION_KEY, s.sessionId);
        // Dev only (web): ?seed=q:a,q:a answers the first questions through the same API
        // (for visual checks of later states, e.g. 3/10 in the comp).
        if (__DEV__ && typeof window !== 'undefined' && window.location?.search) {
          const seed = new URLSearchParams(window.location.search).get('seed');
          for (const pair of seed ? seed.split(',') : []) {
            const [qid, oid] = pair.split(':');
            s = await api.answer(s.sessionId, qid, oid);
          }
        }
      }
      setState(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nekaj je šlo narobe.');
    }
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const question: Question | null = state
    ? viewing
      ? state.history.find((h) => h.id === viewing) ?? state.current
      : state.current
    : null;

  const selected = question ? draft[question.id] ?? state?.answers[question.id] : undefined;
  const position = state
    ? viewing
      ? state.answeredPath.indexOf(viewing) + 1
      : state.position
    : 0;

  const select = (optionId: string) => {
    if (!question) return;
    setError(null);
    setDraft((d) => ({ ...d, [question.id]: optionId }));
  };

  const submit = async () => {
    if (!state || !question || !selected || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const next = await api.answer(state.sessionId, question.id, selected);
      setState(next);
      setDraft((d) => {
        const { [question.id]: _done, ...rest } = d;
        return rest;
      });
      // When editing an older answer: go to the next already-answered question (if it is still on the path).
      if (viewing) {
        const i = next.answeredPath.indexOf(viewing);
        const after = next.answeredPath[i + 1];
        const firstOpen = next.current?.id;
        setViewing(after && after !== firstOpen ? after : null);
      }
    } catch (e) {
      setError(
        e instanceof ApiError
          ? 'Tega odgovora ni bilo mogoče shraniti. Izberi enega od ponujenih odgovorov in poskusi znova.'
          : e instanceof Error
            ? e.message
            : 'Nekaj je šlo narobe.',
      );
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  const back = () => {
    if (!state) return false;
    const path = state.answeredPath;
    const idx = viewing ? path.indexOf(viewing) : path.length;
    if (idx <= 0) return false;
    setError(null);
    setViewing(path[idx - 1]);
    return true;
  };

  const restart = async () => {
    await clearStoredSession();
    setState(null);
    setViewing(null);
    setDraft({});
    await boot();
  };

  return {
    state,
    question,
    selected,
    position,
    total: state?.total ?? 0,
    finished: !!state && !state.current && !viewing,
    pending,
    error,
    select,
    submit,
    back,
    restart,
    retry: boot,
  };
}
