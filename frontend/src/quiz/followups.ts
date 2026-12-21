import type { Answers, AreaId, Question } from './types';

/*
 * Adaptive follow-up questions.
 *
 * At two points in the quiz ("slots") the server adds ONE follow-up question that fits the answers so far.
 * The rules below decide which follow-ups are allowed at all (the candidates); the selector
 * (AI on the server, or the deterministic rules as a fallback) may only pick one of those candidates.
 *
 * Ground rules (also in docs/adaptivna-vprasanja.md):
 *  - Follow-ups never change the 0–100 score (points: null). They only sharpen the suggestions.
 *  - Every text here is our own wording of general, public lifestyle guidance (sleep hygiene,
 *    physical-activity and stress-management recommendations of public-health bodies). Nothing is
 *    copied from a protected source, and nothing is a diagnosis, medicine, supplement or dose.
 *  - No free-text answers: only fixed options, so no personal data can be typed in.
 */

export type SlotId = 'sleep' | 'final';

export interface Slot {
  id: SlotId;
  /** The follow-up is shown right after this base question. */
  after: string;
}

/** Order matters: slots are resolved in this order. */
export const SLOTS: Slot[] = [
  { id: 'sleep', after: 'sleep_hours' },
  { id: 'final', after: 'relax' },
];

export interface FollowUpDef extends Question {
  slot: SlotId;
  /** May this follow-up be asked for these answers? */
  eligible: (a: Answers) => boolean;
  /** Rules fallback: higher = more relevant. Ties keep the order of this list. */
  priority: (a: Answers) => number;
  /** Earlier answers that make this question relevant (shown to the user as "why this question"). */
  because: (a: Answers) => string[];
  /** One line for the selector: what we want to learn. */
  purpose: string;
}

const has = (a: Answers, qid: string, ...ids: string[]) => ids.includes(a[qid]);
const shortSleep = (a: Answers) => has(a, 'sleep_hours', 'lt6', '6_7');
const poorSleep = (a: Answers) => shortSleep(a) || has(a, 'sleep_quality', 'tired');
const trainsRegularly = (a: Answers) => a.training_days !== undefined && a.training_days !== '0_1';
const f = (d: Omit<FollowUpDef, 'kind'> & { area: AreaId }): FollowUpDef => ({ kind: 'choice', ...d });

export const FOLLOWUPS: FollowUpDef[] = [
  // ------------------------------------------------------------ slot: after the sleep questions
  f({
    id: 'sleep_disruptor',
    slot: 'sleep',
    area: 'sleep',
    text: 'Kaj te zvečer najpogosteje drži pokonci?',
    purpose: 'Ugotoviti glavni razlog za prekratek ali slab spanec.',
    options: [
      { id: 'screen', label: 'Telefon, TV ali računalnik', points: null },
      { id: 'thoughts', label: 'Misli in skrbi', points: null },
      { id: 'schedule', label: 'Pozen urnik (delo, šola, trening)', points: null },
      { id: 'room', label: 'Hrup, svetloba ali vročina v sobi', points: null },
      { id: 'none', label: 'Nič posebnega', points: null },
    ],
    eligible: poorSleep,
    priority: (a) => (has(a, 'sleep_hours', 'lt6') ? 90 : has(a, 'sleep_hours', '6_7') ? 80 : 70),
    because: (a) => [...(shortSleep(a) ? ['sleep_hours'] : []), ...(has(a, 'sleep_quality', 'tired', 'sometimes') ? ['sleep_quality'] : [])],
  }),
  f({
    id: 'wake_up',
    slot: 'sleep',
    area: 'sleep',
    text: 'Kako se zbudiš med tednom?',
    purpose: 'Razumeti jutranji ritem pri neenakomernem spanju.',
    options: [
      { id: 'snooze', label: 'Z budilko, ki jo večkrat prestavim', points: null },
      { id: 'alarm', label: 'Z budilko in takoj vstanem', points: null },
      { id: 'natural', label: 'Sam/-a, brez budilke', points: null },
    ],
    eligible: (a) => has(a, 'sleep_regularity', 'no', 'mostly'),
    priority: (a) => (has(a, 'sleep_regularity', 'no') ? 75 : 50),
    because: () => ['sleep_regularity'],
  }),
  f({
    id: 'naps',
    slot: 'sleep',
    area: 'sleep',
    text: 'Ali čez dan zadremaš?',
    purpose: 'Preveriti, ali dnevni dremež vpliva na nočni spanec.',
    options: [
      { id: 'no', label: 'Ne', points: null },
      { id: 'short', label: 'Da, do 30 minut', points: null },
      { id: 'long', label: 'Da, dlje kot 30 minut', points: null },
    ],
    eligible: (a) => has(a, 'sleep_quality', 'tired', 'sometimes'),
    priority: (a) => (has(a, 'sleep_quality', 'tired') ? 65 : 40),
    because: () => ['sleep_quality'],
  }),
  f({
    id: 'sleep_helper',
    slot: 'sleep',
    area: 'sleep',
    text: 'Kaj ti najbolj pomaga, da dobro spiš?',
    purpose: 'Spoznati dobre navade, ki jih je vredno ohraniti.',
    options: [
      { id: 'routine', label: 'Stalna večerna rutina', points: null },
      { id: 'movement', label: 'Gibanje čez dan', points: null },
      { id: 'calm', label: 'Miren večer brez zaslonov', points: null },
      { id: 'unsure', label: 'Ne vem točno', points: null },
    ],
    eligible: () => true, // always available, so the slot is never empty
    priority: () => 1,
    because: (a) => (has(a, 'sleep_quality', 'rested') ? ['sleep_quality'] : []),
  }),

  // ------------------------------------------------------------ slot: at the end (sees every answer)
  f({
    id: 'training_time',
    slot: 'final',
    area: 'training',
    text: 'Kdaj čez dan najpogosteje treniraš?',
    purpose: 'Preveriti, ali pozni treningi krajšajo spanec.',
    options: [
      { id: 'morning', label: 'Zjutraj ali dopoldne', points: null },
      { id: 'afternoon', label: 'Popoldne', points: null },
      { id: 'evening', label: 'Zvečer, do 20. ure', points: null },
      { id: 'late', label: 'Pozno zvečer, po 20. uri', points: null },
    ],
    eligible: (a) => trainsRegularly(a) && poorSleep(a),
    priority: (a) => (has(a, 'training_intensity', 'hard') ? 88 : 72),
    because: (a) => ['training_days', ...(shortSleep(a) ? ['sleep_hours'] : ['sleep_quality'])],
  }),
  f({
    id: 'stress_source',
    slot: 'final',
    area: 'stress',
    text: 'Kaj ti trenutno vzame največ energije?',
    purpose: 'Razumeti glavni vir obremenitve pri visokem stresu.',
    options: [
      { id: 'work', label: 'Delo ali šola', points: null },
      { id: 'home', label: 'Obveznosti doma in v družini', points: null },
      { id: 'sport', label: 'Treningi in tekmovanja', points: null },
      { id: 'mixed', label: 'Vse po malem', points: null },
    ],
    eligible: (a) => has(a, 'stress_level', 'high', 'very'),
    priority: (a) => (has(a, 'stress_level', 'very') ? 90 : 75) + (has(a, 'relax', 'rarely') ? 8 : 0),
    because: (a) => ['stress_level', ...(has(a, 'relax', 'rarely') ? ['relax'] : [])],
  }),
  f({
    id: 'after_training',
    slot: 'final',
    area: 'training',
    text: 'Kaj najpogosteje narediš po napornem treningu?',
    purpose: 'Preveriti navade po treningu pri pogosti utrujenosti mišic.',
    options: [
      { id: 'cooldown', label: 'Raztezanje ali lahko ohlajanje', points: null },
      { id: 'rest', label: 'Počitek', points: null },
      { id: 'straight_on', label: 'Nič posebnega, takoj naprej', points: null },
    ],
    eligible: (a) => has(a, 'training_intensity', 'hard') || (trainsRegularly(a) && has(a, 'soreness', 'often')),
    priority: (a) => (has(a, 'training_intensity', 'hard') && has(a, 'soreness', 'often') ? 92 : 60),
    because: (a) => [...(a.training_intensity ? ['training_intensity'] : []), ...(has(a, 'soreness', 'often') ? ['soreness'] : [])],
  }),
  f({
    id: 'energy_dip',
    slot: 'final',
    area: 'wellbeing',
    text: 'Kdaj čez dan je tvoja energija najnižja?',
    purpose: 'Najti del dneva, ko energija pade.',
    options: [
      { id: 'morning', label: 'Zjutraj', points: null },
      { id: 'after_lunch', label: 'Po kosilu', points: null },
      { id: 'evening', label: 'Zvečer', points: null },
      { id: 'varies', label: 'Vsak dan drugače', points: null },
    ],
    eligible: (a) => has(a, 'energy', '1', '2'),
    priority: (a) => (has(a, 'energy', '1') ? 80 : 55),
    because: (a) => ['energy', ...(shortSleep(a) ? ['sleep_hours'] : [])],
  }),
  f({
    id: 'movement_pref',
    slot: 'final',
    area: 'training',
    text: 'Katero gibanje bi ti bilo najbolj všeč?',
    purpose: 'Predlagati začetek gibanja, ki ga bo oseba res vzdržala.',
    options: [
      { id: 'walk', label: 'Hoja ali kolo v vsakdanu', points: null },
      { id: 'home', label: 'Kratka vadba doma', points: null },
      { id: 'group', label: 'Skupinska vadba ali šport', points: null },
      { id: 'unsure', label: 'Še ne vem', points: null },
    ],
    eligible: (a) => has(a, 'training_days', '0_1'),
    priority: () => 85,
    because: (a) => ['training_days', ...(a.training_barrier ? ['training_barrier'] : [])],
  }),
  f({
    id: 'focus',
    slot: 'final',
    area: 'wellbeing',
    text: 'Kaj bi najraje izboljšal/-a v naslednjem mesecu?',
    purpose: 'Ko ni izrazite težave: kaj osebo najbolj zanima.',
    options: [
      { id: 'sleep', label: 'Spanje', points: null },
      { id: 'energy', label: 'Energijo čez dan', points: null },
      { id: 'calm', label: 'Več miru', points: null },
      { id: 'fitness', label: 'Kondicijo', points: null },
    ],
    eligible: () => true,
    priority: () => 1,
    because: () => [],
  }),
];

export const FOLLOWUP_BY_ID: Record<string, FollowUpDef> = Object.fromEntries(FOLLOWUPS.map((q) => [q.id, q]));

/** Allowed follow-ups for a slot, most relevant first (rules order). Never empty. */
export function candidates(slot: SlotId, a: Answers): FollowUpDef[] {
  return FOLLOWUPS.map((q, i) => ({ q, i }))
    .filter(({ q }) => q.slot === slot && q.eligible(a))
    .sort((x, y) => y.q.priority(a) - x.q.priority(a) || x.i - y.i)
    .map(({ q }) => q);
}

// ---------------------------------------------------------------- "why this question"

/** Short phrases for the reason line, e.g. "spiš 6–7 ur". Generated from answers, never by the AI. */
const PHRASES: Record<string, Record<string, string>> = {
  sleep_hours: { lt6: 'spiš manj kot 6 ur', '6_7': 'spiš 6–7 ur' },
  sleep_quality: { tired: 'se zbujaš utrujeno', sometimes: 'se včasih zbudiš utrujeno', rested: 'se zbujaš spočito' },
  sleep_regularity: { no: 'greš spat ob zelo različnih urah', mostly: 'se ritem spanja med vikendom spremeni' },
  training_days: { '0_1': 'se trenutno malo giblješ', '2_3': 'treniraš 2–3-krat na teden', '4_5': 'treniraš 4–5-krat na teden', '6_7': 'treniraš skoraj vsak dan' },
  training_barrier: { time: 'ti primanjkuje časa', energy: 'ti primanjkuje energije', motivation: 'se težko spraviš', none: 'te nič posebej ne ovira' },
  training_intensity: { hard: 'so tvoji treningi zelo naporni', mixed: 'imaš mešane treninge', easy: 'imaš lahke treninge' },
  soreness: { often: 'so mišice pogosto zategnjene' },
  energy: { '1': 'imaš nizko energijo', '2': 'ti energija niha' },
  stress_level: { high: 'imaš precej stresa', very: 'imaš veliko stresa' },
  relax: { rarely: 'si redko vzameš čas zase' },
};

export function reasonFor(q: FollowUpDef, a: Answers): string {
  const parts = q.because(a)
    .map((qid) => PHRASES[qid]?.[a[qid]])
    .filter((p): p is string => !!p);
  if (!parts.length) return 'Za konec: da bodo predlogi še bolj tvoji.';
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} in ${parts[parts.length - 1]}`;
  return `Ker ${joined}.`;
}
