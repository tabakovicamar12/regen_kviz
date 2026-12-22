type Source = number;

/**
 * Illustrations per question and answer (Higgsfield, nano_banana_3): one recurring character in a flat vector style –
 * from a short night to a rested morning, from the sofa to a hard workout, from calm to an overflowing desk.
 * Each question has a default scene; scale questions have their own scene for every answer,
 * so the picture changes gently together with the selected answer.
 * Masters (2336×1752) are in /assets/illustrations; the app gets copies 1060 px wide.
 */
type Entry = { default: Source; alt: string; byOption?: Record<string, Source> };

const img = {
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
    alt: 'Oseba v postelji – od budne noči do spočitega jutra',
    byOption: { lt6: img.sleep_lt6, '6_7': img.sleep_6_7, '7_8': img.sleep_7_8, '8plus': img.sleep_8plus },
  },
  sleep_quality: {
    default: img.q_sometimes,
    alt: 'Oseba zjutraj – od sveže in spočite do zaspane',
    byOption: { rested: img.q_rested, sometimes: img.q_sometimes, tired: img.q_tired },
  },
  sleep_regularity: { default: img.regularity, alt: 'Oseba vsak dan ob isti uri ugasne budilko' },
  training_days: {
    default: img.t_2_3,
    alt: 'Oseba – od branja na kavču do napornega treninga',
    byOption: { '0_1': img.t_0_1, '2_3': img.t_2_3, '4_5': img.t_4_5, '6_7': img.t_6_7 },
  },
  training_barrier: { default: img.barrier, alt: 'Oseba pred potjo, ki jo zapirajo kamni' },
  training_intensity: { default: img.intensity, alt: 'Oseba se vzpenja po strmi gorski poti' },
  rest_days: { default: img.rest, alt: 'Oseba počiva v viseči mreži ob jezeru' },
  energy: {
    default: img.e_3,
    alt: 'Oseba z baterijo nad glavo – bolj polna baterija pomeni več energije',
    byOption: { '1': img.e_1, '2': img.e_2, '3': img.e_3, '4': img.e_4 },
  },
  soreness: { default: img.soreness, alt: 'Oseba si z valjem masira mečno mišico' },
  stress_level: {
    default: img.s_mild,
    alt: 'Oseba – od mirnega čaja do vrtinca papirjev in obvestil',
    byOption: { low: img.s_low, mild: img.s_mild, high: img.s_high, very: img.s_very },
  },
  relax: { default: img.relax, alt: 'Oseba meditira na blazini' },

  // adaptive follow-ups reuse the scene of the topic they deepen
  sleep_disruptor: { default: img.q_tired, alt: 'Zaspana oseba zjutraj vstaja iz postelje' },
  wake_up: { default: img.regularity, alt: 'Oseba vsak dan ob isti uri ugasne budilko' },
  naps: { default: img.q_sometimes, alt: 'Na pol zbujena oseba s skodelico na robu postelje' },
  sleep_helper: { default: img.sleep_8plus, alt: 'Spočita oseba se zjutraj pretegne v postelji' },
  training_time: { default: img.t_4_5, alt: 'Oseba teče po poti med griči' },
  stress_source: { default: img.s_high, alt: 'Oseba za mizo, obdana s papirji in obvestili' },
  after_training: { default: img.soreness, alt: 'Oseba si z valjem masira mečno mišico' },
  energy_dip: { default: img.e_2, alt: 'Oseba se počasi prebuja ob kavi' },
  movement_pref: { default: img.t_2_3, alt: 'Oseba se sprehaja s psom po parku' },
  focus: { default: img.intro, alt: 'Oseba na griču razpre roke proti soncu' },
};

/** Start screen: the still shows at once, the waving crop is laid over it when loaded. */
export const INTRO_IMAGE: Source = require('../../assets/illustrations/intro_3d.webp');
export const INTRO_WAVE: Source = require('../../assets/illustrations/intro_3d_wave.webp');
/** Every scene, so the start screen can warm the image cache before the quiz begins. */
export const ALL_IMAGES: Source[] = Object.values(img);
/** Result scene by score band: a calm evening of rest → ready at dawn → arms up on a sunny hilltop. */
export function resultImageFor(score: number): Source {
  return score >= 70 ? img.r_high : score >= 45 ? img.r_mid : img.r_low;
}

export function illustrationFor(questionId: string, optionId?: string): { source: Source; scenes: Source[]; alt: string } {
  const e = ILLUSTRATIONS[questionId];
  if (!e) return { source: img.intro, scenes: [], alt: '' };
  return { source: (optionId && e.byOption?.[optionId]) || e.default, scenes: Object.values(e.byOption ?? {}), alt: e.alt };
}
