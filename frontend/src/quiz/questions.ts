import type { Answers, AreaId, Question } from './types';

export const AREA_LABELS: Record<AreaId, string> = {
  sleep: 'Spanje',
  training: 'Trening',
  wellbeing: 'Počutje',
  stress: 'Stres',
};

/** Area weights in the overall score (sum = 1). */
export const AREA_WEIGHTS: Record<AreaId, number> = {
  sleep: 0.3,
  training: 0.25,
  wellbeing: 0.2,
  stress: 0.25,
};

interface QuestionDef extends Question {
  /** Show the question only if the condition on the previous answers holds. */
  showIf?: (a: Answers) => boolean;
}

const trainsRegularly = (a: Answers) => a.training_days !== undefined && a.training_days !== '0_1';

/** Order = order of the questions. Branching: training_barrier vs. training_intensity + rest_days. */
export const QUESTIONS: QuestionDef[] = [
  {
    id: 'sleep_quality',
    area: 'sleep',
    kind: 'choice',
    text: 'Kako se navadno počutiš, ko se zbudiš?',
    options: [
      { id: 'rested', label: 'Spočito, pripravljen/-a na dan', points: 100 },
      { id: 'sometimes', label: 'Včasih utrujeno', points: 55 },
      { id: 'tired', label: 'Skoraj vedno utrujeno', points: 10 },
    ],
  },
  {
    id: 'sleep_regularity',
    area: 'sleep',
    kind: 'choice',
    text: 'Ali greš spat in vstaneš ob podobni uri?',
    note: 'Tudi med vikendom.',
    options: [
      { id: 'yes', label: 'Da, skoraj vedno', points: 100 },
      { id: 'mostly', label: 'Večinoma, razen vikendov', points: 65 },
      { id: 'no', label: 'Ne, zelo različno', points: 20 },
    ],
  },
  {
    id: 'sleep_hours',
    area: 'sleep',
    kind: 'scale',
    text: 'Koliko ur ponavadi spiš med tednom?',
    note: 'Večina odraslih potrebuje 7–9 ur.',
    options: [
      { id: 'lt6', label: 'Manj kot 6', points: 15 },
      { id: '6_7', label: '6–7', points: 55 },
      { id: '7_8', label: '7–8', points: 95 },
      { id: '8plus', label: '8+', points: 100 },
    ],
  },
  {
    id: 'training_days',
    area: 'training',
    kind: 'scale',
    text: 'Koliko dni na teden treniraš ali se namensko giblješ?',
    note: 'Šteje vse: tek, fitnes, kolo, ples, hitra hoja.',
    options: [
      { id: '0_1', label: '0–1', points: 35 },
      { id: '2_3', label: '2–3', points: 85 },
      { id: '4_5', label: '4–5', points: 100 },
      { id: '6_7', label: '6–7', points: 80 },
    ],
  },
  // --- branch A: little activity
  {
    id: 'training_barrier',
    area: 'training',
    kind: 'choice',
    text: 'Kaj te najpogosteje ovira pri gibanju?',
    options: [
      { id: 'time', label: 'Pomanjkanje časa', points: null },
      { id: 'energy', label: 'Premalo energije', points: null },
      { id: 'motivation', label: 'Težko se spravim', points: null },
      { id: 'none', label: 'Nič posebnega', points: null },
    ],
    showIf: (a) => a.training_days === '0_1',
  },
  // --- branch B: regular training
  {
    id: 'training_intensity',
    area: 'training',
    kind: 'choice',
    text: 'Kako naporni so tvoji treningi večinoma?',
    options: [
      { id: 'easy', label: 'Lahki – med njimi se lahko pogovarjam', points: 85 },
      { id: 'mixed', label: 'Mešano – nekaj lahkih, nekaj napornih', points: 100 },
      { id: 'hard', label: 'Skoraj vedno zelo naporni', points: 55 },
    ],
    showIf: trainsRegularly,
  },
  {
    id: 'rest_days',
    area: 'training',
    kind: 'scale',
    text: 'Koliko dni na teden imaš brez napornega treninga?',
    options: [
      { id: '0', label: '0', points: 20 },
      { id: '1', label: '1', points: 60 },
      { id: '2', label: '2', points: 95 },
      { id: '3plus', label: '3+', points: 100 },
    ],
    showIf: trainsRegularly,
  },
  {
    id: 'energy',
    area: 'wellbeing',
    kind: 'scale',
    text: 'Kakšna je tvoja energija čez dan?',
    options: [
      { id: '1', label: 'Nizka', points: 15 },
      { id: '2', label: 'Niha', points: 50 },
      { id: '3', label: 'Dobra', points: 85 },
      { id: '4', label: 'Odlična', points: 100 },
    ],
  },
  {
    id: 'soreness',
    area: 'wellbeing',
    kind: 'choice',
    text: 'Kako pogosto se počutiš zategnjeno ali boleče v mišicah?',
    options: [
      { id: 'rarely', label: 'Redko', points: 100 },
      { id: 'after_hard', label: 'Po napornejših dneh', points: 75 },
      { id: 'often', label: 'Skoraj vedno, po več dni', points: 20 },
    ],
  },
  {
    id: 'stress_level',
    area: 'stress',
    kind: 'scale',
    text: 'Kako stresna sta bila zadnja dva tedna?',
    options: [
      { id: 'low', label: 'Mirno', points: 100 },
      { id: 'mild', label: 'Malo', points: 75 },
      { id: 'high', label: 'Precej', points: 40 },
      { id: 'very', label: 'Zelo', points: 10 },
    ],
  },
  {
    id: 'relax',
    area: 'stress',
    kind: 'choice',
    text: 'Kako pogosto si vzameš čas samo za sprostitev?',
    note: 'Sprehod, branje, glasba, druženje – karkoli te umiri.',
    options: [
      { id: 'daily', label: 'Skoraj vsak dan', points: 100 },
      { id: 'weekly', label: 'Nekajkrat na teden', points: 70 },
      { id: 'rarely', label: 'Redko ali nikoli', points: 20 },
    ],
  },
];

/** Short names used on the result screen ("What if" picker). */
export const SHORT_LABELS: Record<string, string> = {
  sleep_quality: 'Jutranje počutje',
  sleep_regularity: 'Reden ritem',
  sleep_hours: 'Ure spanja',
  training_days: 'Dnevi treninga',
  training_barrier: 'Ovira',
  training_intensity: 'Napornost',
  rest_days: 'Lahki dnevi',
  energy: 'Energija',
  soreness: 'Mišice',
  stress_level: 'Stres',
  relax: 'Sprostitev',
};

export const QUESTION_BY_ID: Record<string, QuestionDef> = Object.fromEntries(
  QUESTIONS.map((q) => [q.id, q]),
);

/** Strip internal fields (showIf) before returning a question to the client. */
export function publicQuestion(q: QuestionDef): Question {
  const { showIf: _ignored, ...rest } = q;
  return rest;
}
