import { baseComplete, basePath, isComplete, prune } from './engine';
import { FOLLOWUP_BY_ID } from './followups';
import { insightCandidates } from './insights';
import { validSubset } from './selector';
import { AREA_LABELS, AREA_WEIGHTS, QUESTION_BY_ID, SHORT_LABELS } from './questions';
import {
  ApiError,
  type Answers,
  type Picks,
  type AreaBreakdown,
  type AreaId,
  type AreaScore,
  type Insight,
  type QuizResult,
  type Suggestion,
  type WhatIf,
} from './types';

const AREAS: AreaId[] = ['sleep', 'training', 'wellbeing', 'stress'];

/** Base question or adaptive follow-up. */
const defOf = (qid: string) => QUESTION_BY_ID[qid] ?? FOLLOWUP_BY_ID[qid];
const optionOf = (qid: string, answers: Answers) => defOf(qid)?.options.find((o) => o.id === answers[qid]);

/**
 * Area score = average of the answers' points in that area, plus combination rules. Integer 0–100.
 * The breakdown is the single source of truth: areaScores() and the "how it was computed" view both read it.
 */
export function breakdown(answers: Answers): AreaBreakdown[] {
  return AREAS.map((area) => {
    const items = basePath(answers)
      .filter((id) => QUESTION_BY_ID[id].area === area && answers[id] !== undefined)
      .map((id) => ({ id, o: optionOf(id, answers) }))
      .filter((x): x is { id: string; o: NonNullable<typeof x.o> & { points: number } } => typeof x.o?.points === 'number')
      .map(({ id, o }) => ({ questionId: id, question: QUESTION_BY_ID[id].text, answer: o.label, points: o.points }));
    const adjustments = COMBOS.filter((c) => c.area === area && c.when(answers)).map(({ label, points }) => ({ label, points }));
    const avg = items.length ? items.reduce((sum, i) => sum + i.points, 0) / items.length : 0;
    const score = clamp(Math.round(avg + adjustments.reduce((sum, a) => sum + a.points, 0)));
    return { area, label: AREA_LABELS[area], weight: AREA_WEIGHTS[area], score, items, adjustments };
  });
}

/**
 * Combination rules: answers that reinforce each other move an area score up or down.
 * Base questions only (follow-ups never score); every rule is shown in "Kako je nastala ocena".
 */
const COMBOS: { area: AreaId; label: string; points: number; when: (a: Answers) => boolean }[] = [
  { area: 'training', label: 'Zelo naporni treningi brez lahkega dne', points: -15, when: (a) => a.training_intensity === 'hard' && a.rest_days === '0' },
  { area: 'training', label: 'Naporni treningi in pogosto zategnjene mišice', points: -5, when: (a) => a.training_intensity === 'hard' && a.soreness === 'often' },
  { area: 'sleep', label: 'Manj kot 6 ur spanja ob 4 ali več treningih na teden', points: -8, when: (a) => a.sleep_hours === 'lt6' && ['4_5', '6_7'].includes(a.training_days) },
  { area: 'sleep', label: 'Dovolj spanja ob rednem ritmu', points: 5, when: (a) => ['7_8', '8plus'].includes(a.sleep_hours) && a.sleep_regularity === 'yes' },
  { area: 'stress', label: 'Veliko stresa in skoraj nič časa zase', points: -8, when: (a) => ['high', 'very'].includes(a.stress_level) && a.relax === 'rarely' },
  { area: 'wellbeing', label: 'Nizka energija ob manj kot 6 urah spanja', points: -5, when: (a) => a.energy === '1' && a.sleep_hours === 'lt6' },
];

export function areaScores(answers: Answers): AreaScore[] {
  return breakdown(answers).map(({ area, label, score }) => ({ area, label, score }));
}

export function totalScore(areas: AreaScore[]): number {
  const sum = areas.reduce((s, a) => s + a.score * AREA_WEIGHTS[a.area], 0);
  return clamp(Math.round(sum));
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

// ---------------------------------------------------------------- suggestions

interface Rule {
  id: string;
  /** Weight of the rule if it applies (higher = more important). 0 = does not apply. */
  weight: (a: Answers) => number;
  title: string;
  /**
   * What the advice rests on: general public lifestyle guidance, written in our own words.
   * Never a diagnosis, medicine, supplement or dose. Listed in docs/adaptivna-vprasanja.md.
   */
  basis?: string;
  body: (a: Answers) => string;
  /** Questions whose answers explain the suggestion. */
  because: (a: Answers) => string[];
}

const has = (a: Answers, qid: string, ...ids: string[]) => ids.includes(a[qid]);
const shortSleepA = (a: Answers) => has(a, 'sleep_hours', 'lt6', '6_7');

const RULES: Rule[] = [
  {
    id: 'sleep_more',
    weight: (a) => (has(a, 'sleep_hours', 'lt6') ? 100 : has(a, 'sleep_hours', '6_7') ? 70 : 0),
    title: 'Podaljšaj spanec za 30 minut',
    basis: 'Javnozdravstvena priporočila o trajanju spanja za odrasle (7 ali več ur).',
    body: () =>
      'Vsaj 4 večere na teden pojdi spat pol ure prej. Zadnjo uro pred spanjem odloži telefon in zatemni prostor.',
    because: (a) => ['sleep_hours', ...(has(a, 'sleep_quality', 'tired', 'sometimes') ? ['sleep_quality'] : [])],
  },
  {
    id: 'sleep_rhythm',
    weight: (a) => (has(a, 'sleep_regularity', 'no') ? 75 : has(a, 'sleep_regularity', 'mostly') && has(a, 'sleep_quality', 'tired', 'sometimes') ? 45 : 0),
    title: 'Ustali uro vstajanja',
    body: () =>
      'Izberi uro vstajanja in se je drži tudi med vikendom (±1 ura). Reden ritem telesu olajša, da se zvečer samo utrudi.',
    because: (a) => ['sleep_regularity', ...(has(a, 'sleep_quality', 'tired', 'sometimes') ? ['sleep_quality'] : [])],
  },
  {
    id: 'screen_curfew',
    weight: (a) => (has(a, 'sleep_disruptor', 'screen') ? 82 : 0),
    title: 'Zadnja ura brez zaslona',
    basis: 'Splošna priporočila spalne higiene: manj zaslonov in svetlobe pred spanjem.',
    body: () =>
      'Uro pred spanjem odloži telefon izven spalnice in ugasni TV. Namesto tega izberi knjigo, tuš ali mirno glasbo.',
    because: (a) => ['sleep_disruptor', ...(shortSleepA(a) ? ['sleep_hours'] : [])],
  },
  {
    id: 'worry_note',
    weight: (a) => (has(a, 'sleep_disruptor', 'thoughts') ? 80 : 0),
    title: 'Misli zapiši na papir',
    basis: 'Splošna priporočila za umiritev pred spanjem.',
    body: () =>
      'Zvečer si v 2–3 minutah zapiši, kaj te skrbi in kaj te jutri čaka. Ko je zapisano, se misli laže umirijo.',
    because: (a) => ['sleep_disruptor', ...(has(a, 'stress_level', 'high', 'very') ? ['stress_level'] : [])],
  },
  {
    id: 'room_setup',
    weight: (a) => (has(a, 'sleep_disruptor', 'room') ? 72 : 0),
    title: 'Temna, tiha in hladnejša soba',
    basis: 'Splošna priporočila spalne higiene o okolju za spanje.',
    body: () =>
      'Zatemni okna, utišaj vire hrupa in pred spanjem prezrači sobo. V temni, tihi in hladnejši sobi se laže zaspi.',
    because: () => ['sleep_disruptor'],
  },
  {
    id: 'protect_bedtime',
    weight: (a) => (has(a, 'sleep_disruptor', 'schedule') ? 62 : 0),
    title: 'Zaščiti čas za spanje',
    basis: 'Splošna priporočila o rednem in zadostnem spancu.',
    body: () =>
      'Ko je urnik pozen, si določi uro, ko se dan konča, in jo varuj kot sestanek. Šteje že 20 minut prej.',
    because: (a) => ['sleep_disruptor', 'sleep_hours'],
  },
  {
    id: 'no_snooze',
    weight: (a) => (has(a, 'wake_up', 'snooze') ? 60 : 0),
    title: 'Vstani ob prvem zvonjenju',
    basis: 'Splošna priporočila o rednem ritmu spanja in vstajanja.',
    body: () =>
      'Budilko nastavi na uro, ko res vstaneš, in jo postavi stran od postelje. Tako se ne prebujaš večkrat zapored.',
    because: () => ['wake_up', 'sleep_regularity'],
  },
  {
    id: 'short_naps',
    weight: (a) => (has(a, 'naps', 'long') ? 55 : 0),
    title: 'Dremež naj bo kratek',
    basis: 'Splošna priporočila spalne higiene o dnevnem dremežu.',
    body: () => 'Če dremaš, naj dremež traja največ 20–30 minut in ne bo pozno popoldne, da zvečer laže zaspiš.',
    because: () => ['naps', 'sleep_quality'],
  },
  {
    id: 'earlier_hard_sessions',
    weight: (a) => (has(a, 'training_time', 'late') ? 78 : 0),
    title: 'Naporne treninge prestavi prej',
    basis: 'Splošna priporočila spalne higiene o napornem gibanju tik pred spanjem.',
    body: () =>
      'Če lahko, naj bo naporen trening končan vsaj 2–3 ure pred spanjem. Pozno zvečer raje izberi lažjo vadbo ali raztezanje.',
    because: (a) => ['training_time', ...(shortSleepA(a) ? ['sleep_hours'] : ['sleep_quality'])],
  },
  {
    id: 'cooldown',
    weight: (a) => (has(a, 'after_training', 'straight_on') ? 74 : 0),
    title: '5 minut ohlajanja po treningu',
    basis: 'Splošna priporočila za telesno dejavnost: postopno ohlajanje po naporu.',
    body: () =>
      'Po napornem treningu si vzemi 5 minut za lahko gibanje in raztezanje, preden greš naprej. Telo tako laže preklopi na počitek.',
    because: (a) => ['after_training', ...(has(a, 'soreness', 'often') ? ['soreness'] : [])],
  },
  {
    id: 'lunch_walk',
    weight: (a) => (has(a, 'energy_dip', 'after_lunch') ? 52 : 0),
    title: 'Kratek sprehod po kosilu',
    basis: 'Splošna priporočila za telesno dejavnost: manj dolgega sedenja.',
    body: () =>
      'Po kosilu pojdi za 10 minut na sprehod in sredi dneva izberi lažji obrok. Popoldanski padec energije bo manjši.',
    because: () => ['energy_dip', 'energy'],
  },
  {
    id: 'add_easy_day',
    weight: (a) =>
      has(a, 'training_intensity', 'hard') && has(a, 'rest_days', '0', '1') ? 95 : has(a, 'rest_days', '0') ? 70 : 0,
    title: 'Dodaj lahek dan',
    body: () =>
      'Vsaj 1–2 dneva na teden naj bosta lahka (sprehod, raztezanje, lagodna vožnja). Napredek nastane med počitkom, ne samo med treningom.',
    because: (a) => ['training_intensity', 'rest_days', ...(has(a, 'soreness', 'often') ? ['soreness'] : [])].filter((q) => a[q] !== undefined),
  },
  {
    id: 'start_moving',
    weight: (a) => (has(a, 'training_days', '0_1') ? 85 : 0),
    title: 'Začni z 10 minutami gibanja',
    body: (a) =>
      has(a, 'movement_pref', 'walk')
        ? 'Začni z gibanjem, ki ga vtakneš v dan: 10 minut hitre hoje ali kolesa do službe, šole ali trgovine. Ponovi 3-krat na teden.'
        : has(a, 'movement_pref', 'home')
          ? 'Izberi kratko vadbo doma, 10–15 minut, dvakrat na teden ob istem času. Pomembnejša od trajanja je rednost.'
          : has(a, 'movement_pref', 'group')
            ? 'Poišči skupinsko vadbo ali rekreativno ekipo v bližini. Dogovorjen termin z drugimi te laže spravi od doma.'
            : has(a, 'training_barrier', 'time')
        ? 'Ni ti treba ure v fitnesu: 10 minut hitre hoje po kosilu ali do trgovine se šteje. Ponovi 3-krat na teden.'
        : has(a, 'training_barrier', 'energy')
          ? 'Začni z lahkim, kratkim sprehodom na svežem zraku – lahko gibanje energijo pogosto prej dvigne kot porabi.'
          : 'Izberi dva fiksna termina na teden (npr. torek in četrtek ob 18h) za 15 minut gibanja, ki ti je všeč.',
    because: (a) => ['training_days', ...(a.training_barrier ? ['training_barrier'] : []), ...(a.movement_pref && a.movement_pref !== 'unsure' ? ['movement_pref'] : [])],
  },
  {
    id: 'mobility',
    weight: (a) => (has(a, 'soreness', 'often') ? 65 : 0),
    title: 'Dodaj nežno raztezanje',
    body: () =>
      'Po treningu ali zvečer si vzemi 5–10 minut za lagodno raztezanje in mirno dihanje. Če bolečina ne popusti, se posvetuj z zdravnikom ali fizioterapevtom.',
    because: (a) => ['soreness', ...(has(a, 'training_intensity', 'hard') ? ['training_intensity'] : [])],
  },
  {
    id: 'daily_calm',
    weight: (a) => (has(a, 'stress_level', 'very') ? 90 : has(a, 'stress_level', 'high') ? 75 : 0),
    title: 'Vsak dan 5 minut za umiritev',
    basis: 'Splošna priporočila za obvladovanje stresa: kratki, redni odmori.',
    body: (a) =>
      has(a, 'stress_source', 'sport')
        ? 'Tudi treningi so obremenitev. V najzahtevnejših tednih si vsak dan vzemi 5 minut za mirno dihanje in dodaj en lažji dan.'
        : has(a, 'stress_source', 'work')
          ? 'Med delom ali učenjem si na približno 90 minut vzemi 3 minute brez zaslona, zvečer pa 5 minut tišine ali kratek sprehod.'
          :
      'Enkrat na dan za 5 minut odloži telefon: počasno dihanje, kratek sprehod ali tišina. Najlaže je, če to vežeš na obstoječo navado, npr. po kosilu.',
    because: (a) => ['stress_level', ...(a.stress_source ? ['stress_source'] : []), ...(has(a, 'relax', 'rarely', 'weekly') ? ['relax'] : [])],
  },
  {
    id: 'plan_rest',
    weight: (a) => (has(a, 'relax', 'rarely') ? 60 : 0),
    title: 'Sprostitev vpiši v koledar',
    body: () =>
      'Čas zase načrtuj tako kot trening: dva termina na teden, ki ju ne prestaviš. Sprostitev je del regeneracije, ne nagrada zanjo.',
    because: () => ['relax'],
  },
  {
    id: 'steady_energy',
    weight: (a) => (has(a, 'energy', '1') ? 70 : has(a, 'energy', '2') ? 45 : 0),
    title: 'Redni obroki in voda',
    body: () =>
      'Jej ob podobnih urah in ne preskakuj zajtrka ali kosila. Kozarec vode imej na vidnem mestu – žeja se pogosto čuti kot utrujenost.',
    because: (a) => ['energy', ...(has(a, 'sleep_hours', 'lt6', '6_7') ? ['sleep_hours'] : [])],
  },
];

/** Suggestions when (almost) no rule triggers: keep the good habits. */
const KEEP_RULES: Rule[] = [
  {
    id: 'keep_sleep',
    weight: () => 1,
    title: 'Ohrani svoj spalni ritem',
    body: () => 'Spanje ti gre dobro. Če pride naporno obdobje, ga varuj najprej – je temelj vse regeneracije.',
    because: () => ['sleep_hours', 'sleep_quality'],
  },
  {
    id: 'keep_balance',
    weight: () => 1,
    title: 'Nadaljuj z ravnovesjem',
    body: () => 'Razmerje med naporom in počitkom je dobro. Ob večjih spremembah (tekma, nov program) dodaj en lahek dan več.',
    because: (a) => ['training_days', ...(a.rest_days ? ['rest_days'] : [])],
  },
];

/** Rules that apply to these answers, most important first (stable: ties keep rule order). */
export function suggestionCandidates(answers: Answers): Rule[] {
  return RULES.map((r, i) => ({ r, w: r.weight(answers), i }))
    .filter((x) => x.w > 0)
    .sort((x, y) => y.w - x.w || x.i - y.i)
    .map((x) => x.r);
}

/** 2–3 suggestions. `ids` = a validated choice of the selector; without it, the top 3 by the rules. */
export function suggestions(answers: Answers, ids?: string[]): Suggestion[] {
  const toSuggestion = (r: Rule): Suggestion => ({
    id: r.id,
    title: r.title,
    body: r.body(answers),
    because: r.because(answers)
      .filter((qid) => answers[qid] !== undefined)
      .map((qid) => ({
        questionId: qid,
        question: defOf(qid).text,
        answer: optionOf(qid, answers)!.label,
      })),
  });

  const cands = suggestionCandidates(answers);
  const triggered = (ids ? ids.map((id) => cands.find((r) => r.id === id)!) : cands.slice(0, 3)).map(toSuggestion);

  for (const k of KEEP_RULES) {
    if (triggered.length >= 2) break;
    triggered.push(toSuggestion(k));
  }
  return triggered;
}

/** Deterministic answer code (FNV-1a over sorted answers) – shown on the result. */
export function answerCode(answers: Answers): string {
  const canon = Object.keys(answers).sort().map((k) => `${k}=${answers[k]}`).join('&');
  let h = 0x811c9dc5;
  for (let i = 0; i < canon.length; i++) {
    h ^= canon.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).toUpperCase().padStart(7, '0');
}

export const scoreOf = (answers: Answers) => totalScore(areaScores(answers));

/**
 * "What if" table: for every scored answer, the total score with that one answer changed.
 * An alternative that would open new questions (a different branch) is left out, because
 * its score cannot be known without those answers. Questions behind the suggestions come first.
 */
export function whatIf(answers: Answers, priority: string[] = []): WhatIf[] {
  const base = scoreOf(answers);
  const path = basePath(answers).filter((id) => answers[id] !== undefined);
  const order = [...priority.filter((id) => path.includes(id)), ...path.filter((id) => !priority.includes(id))];
  const out: WhatIf[] = [];
  for (const qid of [...new Set(order)]) {
    const q = QUESTION_BY_ID[qid];
    const current = optionOf(qid, answers);
    if (!current || current.points === null) continue;
    const alternatives = q.options
      .filter((o) => o.id !== current.id && o.points !== null)
      // Score only depends on the base questions (follow-ups never score), so prune them away here.
      .map((o) => ({ o, next: prune({ ...answers, [qid]: o.id }) }))
      .filter(({ next }) => baseComplete(next))
      .map(({ o, next }) => {
        const score = scoreOf(next);
        return { optionId: o.id, label: o.label, score, delta: score - base };
      });
    if (alternatives.length) {
      out.push({ questionId: qid, label: SHORT_LABELS[qid] ?? q.text, question: q.text, current: { optionId: current.id, label: current.label }, alternatives });
    }
  }
  return out;
}

/** 1–2 insights. `ids` = a validated choice of the selector; without it, the top 2 by the rules. */
export function insights(answers: Answers, ids?: string[]): Insight[] {
  const cands = insightCandidates(answers);
  // No specific connection applies: say "in balance" only when it is true; otherwise name the weakest area.
  if (cands.length === 1 && cands[0].id === 'balanced') {
    // The area that lowers the total the most = largest weight × missing points (exactly how the total is computed).
    const weakest = [...breakdown(answers)].sort((x, y) => y.weight * (100 - y.score) - x.weight * (100 - x.score))[0];
    if (weakest.score < 70) {
      const sorted = [...weakest.items].sort((x, y) => x.points - y.points);
      const low = (sorted.filter((i) => i.points < 70).length ? sorted.filter((i) => i.points < 70) : sorted).slice(0, 2);
      return [
        {
          id: 'weakest_area',
          text: `Tvojo skupno oceno najbolj zniža področje ${weakest.label.toLowerCase()} (${weakest.score} od 100). Tam lahko pridobiš največ točk.`,
          basedOn: low.map((i) => ({ questionId: i.questionId, label: SHORT_LABELS[i.questionId] ?? i.question, answer: i.answer })),
        },
      ];
    }
  }
  const chosen = ids ? ids.map((id) => cands.find((d) => d.id === id)!) : cands.slice(0, 2);
  return chosen.map((d) => ({
    id: d.id,
    text: d.text(answers),
    basedOn: d.basedOn(answers).map((qid) => ({
      questionId: qid,
      label: SHORT_LABELS[qid] ?? FOLLOWUP_LABELS[qid] ?? defOf(qid).text,
      answer: optionOf(qid, answers)!.label,
    })),
  }));
}

const FOLLOWUP_LABELS: Record<string, string> = {
  sleep_disruptor: 'Večer',
  wake_up: 'Vstajanje',
  naps: 'Dremež',
  training_time: 'Čas treninga',
  stress_source: 'Vir stresa',
  after_training: 'Po treningu',
  energy_dip: 'Padec energije',
  movement_pref: 'Želeno gibanje',
};

/** What a selector may choose from for this result (ids only; the texts never leave the library). */
export function resultChoices(answers: Answers) {
  return {
    insights: insightCandidates(answers).map((d) => ({ id: d.id, text: d.text(answers) })),
    suggestions: suggestionCandidates(answers).map((r) => ({ id: r.id, title: r.title, text: r.body(answers) })),
    want: { insights: 2, suggestions: 3 },
  };
}

/**
 * `choice` comes from the AI selector on the server. It is used only if it is a valid subset of the
 * applicable library items (known ids, no repeats, the right count); otherwise the rules order applies.
 */
export function computeResult(
  sessionId: string,
  answers: Answers,
  picks: Picks,
  choice?: { insightIds?: unknown; suggestionIds?: unknown },
): QuizResult {
  if (!isComplete(answers, picks)) throw new ApiError('QUIZ_NOT_FINISHED', 'Kviz še ni končan.');
  const parts = breakdown(answers);
  const areas = parts.map(({ area, label, score }) => ({ area, label, score }));
  const okInsights = choice && validSubset(choice.insightIds, insightCandidates(answers).map((d) => d.id), 2);
  const okSuggestions = choice && validSubset(choice.suggestionIds, suggestionCandidates(answers).map((r) => r.id), 3);
  const aiUsed = !!(okInsights && okSuggestions);
  const tips = suggestions(answers, aiUsed ? okSuggestions! : undefined);
  return {
    sessionId,
    score: totalScore(areas),
    areas,
    breakdown: parts,
    insights: insights(answers, aiUsed ? okInsights! : undefined),
    suggestions: tips,
    chosenBy: aiUsed ? 'ai' : 'rules',
    whatIf: whatIf(answers, tips.flatMap((t) => t.because.map((b) => b.questionId))),
    answerCode: answerCode(answers),
  };
}
