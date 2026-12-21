type Source = number;

/**
 * Abstract illustrations per question and answer (Higgsfield, nano_banana_3): symbols instead of a character –
 * moon → sun for sleep, waves for movement, the sun for energy, the sea for stress.
 * Each question has a default scene; scale questions have their own scene for every answer,
 * so the picture changes gently together with the selected answer.
 * Masters (2336×1752) are in /assets/illustrations; the app gets copies 1060 px wide.
 */
type Entry = { default: Source; alt: string; byOption?: Record<string, Source> };

const img = {
  // the approved plate (6–7 h) is the hero image of the first screen
  sleep_6_7: require('../../assets/illustrations/sleep_hours_6_7.webp'),
  sleep_lt6: require('../../assets/illustrations/sleep_hours_lt6.webp'),
  sleep_7_8: require('../../assets/illustrations/sleep_hours_7_8.webp'),
  sleep_8plus: require('../../assets/illustrations/sleep_hours_8plus.webp'),
  q_rested: require('../../assets/illustrations/sleep_quality_rested.webp'),
  q_sometimes: require('../../assets/illustrations/sleep_quality_sometimes.webp'),
  q_tired: require('../../assets/illustrations/sleep_quality_tired.webp'),
  regularity: require('../../assets/illustrations/sleep_regularity.webp'),
  t_0_1: require('../../assets/illustrations/training_days_0_1.webp'),
  t_2_3: require('../../assets/illustrations/training_days_2_3.webp'),
  t_4_5: require('../../assets/illustrations/training_days_4_5.webp'),
  t_6_7: require('../../assets/illustrations/training_days_6_7.webp'),
  barrier: require('../../assets/illustrations/training_barrier.webp'),
  intensity: require('../../assets/illustrations/training_intensity.webp'),
  rest: require('../../assets/illustrations/rest_days.webp'),
  e_1: require('../../assets/illustrations/energy_1.webp'),
  e_2: require('../../assets/illustrations/energy_2.webp'),
  e_3: require('../../assets/illustrations/energy_3.webp'),
  e_4: require('../../assets/illustrations/energy_4.webp'),
  soreness: require('../../assets/illustrations/soreness.webp'),
  s_low: require('../../assets/illustrations/stress_low.webp'),
  s_mild: require('../../assets/illustrations/stress_mild.webp'),
  s_high: require('../../assets/illustrations/stress_high.webp'),
  s_very: require('../../assets/illustrations/stress_very.webp'),
  relax: require('../../assets/illustrations/relax.webp'),
  intro: require('../../assets/illustrations/intro.webp'),
  r_low: require('../../assets/illustrations/result_low.webp'),
  r_mid: require('../../assets/illustrations/result_mid.webp'),
  r_high: require('../../assets/illustrations/result_high.webp'),
};

export const ILLUSTRATIONS: Record<string, Entry> = {
  sleep_hours: {
    default: img.sleep_6_7,
    alt: 'Lok od lune do sonca – daljši lok pomeni več spanja',
    byOption: { lt6: img.sleep_lt6, '6_7': img.sleep_6_7, '7_8': img.sleep_7_8, '8plus': img.sleep_8plus },
  },
  sleep_quality: {
    default: img.q_sometimes,
    alt: 'Jutranje sonce, bolj ali manj zakrito z oblaki',
    byOption: { rested: img.q_rested, sometimes: img.q_sometimes, tired: img.q_tired },
  },
  sleep_regularity: { default: img.regularity, alt: 'Vrsta enakih lun v enakomernem ritmu' },
  training_days: {
    default: img.t_2_3,
    alt: 'Valovi – več valov pomeni več gibanja',
    byOption: { '0_1': img.t_0_1, '2_3': img.t_2_3, '4_5': img.t_4_5, '6_7': img.t_6_7 },
  },
  training_barrier: { default: img.barrier, alt: 'Pot, ki jo prekinja nekaj kamnov' },
  training_intensity: { default: img.intensity, alt: 'Strma pot na vrh gore' },
  rest_days: { default: img.rest, alt: 'Mirno jezero z odsevom lune' },
  energy: {
    default: img.e_3,
    alt: 'Sonce – svetlejše sonce pomeni več energije',
    byOption: { '1': img.e_1, '2': img.e_2, '3': img.e_3, '4': img.e_4 },
  },
  soreness: { default: img.soreness, alt: 'Zavozlana črta, ki se razplete v mirno valovanje' },
  stress_level: {
    default: img.s_mild,
    alt: 'Morje – bolj razburkano pomeni več stresa',
    byOption: { low: img.s_low, mild: img.s_mild, high: img.s_high, very: img.s_very },
  },
  relax: { default: img.relax, alt: 'Krogi na mirni vodi' },

  // adaptive follow-ups reuse the scene of the topic they deepen
  sleep_disruptor: { default: img.q_tired, alt: 'Jutranje sonce za oblaki' },
  wake_up: { default: img.regularity, alt: 'Vrsta enakih lun v enakomernem ritmu' },
  naps: { default: img.q_sometimes, alt: 'Sonce, deloma zakrito z oblaki' },
  sleep_helper: { default: img.sleep_8plus, alt: 'Sonce visoko nad mirnimi griči' },
  training_time: { default: img.sleep_7_8, alt: 'Lok od lune do sonca čez dan' },
  stress_source: { default: img.s_high, alt: 'Razburkano morje' },
  after_training: { default: img.soreness, alt: 'Zavozlana črta, ki se razplete v mirno valovanje' },
  energy_dip: { default: img.e_2, alt: 'Sonce, ki se šele dviga' },
  movement_pref: { default: img.t_2_3, alt: 'Mirni valovi' },
  focus: { default: img.intro, alt: 'Pot od lune do sonca med griči' },
};

export const INTRO_IMAGE = img.intro;
/** Result scene by score band: calm night (rest) → dawn → bright sun. */
export function resultImageFor(score: number): Source {
  return score >= 70 ? img.r_high : score >= 45 ? img.r_mid : img.r_low;
}

export function illustrationFor(questionId: string, optionId?: string): { source: Source; alt: string } {
  const e = ILLUSTRATIONS[questionId];
  if (!e) return { source: img.intro, alt: '' };
  return { source: (optionId && e.byOption?.[optionId]) || e.default, alt: e.alt };
}
