import type { Answers } from './types';

/*
 * "Povezave v tvojih odgovorih": short explanations of how two or three answers affect each other.
 *
 * Same rules as the suggestions:
 *  - every text is our own wording of general, public lifestyle guidance (see \`basis\`), checked by a person;
 *  - no diagnoses, medicines, supplements or doses; where a symptom persists, we point to a professional;
 *  - each insight lists the answers it is based on, and it is only offered when those answers are present.
 * The selector (AI on the server, or the rules) may only choose which of the applicable insights to show.
 */
export interface InsightDef {
  id: string;
  applies: (a: Answers) => boolean;
  /** Rules order: higher = more important for these answers. */
  weight: (a: Answers) => number;
  text: (a: Answers) => string;
  basedOn: (a: Answers) => string[];
  basis: string;
}

const has = (a: Answers, qid: string, ...ids: string[]) => ids.includes(a[qid]);
const shortSleep = (a: Answers) => has(a, 'sleep_hours', 'lt6', '6_7');
const sleepText = (a: Answers) => (has(a, 'sleep_hours', 'lt6') ? 'manj kot 6 ur' : '6–7 ur');
const stressed = (a: Answers) => has(a, 'stress_level', 'high', 'very');

export const INSIGHTS: InsightDef[] = [
  {
    id: 'late_training_short_sleep',
    applies: (a) => has(a, 'training_time', 'late') && shortSleep(a),
    weight: () => 90,
    text: (a) =>
      `Treniraš pozno zvečer in spiš ${sleepText(a)}. Po napornem treningu telo potrebuje nekaj časa, da se umiri, zato se večer zamakne in spanec skrajša.`,
    basedOn: () => ['training_time', 'sleep_hours'],
    basis: 'Splošna priporočila spalne higiene o napornem gibanju tik pred spanjem.',
  },
  {
    id: 'screens_short_sleep',
    applies: (a) => has(a, 'sleep_disruptor', 'screen') && shortSleep(a),
    weight: () => 85,
    text: (a) =>
      `Zvečer te pokonci držijo zasloni in spiš ${sleepText(a)}. Prav tu je najlažje pridobiti čas za spanje: ko zaslon ugasne prej, se tudi dan konča prej.`,
    basedOn: () => ['sleep_disruptor', 'sleep_hours'],
    basis: 'Splošna priporočila spalne higiene o zaslonih in svetlobi pred spanjem.',
  },
  {
    id: 'load_without_rest',
    applies: (a) => has(a, 'training_intensity', 'hard') && has(a, 'rest_days', '0', '1'),
    weight: (a) => (has(a, 'rest_days', '0') ? 88 : 75),
    text: () =>
      'Treningi so večinoma zelo naporni, lahkih dni pa je malo. Telo se okrepi med počitkom, zato je lahek dan del treninga in ne izgubljen dan.',
    basedOn: () => ['training_intensity', 'rest_days'],
    basis: 'Splošna načela treninga in obnove (izmenjava napora in počitka).',
  },
  {
    id: 'sore_and_hard',
    applies: (a) => has(a, 'soreness', 'often') && (has(a, 'training_intensity', 'hard') || has(a, 'rest_days', '0')),
    weight: () => 80,
    text: (a) =>
      `Mišice so pogosto zategnjene, ${has(a, 'training_intensity', 'hard') ? 'treningi pa večinoma naporni' : 'dneva brez napornega treninga pa ni'}. To je lahko znak, da obnova ne dohaja napora. Če bolečina ne popusti, se posvetuj z zdravnikom ali fizioterapevtom.`,
    basedOn: (a) => ['soreness', has(a, 'training_intensity', 'hard') ? 'training_intensity' : 'rest_days'],
    basis: 'Splošna načela obnove po vadbi; pri vztrajni bolečini napotitev k strokovnjaku.',
  },
  {
    id: 'stress_no_recovery',
    applies: (a) => stressed(a) && has(a, 'relax', 'rarely'),
    weight: (a) => (has(a, 'stress_level', 'very') ? 87 : 78),
    text: () =>
      'Imaš precej stresa in si redko vzameš čas zase. Brez kratkih odmorov se napetost čez teden nabira, zato šteje že nekaj minut na dan.',
    basedOn: () => ['stress_level', 'relax'],
    basis: 'Splošna priporočila za obvladovanje stresa: redni kratki odmori.',
  },
  {
    id: 'thoughts_and_stress',
    applies: (a) => has(a, 'sleep_disruptor', 'thoughts') && stressed(a),
    weight: () => 84,
    text: () =>
      'Zvečer te drži pokonci premlevanje, čez dan pa imaš precej stresa. Kratka večerna rutina za umiritev lahko pomaga pri obojem hkrati.',
    basedOn: () => ['sleep_disruptor', 'stress_level'],
    basis: 'Splošna priporočila za umiritev pred spanjem.',
  },
  {
    id: 'short_sleep_low_energy',
    applies: (a) => shortSleep(a) && has(a, 'energy', '1', '2'),
    weight: (a) => (has(a, 'energy', '1') ? 82 : 70),
    text: (a) =>
      `Spiš ${sleepText(a)}, energija pa ti čez dan ${has(a, 'energy', '1') ? 'ostaja nizka' : 'niha'}. Spanec je prvi vir energije, zato je več spanca dober prvi korak, preden spreminjaš kaj drugega.`,
    basedOn: () => ['sleep_hours', 'energy'],
    basis: 'Javnozdravstvena priporočila o trajanju spanja za odrasle.',
  },
  {
    id: 'irregular_snooze',
    applies: (a) => has(a, 'sleep_regularity', 'no', 'mostly') && has(a, 'wake_up', 'snooze'),
    weight: () => 65,
    text: () =>
      'Ura spanja se ti spreminja, zjutraj pa budilko prestavljaš. Stalna ura vstajanja pomaga, da se telo zvečer samo pravočasno utrudi.',
    basedOn: () => ['sleep_regularity', 'wake_up'],
    basis: 'Splošna priporočila o rednem ritmu spanja in vstajanja.',
  },
  {
    id: 'little_movement_low_energy',
    applies: (a) => has(a, 'training_days', '0_1') && has(a, 'energy', '1', '2'),
    weight: () => 80,
    text: () =>
      'Trenutno se malo giblješ, energija pa je nizka. Lahko gibanje energijo pogosto prej dvigne kot porabi, zato je že 10 minut hoje dober začetek.',
    basedOn: () => ['training_days', 'energy'],
    basis: 'Smernice SZO za telesno dejavnost (2020): vsako gibanje šteje.',
  },
  {
    id: 'balanced',
    applies: () => true, // fallback, so the section is never empty
    weight: () => 1,
    text: () =>
      'Spanje, gibanje in počitek imaš v dobrem ravnovesju. Ko pride naporno obdobje (tekma, nov program, zahteven teden), najprej zaščiti spanec.',
    basedOn: (a) => ['sleep_hours', a.rest_days ? 'rest_days' : 'training_days'],
    basis: 'Splošna priporočila o zadostnem spancu in ravnovesju napora in počitka.',
  },
];

/** Applicable insights, most important first (rules order). The fallback only when nothing else applies. */
export function insightCandidates(a: Answers): InsightDef[] {
  const list = INSIGHTS.map((d, i) => ({ d, i }))
    .filter(({ d }) => d.applies(a) && d.basedOn(a).every((q) => a[q] !== undefined))
    .sort((x, y) => y.d.weight(a) - x.d.weight(a) || x.i - y.i)
    .map(({ d }) => d);
  const specific = list.filter((d) => d.id !== 'balanced');
  return specific.length ? specific : list;
}
