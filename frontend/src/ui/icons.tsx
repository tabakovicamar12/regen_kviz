import Svg, { Circle, Path } from 'react-native-svg';

type P = { size?: number; color: string; strokeWidth?: number };

/** One icon family: 24×24, rounded stroke ends, a single stroke weight. */
export const ChevronLeft = ({ size = 24, color, strokeWidth = 2.2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M15 5l-7 7 7 7" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const Check = ({ size = 16, color, strokeWidth = 2.6 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const Info = ({ size = 24, color, strokeWidth = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth={strokeWidth} />
    <Path d="M12 11v6" stroke={color} strokeWidth={strokeWidth + 0.4} strokeLinecap="round" />
    <Circle cx="12" cy="7.6" r="1.3" fill={color} />
  </Svg>
);

export const Refresh = ({ size = 20, color, strokeWidth = 2.2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M20 12a8 8 0 1 1-2.34-5.66" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    <Path d="M20 4v4.5h-4.5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const Lock = ({ size = 18, color, strokeWidth = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M6 11h12v9H6z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
    <Path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
  </Svg>
);

export const Clock = ({ size = 18, color, strokeWidth = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={strokeWidth} />
    <Path d="M12 7.5V12l3 2" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const Heart = ({ size = 18, color, strokeWidth = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChevronDown = ({ size = 20, color, strokeWidth = 2.2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M6 9l6 6 6-6" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const ArrowRight = ({ size = 18, color, strokeWidth = 2.2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M5 12h13M13 6l6 6-6 6" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const Trash = ({ size = 18, color, strokeWidth = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/** Four-point spark: marks an adaptive follow-up question. */
export const Spark = ({ size = 16, color }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 2.5c.6 4.6 2.4 6.9 7 7.5-4.6.6-6.4 2.9-7 7.5-.6-4.6-2.4-6.9-7-7.5 4.6-.6 6.4-2.9 7-7.5z" fill={color} />
    <Path d="M19 15.5c.25 1.9 1 2.8 2.9 3.1-1.9.25-2.65 1.15-2.9 3.05-.25-1.9-1-2.8-2.9-3.05 1.9-.3 2.65-1.2 2.9-3.1z" fill={color} opacity={0.7} />
  </Svg>
);
