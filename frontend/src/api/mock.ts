import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyAnswer, buildState, pendingSlot, prune, slotInputs } from '../quiz/engine';
import { computeResult } from '../quiz/scoring';
import { pickFollowUp, rulesSelector, slotKey, type FollowUpSelector } from '../quiz/selector';
import { ApiError, type Answers, type Pick, type Picks } from '../quiz/types';
import type { QuizApi } from './client';

/**
 * Local mock of the backend. It persists the "server" state to AsyncStorage
 * (localStorage on the web), so refresh/restart works the same as with the real API.
 * It deliberately simulates latency so loading states are visible.
 */
interface StoredSession {
  revision: number;
  answers: Answers;
  /** Follow-up chosen per adaptive slot (see quiz/followups.ts). */
  picks: Picks;
  createdAt: number;
}

/**
 * The mock uses the rules selector. The Go backend (backend/) can plug in the AI selector (Claude on Amazon Bedrock);
 * the candidate list, validation, fallback and caching below are the same there.
 */
const selector: FollowUpSelector = rulesSelector;

const KEY = (id: string) => `mock-server:session:${id}`;
const delay = (ms = 180) => new Promise((r) => setTimeout(r, ms));

function newId(): string {
  const rnd = () => Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rnd()}${rnd()}`;
}

async function load(id: string): Promise<StoredSession> {
  const raw = await AsyncStorage.getItem(KEY(id));
  if (!raw) throw new ApiError('SESSION_NOT_FOUND', 'Seja ne obstaja ali je potekla.');
  const s = JSON.parse(raw) as StoredSession;
  s.picks ??= {}; // sessions saved before adaptive follow-ups existed
  return s;
}

/**
 * Shared choice cache: the same answers always get the same follow-up, across sessions and
 * page refreshes (reproducible even when the selector is an AI). Key = the slot's inputs.
 */
const PICK_KEY = (key: string) => `mock-server:pick:${key}`;
async function cachedPick(slotId: Parameters<typeof pickFollowUp>[0], inputs: Answers): Promise<Pick> {
  const key = slotKey(slotId, inputs);
  const hit = await AsyncStorage.getItem(PICK_KEY(key));
  if (hit) return JSON.parse(hit) as Pick;
  const pick = await pickFollowUp(slotId, inputs, selector);
  await AsyncStorage.setItem(PICK_KEY(key), JSON.stringify(pick));
  return pick;
}

/** After every change: pick follow-ups for slots that were reached (or whose inputs changed), then prune. */
async function settle(s: StoredSession) {
  for (let slot = pendingSlot(s.answers, s.picks); slot; slot = pendingSlot(s.answers, s.picks)) {
    s.picks = { ...s.picks, [slot.id]: await cachedPick(slot.id, slotInputs(slot, s.answers)!) };
  }
  s.answers = prune(s.answers, s.picks);
}

async function save(id: string, s: StoredSession) {
  await AsyncStorage.setItem(KEY(id), JSON.stringify(s));
}

export const mockApi: QuizApi = {
  async createSession() {
    await delay();
    const id = newId();
    const s: StoredSession = { revision: 0, answers: {}, picks: {}, createdAt: Date.now() };
    await save(id, s);
    return buildState(id, s.revision, s.answers, s.picks);
  },

  async getSession(id) {
    await delay(120);
    const s = await load(id);
    if (pendingSlot(s.answers, s.picks)) {
      await settle(s); // older sessions: pick the follow-up they are waiting for
      await save(id, s);
    }
    return buildState(id, s.revision, s.answers, s.picks);
  },

  async answer(id, questionId, optionId) {
    await delay();
    const s = await load(id);
    const next = applyAnswer(s.answers, s.picks, questionId, optionId); // validates; throws ApiError
    if (next !== s.answers) {
      s.answers = next;
      await settle(s);
      s.revision += 1;
      await save(id, s);
    }
    return buildState(id, s.revision, s.answers, s.picks);
  },

  async getResult(id) {
    await delay(400);
    const s = await load(id);
    return computeResult(id, s.answers, s.picks);
  },

  async deleteSession(id) {
    await delay(150);
    await AsyncStorage.removeItem(KEY(id));
  },
};
