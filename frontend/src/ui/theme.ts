import { useWindowDimensions } from 'react-native';

/** Colours measured from the approved comp (comp-4-merged). */
export const color = {
  ground: '#F6F5FA',
  ink: '#28245F', // headings
  inkSoft: '#5F5A8E', // secondary text (contrast ≥ 4.5:1 on ground)
  caption: '#686297', // area caption above the question (comp), 5:1 on ground
  indigo: '#372B86', // action, selection, progress
  indigoPressed: '#2A2068',
  indigoHover: '#3F3296',
  track: '#E3DFF5',
  stop: '#B4B1CC',
  card: '#FFFFFF',
  border: '#DCD8EC',
  selectedBg: '#EEEBFA',
  note: '#EAE8F8',
  noteInk: '#251E66',
  white: '#FFFFFF',
  error: '#A3263A',
  errorBg: '#FBEAEE',
  areas: {
    sleep: '#4B5BC4',
    training: '#C8643B',
    wellbeing: '#2E8A63',
    stress: '#8A4FB8',
  },
} as const;

export const font = {
  regular: 'MirandaSans_400Regular',
  medium: 'MirandaSans_500Medium',
  semibold: 'MirandaSans_600SemiBold',
  bold: 'MirandaSans_700Bold',
} as const;

/**
 * Design space = 510 × 907 pt (comp 1530 × 2720 px / 3).
 * The screen scales as a whole: by the smaller of the width and height ratios.
 * - phone (390 × 844): width decides → the full width is used
 * - desktop (1440 × 900): height decides → the whole question fits in the first viewport, centred column
 * - tall window (1440 × 2560): scales up proportionally, as in the comp
 * Lower bound 0.72 keeps text legible on very small/short screens (then the page scrolls).
 */
export const DESIGN_WIDTH = 510;
export const DESIGN_HEIGHT = 907;

export function useScale() {
  const { width, height } = useWindowDimensions();
  const s = Math.max(0.72, Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT));
  const w = Math.min(width, Math.round(DESIGN_WIDTH * s));
  return { s, width: w, height, px: (n: number) => Math.round(n * s) };
}

export const radius = { control: 20, card: 22, pill: 999 } as const;
