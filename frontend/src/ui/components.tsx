import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import type { Option } from '../quiz/types';
import { Check, Info } from './icons';
import { color, font, radius, useScale } from './theme';

// ------------------------------------------------------------------ motion

/** Web QA: `?still` in the URL freezes motion (for reproducible screenshots). */
const stillParam =
  Platform.OS === 'web' && typeof window !== 'undefined' && /[?&]still\b/.test(window.location.search);

export function useReduceMotion() {
  const [reduce, setReduce] = useState(stillParam);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((r) => setReduce(r || stillParam))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (r) => setReduce(r || stillParam));
    return () => sub.remove();
  }, []);
  return reduce;
}

const native = Platform.OS !== 'web';
/** CSS transitions for press/hover on web, off with reduce-motion (and in ?still captures). */
export const webTransitions = Platform.OS === 'web' && !stillParam && !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);

const SCENE_FADE = 160;

/** One stacked picture. It stays mounted while hidden, so showing it again needs no loading or decoding. */
function Scene({
  source,
  visible,
  reduce,
  onReady,
  onGone,
}: {
  source: number;
  visible: boolean;
  reduce: boolean;
  onReady: (source: number) => void;
  onGone: (source: number) => void;
}) {
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  useEffect(() => {
    if (!native) return;
    const anim = Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: reduce ? 0 : SCENE_FADE, easing: easeOut, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [visible, reduce, opacity]);
  useEffect(() => () => onGone(source), [source, onGone]);

  // 0.001 instead of 0 on web: browsers skip painting (and decoding) fully transparent layers
  const webStyle = {
    opacity: visible ? 1 : 0.001,
    willChange: 'opacity',
    ...(webTransitions && !reduce ? { transitionProperty: 'opacity', transitionDuration: `${SCENE_FADE}ms`, transitionTimingFunction: 'ease-out' } : null),
  } as object;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, native ? { opacity } : webStyle]}>
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        transition={0}
        loading="eager"
        priority={visible ? 'high' : 'normal'}
        onLoad={() => onReady(source)}
        onError={() => onReady(source)}
      />
    </Animated.View>
  );
}

/** Gentle ±2 pt float while a scene is at rest. */
function useBreathe(reduce: boolean) {
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(breathe, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, breathe]);

  return breathe.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
}

/**
 * The scene above the question. All `scenes` of the question are mounted up front and stacked,
 * so another answer only cross-fades two pictures that are already decoded.
 * The pictures are transparent, so the old one has to fade out while the new one fades in.
 * A picture that is still loading (slow network) leaves the previous one on screen until it is ready.
 * At rest the character breathes gently (±2 pt) – subtle, and switched off with reduce-motion.
 */
export function Illustration({
  source,
  scenes = [],
  width,
  height,
  label,
}: {
  source: number;
  scenes?: number[];
  width: number;
  height: number;
  label: string;
}) {
  const reduce = useReduceMotion();
  const translateY = useBreathe(reduce);
  const [ready, setReady] = useState<ReadonlySet<number>>(new Set());
  const [shown, setShown] = useState(source);
  // the picture being replaced stays mounted until its fade-out is over
  const [leaving, setLeaving] = useState<number | null>(null);

  if (shown !== source && ready.has(source)) {
    setLeaving(shown);
    setShown(source);
  }
  useEffect(() => {
    if (leaving === null) return;
    const t = setTimeout(() => setLeaving(null), SCENE_FADE + 100);
    return () => clearTimeout(t);
  }, [leaving, shown]);

  const onReady = useCallback((s: number) => setReady((r) => (r.has(s) ? r : new Set(r).add(s))), []);
  const onGone = useCallback((s: number) => setReady((r) => new Set([...r].filter((x) => x !== s))), []);

  const mounted = [...new Set([...scenes, source, shown, ...(leaving === null ? [] : [leaving])])];

  return (
    <View
      style={{ width, height, alignSelf: 'center' }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY }] }]}>
        {mounted.map((s) => (
          <Scene key={s} source={s} visible={s === shown} reduce={reduce} onReady={onReady} onGone={onGone} />
        ))}
      </Animated.View>
    </View>
  );
}

/** Web: data saver or a 2G-class connection -> the start screen keeps the still. */
const saveData = (() => {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (!!c.saveData || /2g/.test(c.effectiveType ?? ''));
})();

/** Where the animated crop lies on the 848 × 636 still. */
const WAVE_CROP = { left: '15.0943%', top: '3.7736%', width: '45.283%', height: '75.4717%' } as const;

/**
 * Start-screen picture: the character waves three times, then rests.
 * Only the area around the character is animated, as an opaque crop on the `ground` colour laid over the still.
 * That is about 3× fewer pixels per frame and no alpha to decode, so weaker phones keep up.
 * The wave starts the moment the crop is loaded (its pause is at the end), and the scene floats from the start,
 * so the switch from still to animation is not noticeable. With reduce-motion or a slow connection only the still is used.
 */
export function WavingIllustration({ still, wave, width, height, label }: { still: number; wave: number; width: number; height: number; label: string }) {
  const reduce = useReduceMotion();
  const translateY = useBreathe(reduce);
  const [waveReady, setWaveReady] = useState(false);
  return (
    <View style={{ width, height, alignSelf: 'center' }} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY }] }]}>
        <Image source={still} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} loading="eager" priority="high" />
        {!reduce && !saveData ? (
          <Image
            source={wave}
            style={[{ position: 'absolute', opacity: waveReady ? 1 : 0 }, WAVE_CROP]}
            contentFit="fill"
            transition={0}
            loading="eager"
            priority="high"
            onLoad={() => setWaveReady(true)}
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

/**
 * Renders every illustration once, invisibly and shortly after the screen appears,
 * so the browser and the native image cache already hold them when an answer swaps the scene.
 */
export function PreloadImages({ sources }: { sources: number[] }) {
  // wait until the visible screen has painted, so the warm-up never competes with the first image
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 700);
    return () => clearTimeout(t);
  }, []);
  if (!ready) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} aria-hidden>
      {sources.map((s, i) => (
        <Image key={i} source={s} style={{ width: 1, height: 1 }} cachePolicy="memory-disk" priority="low" loading="eager" />
      ))}
    </View>
  );
}

/** Content enters once per question: from an already legible state (0.55) and 14 pt lower, exponential ease-out. */
export function Enter({ children, id, style }: { children: React.ReactNode; id: string; style?: object }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 380, easing: easeOut, useNativeDriver: native }).start();
  }, [id, reduce, v]);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
        { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// ------------------------------------------------------------------ progress

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const { px } = useScale();
  const reduce = useReduceMotion();
  const w = useRef(new Animated.Value(value)).current;
  useEffect(() => {
    if (reduce) return w.setValue(value);
    Animated.timing(w, { toValue: value, duration: 500, easing: easeOut, useNativeDriver: false }).start();
  }, [value, w, reduce]);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{ height: px(11), borderRadius: radius.pill, backgroundColor: color.track, overflow: 'hidden' }}
    >
      <Animated.View
        style={{
          height: '100%',
          borderRadius: radius.pill,
          backgroundColor: color.indigo,
          width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
    </View>
  );
}

// ------------------------------------------------------------------ scale (ordinal answers)

export function ScaleInput({
  options,
  value,
  onChange,
  label,
}: {
  options: Option[];
  value: string | undefined;
  onChange: (id: string) => void;
  label: string;
}) {
  const { px, width } = useScale();
  const idx = options.findIndex((o) => o.id === value);
  const n = options.length;
  const reduce = useReduceMotion();
  const pos = useRef(new Animated.Value(Math.max(idx, 0))).current;
  useEffect(() => {
    if (idx < 0) return;
    if (reduce) return pos.setValue(idx);
    Animated.spring(pos, { toValue: idx, useNativeDriver: false, friction: 9, tension: 90 }).start();
  }, [idx, pos, reduce]);

  // Geometry from the comp: the row reaches 22 pt past the content edge, each answer is an
  // equal column (dot + label), and the whole column is the touch target.
  const bleed = px(22);
  const rowW = width - px(64) + 2 * bleed;
  const col = rowW / n;
  const first = col / 2;
  const span = col * (n - 1);
  const rowH = px(44); // height of the track row; the dot sits in its centre
  const knob = px(38);
  const dot = px(14);
  const knobLeft = pos.interpolate({ inputRange: [0, n - 1], outputRange: [first - knob / 2, first + span - knob / 2] });
  const fillW = pos.interpolate({ inputRange: [0, n - 1], outputRange: [0, span] });

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ marginHorizontal: -bleed }}>
      {/* track + fill (decoration, does not take touches) */}
      <View pointerEvents="none" style={{ position: 'absolute', left: first, top: rowH / 2 - px(2.5), width: span, height: px(5), borderRadius: px(3), backgroundColor: color.track }} />
      {idx >= 0 && (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', left: first, top: rowH / 2 - px(2.5), width: fillW, height: px(5), borderRadius: px(3), backgroundColor: color.indigo }}
        />
      )}

      <View style={{ flexDirection: 'row' }}>
        {options.map((o) => {
          const selected = o.id === value;
          return (
            <ScaleStop
              key={o.id}
              label={o.label}
              selected={selected}
              onPress={() => onChange(o.id)}
              width={col}
              rowH={rowH}
              dot={dot}
            />
          );
        })}
      </View>

      {idx >= 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: rowH / 2 - knob / 2,
            left: knobLeft,
            width: knob,
            height: knob,
            borderRadius: knob / 2,
            backgroundColor: color.white,
            borderWidth: px(4),
            borderColor: color.indigo,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: color.indigo,
            shadowOpacity: 0.22,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 3,
          }}
        >
          <View style={{ width: knob * 0.5, height: knob * 0.5, borderRadius: knob, backgroundColor: color.indigo }} />
        </Animated.View>
      )}
    </View>
  );
}

/**
 * One answer on the scale: the whole column (dot + label) is the touch target.
 * Press/hover feedback is a halo around the dot that eases in (80 ms) and out (220 ms),
 * so it is visible even on a quick tap; instant with reduce-motion.
 */
function ScaleStop({
  label,
  selected,
  onPress,
  width,
  rowH,
  dot,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  width: number;
  rowH: number;
  dot: number;
}) {
  const { px } = useScale();
  const reduce = useReduceMotion();
  const p = useRef(new Animated.Value(0)).current; // 0 rest · 0.5 hover · 1 pressed
  const to = (v: number, ms: number) => (reduce ? p.setValue(v) : Animated.timing(p, { toValue: v, duration: ms, easing: easeOut, useNativeDriver: native }).start());
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => to(1, 80)}
      onPressOut={() => to(0, 220)}
      onHoverIn={() => !selected && to(0.5, 120)}
      onHoverOut={() => to(0, 180)}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={label}
      style={{ width, minHeight: px(84), alignItems: 'center', borderRadius: px(18) }}
    >
      <View style={{ height: rowH, width: rowH, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={{
            position: 'absolute',
            width: rowH,
            height: rowH,
            borderRadius: rowH / 2,
            backgroundColor: color.indigo,
            opacity: p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.07, 0.15] }),
            transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
          }}
        />
        <Animated.View
          style={{
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: color.stop,
            transform: [{ scale: p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.1, 1.3] }) }],
          }}
        />
      </View>
      <Text
        style={{
          marginTop: px(7),
          fontFamily: selected ? font.bold : font.regular,
          fontSize: px(18),
          lineHeight: px(24),
          color: selected ? color.ink : color.inkSoft,
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ------------------------------------------------------------------ list (categorical answers)

export function ChoiceList({
  options,
  value,
  onChange,
  label,
}: {
  options: Option[];
  value: string | undefined;
  onChange: (id: string) => void;
  label: string;
}) {
  const { px } = useScale();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: px(10) }}>
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.row,
              {
                borderRadius: px(18),
                minHeight: Math.max(56, px(62)),
                paddingHorizontal: px(20),
                borderColor: selected ? color.indigo : hovered || pressed ? '#C9C3EA' : color.border, // always 2 px: the content does not shift on selection
                borderWidth: 2,
                backgroundColor: selected ? color.selectedBg : pressed ? '#F1EFFB' : hovered ? '#FAF9FE' : color.card,
                transform: [{ scale: pressed ? 0.99 : 1 }],
              },
              webTransitions && ({ transitionProperty: 'background-color, border-color, transform', transitionDuration: '140ms', cursor: 'pointer' } as object),
            ]}
          >
            <Text style={{ flex: 1, fontFamily: selected ? font.semibold : font.medium, fontSize: px(18), color: color.ink }}>
              {o.label}
            </Text>
            <View
              style={{
                width: px(26),
                height: px(26),
                borderRadius: px(13),
                borderWidth: selected ? 0 : 2,
                borderColor: color.stop,
                backgroundColor: selected ? color.indigo : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {selected && <Check size={px(16)} color={color.white} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// ------------------------------------------------------------------ note, button, disclaimer

export function NoteCard({ children }: { children: string }) {
  const { px } = useScale();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: px(14),
        backgroundColor: color.note,
        borderRadius: px(radius.card),
        paddingVertical: px(26),
        paddingHorizontal: px(22),
      }}
    >
      <Info size={px(26)} color="#4A3AB4" />
      <Text style={{ flex: 1, fontFamily: font.regular, fontSize: px(18), lineHeight: px(25), color: color.noteInk }}>
        {children}
      </Text>
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
}) {
  const { px } = useScale();
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        {
          borderRadius: px(radius.control),
          height: Math.max(54, px(66)),
          backgroundColor: inactive
            ? '#C4C0E0'
            : pressed
              ? color.indigoPressed
              : hovered
                ? color.indigoHover
                : color.indigo,
          // a soft indigo shadow lifts the action; pressing "pushes" it into the page
          shadowColor: color.indigo,
          shadowOpacity: inactive ? 0 : pressed ? 0.1 : hovered ? 0.24 : 0.16,
          shadowRadius: pressed ? 4 : 10,
          shadowOffset: { width: 0, height: pressed ? 1 : 4 },
          elevation: inactive ? 0 : pressed ? 2 : 6,
          transform: [{ translateY: pressed && !inactive ? 1.5 : 0 }, { scale: pressed && !inactive ? 0.985 : 1 }],
        },
        webTransitions && ({ transitionProperty: 'background-color, box-shadow, transform', transitionDuration: '160ms', cursor: inactive ? 'default' : 'pointer' } as object),
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color.white} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: px(10) }}>
          {icon}
          <Text style={{ fontFamily: font.semibold, fontSize: px(22), color: color.white }}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { px } = useScale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.button,
        {
          borderRadius: px(radius.control),
          height: Math.max(52, px(60)),
          backgroundColor: pressed ? color.selectedBg : hovered ? '#F1EFFB' : color.card,
          borderWidth: 1.5,
          borderColor: hovered || pressed ? '#C9C3EA' : color.border,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        webTransitions && ({ transitionProperty: 'background-color, border-color, transform', transitionDuration: '160ms', cursor: 'pointer' } as object),
      ]}
    >
      <Text style={{ fontFamily: font.semibold, fontSize: px(19), color: color.indigo }}>{label}</Text>
    </Pressable>
  );
}

export function Disclaimer({ long }: { long?: boolean }) {
  const { px } = useScale();
  return (
    <Text
      style={{
        fontFamily: font.regular,
        fontSize: px(long ? 15 : 16.5),
        lineHeight: px(long ? 21 : 22),
        color: color.inkSoft,
        textAlign: 'center',
      }}
    >
      {long
        ? 'Kviz je informativen in ne nadomešča zdravniškega nasveta. Ne zbiramo osebnih podatkov – odgovori so shranjeni pod naključno, anonimno oznako seje.'
        : 'Ni zdravniški nasvet · brez osebnih podatkov'}
    </Text>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { px } = useScale();
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: color.errorBg, borderRadius: px(16), padding: px(16), flexDirection: 'row', alignItems: 'center', gap: px(12) }}
    >
      <Text style={{ flex: 1, fontFamily: font.medium, fontSize: px(16), color: color.error }}>{message}</Text>
      {onRetry && (
        <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={10}>
          <Text style={{ fontFamily: font.semibold, fontSize: px(16), color: color.error, textDecorationLine: 'underline' }}>
            Poskusi znova
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 18 },
  button: { borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
});
