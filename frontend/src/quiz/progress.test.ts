import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearProgress, compare, loadProgress, saveProgress, withResult, withStep } from './progress';
import type { QuizResult } from './types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const step = { id: 'sleep_more', title: 'Podaljšaj spanec' };
const result = (sessionId: string, score: number, sleep: number) =>
  ({
    sessionId,
    score,
    areas: [{ area: 'sleep', label: 'Spanje', score: sleep }],
    suggestions: [{ ...step, body: '', because: [] }],
  }) as unknown as QuizResult;
const day = (n: number) => new Date(Date.UTC(2026, 11, n, 12));

test('first attempt has nothing to compare with', () => {
  expect(compare(withResult(null, result('a', 58, 40), day(15)))).toBeNull();
});

test('second attempt is compared with the first one and its step', () => {
  const first = withStep(withResult(null, result('a', 58, 40), day(15)), step);
  const c = compare(withResult(first, result('b', 66, 52), day(22)))!;
  expect(c).toMatchObject({ from: 58, to: 66, delta: 8, step });
  expect(c.areas[0].delta).toBe(12);
});

test('refresh keeps the step and does not create a new attempt', () => {
  const p = withStep(withResult(null, result('a', 58, 40), day(15)), step);
  expect(withResult(p, result('a', 58, 40), day(16))).toEqual(p);
});

test('a corrected answer drops a step that is no longer suggested', () => {
  const p = withStep(withResult(null, result('a', 58, 40), day(15)), step);
  const next = withResult(p, { ...result('a', 70, 60), suggestions: [] }, day(15));
  expect(next.latest).toMatchObject({ score: 70, step: undefined });
});

test('choosing the same step again clears it', () => {
  const p = withResult(null, result('a', 58, 40), day(15));
  expect(withStep(withStep(p, step), step).latest.step).toBeUndefined();
});

test('storage: save, load, erase, damaged data', async () => {
  const p = withResult(null, result('a', 58, 40), day(15));
  await saveProgress(p);
  expect(await loadProgress()).toEqual(JSON.parse(JSON.stringify(p)));
  await clearProgress();
  expect(await loadProgress()).toBeNull();
  await AsyncStorage.setItem('regen:progress', '{broken');
  expect(await loadProgress()).toBeNull();
});
