import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { shortDate, type Comparison } from '../quiz/progress';
import type { AreaBreakdown, Insight, WhatIf } from '../quiz/types';
import { useReduceMotion, webTransitions } from './components';
import { Check, ChevronDown, Trash } from './icons';
import { color, font, radius, useScale } from './theme';

const pct = (w: number) => `${Math.round(w * 100)} %`;
const dec = (n: number) => n.toFixed(1).replace('.', ',');
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');
const hoverable = webTransitions ? ({ transitionProperty: 'background-color, border-color', transitionDuration: '160ms', cursor: 'pointer' } as object) : null;

// ------------------------------------------------------------------ how the score was computed

/**
 * Collapsible, fully transparent calculation: every answer's points, each area's average and
 * adjustments, and the weighted sum. The same numbers the server used – nothing is hidden.
 */
export function ScoreBreakdown({ parts, score }: { parts: AreaBreakdown[]; score: number }) {
  const { px } = useScale();
  const reduce = useReduceMotion();
  const [open, setOpen] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return turn.setValue(open ? 1 : 0);
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 200, useNativeDriver: false }).start();
  }, [open, reduce, turn]);

  const exact = parts.reduce((s, p) => s + p.score * p.weight, 0);

  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
          {
            marginTop: px(4),
            minHeight: 44,
            paddingVertical: px(10),
            paddingHorizontal: px(12),
            marginHorizontal: px(-12),
            borderRadius: px(14),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: hovered ? color.selectedBg : 'transparent',
          },
          hoverable,
        ]}
      >
        <Text style={{ fontFamily: font.semibold, fontSize: px(17), color: color.indigo }}>Kako je nastala ocena</Text>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <ChevronDown size={px(22)} color={color.indigo} />
        </Animated.View>
      </Pressable>

      {open && (
        <View style={{ marginTop: px(8), gap: px(20) }}>
          <Text style={{ fontFamily: font.regular, fontSize: px(15.5), lineHeight: px(22), color: color.inkSoft }}>
            Vsak odgovor prinese 0–100 točk. Ocena področja je povprečje njegovih odgovorov, skupna ocena pa tehtana vsota področij.
          </Text>
          {parts.map((p) => (
            <View key={p.area} style={{ gap: px(8) }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ fontFamily: font.semibold, fontSize: px(17), color: color.ink }}>
                  {p.label} <Text style={{ fontFamily: font.regular, color: color.inkSoft }}>· {pct(p.weight)} ocene</Text>
                </Text>
                <Text style={{ fontFamily: font.bold, fontSize: px(17), color: color.ink, fontVariant: ['tabular-nums'] }}>{p.score}</Text>
              </View>
              {p.items.map((i) => (
                <Row key={i.questionId} left={i.answer} sub={i.question} right={String(i.points)} />
              ))}
              {p.adjustments.map((a) => (
                <Row key={a.label} left={a.label} sub="Pravilo kombinacije" right={signed(a.points)} tone={a.points < 0 ? 'down' : 'up'} />
              ))}
            </View>
          ))}
          <View style={{ paddingTop: px(14), borderTopWidth: 1, borderTopColor: color.border, gap: px(4) }}>
            <Text style={{ fontFamily: font.regular, fontSize: px(15.5), lineHeight: px(23), color: color.inkSoft, fontVariant: ['tabular-nums'] }}>
              {parts.map((p) => `${p.score} × ${pct(p.weight)}`).join(' + ')}
            </Text>
            <Text style={{ fontFamily: font.semibold, fontSize: px(17), color: color.ink, fontVariant: ['tabular-nums'] }}>
              = {dec(exact)} → skupna ocena {score}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

function Row({ left, sub, right, tone }: { left: string; sub: string; right: string; tone?: 'up' | 'down' }) {
  const { px } = useScale();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: px(12) }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: font.regular, fontSize: px(14.5), lineHeight: px(19), color: color.inkSoft }}>{sub}</Text>
        <Text style={{ fontFamily: font.medium, fontSize: px(16), lineHeight: px(22), color: color.ink }}>{left}</Text>
      </View>
      <Text
        style={{
          minWidth: px(44),
          textAlign: 'right',
          fontFamily: tone ? font.bold : font.semibold,
          fontSize: px(16),
          color: tone === 'down' ? color.error : tone === 'up' ? color.indigo : color.ink,
          fontVariant: ['tabular-nums'],
        }}
      >
        {right}
      </Text>
    </View>
  );
}

// ------------------------------------------------------------------ what if

/**
 * "What if": pick one of your answers and see the total score with a different answer.
 * The table comes from the server with the result, so nothing is recomputed (or saved) on the client.
 */
export function WhatIfPanel({
  items,
  score,
  questionId,
  onQuestion,
}: {
  items: WhatIf[];
  score: number;
  questionId: string;
  onQuestion: (id: string) => void;
}) {
  const { px } = useScale();
  const item = items.find((w) => w.questionId === questionId) ?? items[0];
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [item?.questionId]);
  if (!item) return null;
  const chosen = item.alternatives.find((a) => a.optionId === pick);

  return (
    <View style={{ backgroundColor: color.card, borderRadius: px(radius.card), borderWidth: 1, borderColor: color.border, padding: px(22) }}>
      {/* question picker */}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: px(8) }}>
        {items.map((w) => {
          const on = w.questionId === item.questionId;
          return (
            <Pressable
              key={w.questionId}
              onPress={() => onQuestion(w.questionId)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                {
                  minHeight: 40,
                  paddingHorizontal: px(14),
                  paddingVertical: px(8),
                  borderRadius: radius.pill,
                  justifyContent: 'center',
                  borderWidth: 1.5,
                  borderColor: on ? color.indigo : hovered || pressed ? '#C9C3EA' : color.border,
                  backgroundColor: on ? color.indigo : pressed ? color.selectedBg : hovered ? '#F1EFFB' : color.card,
                },
                hoverable,
              ]}
            >
              <Text style={{ fontFamily: font.semibold, fontSize: px(15), color: on ? color.white : color.ink }}>{w.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* the comparison */}
      <View
        accessibilityLiveRegion="polite"
        style={{ marginTop: px(20), flexDirection: 'row', alignItems: 'baseline', gap: px(10), flexWrap: 'wrap' }}
      >
        <Text style={{ fontFamily: font.bold, fontSize: px(40), lineHeight: px(46), color: chosen ? color.inkSoft : color.indigo, fontVariant: ['tabular-nums'] }}>
          {score}
        </Text>
        {chosen && (
          <>
            <Text style={{ fontFamily: font.bold, fontSize: px(26), color: color.inkSoft }}>→</Text>
            <Text style={{ fontFamily: font.bold, fontSize: px(40), lineHeight: px(46), color: color.indigo, fontVariant: ['tabular-nums'] }}>
              {chosen.score}
            </Text>
            <Delta value={chosen.delta} />
          </>
        )}
      </View>
      <Text style={{ marginTop: px(2), fontFamily: font.regular, fontSize: px(15.5), lineHeight: px(22), color: color.inkSoft }}>
        {chosen ? `Če bi odgovoril/-a »${chosen.label}«.` : 'Izberi drug odgovor in poglej, kako bi se spremenila ocena.'}
      </Text>

      <Text style={{ marginTop: px(18), fontFamily: font.semibold, fontSize: px(17), lineHeight: px(23), color: color.ink }}>{item.question}</Text>

      <View accessibilityRole="radiogroup" style={{ marginTop: px(12), gap: px(8) }}>
        <View
          style={{
            minHeight: 52,
            paddingHorizontal: px(16),
            paddingVertical: px(10),
            borderRadius: px(16),
            backgroundColor: color.note,
            flexDirection: 'row',
            alignItems: 'center',
            gap: px(10),
          }}
        >
          <Text style={{ flex: 1, fontFamily: font.medium, fontSize: px(16), lineHeight: px(22), color: color.noteInk }}>{item.current.label}</Text>
          <Text style={{ fontFamily: font.semibold, fontSize: px(13.5), color: color.noteInk }}>TVOJ ODGOVOR</Text>
        </View>
        {item.alternatives.map((a) => {
          const on = a.optionId === pick;
          return (
            <Pressable
              key={a.optionId}
              onPress={() => setPick(on ? null : a.optionId)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on, checked: on }}
              accessibilityLabel={`${a.label}: ocena ${a.score}, ${signed(a.delta)}`}
              style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                {
                  minHeight: 52,
                  paddingHorizontal: px(16),
                  paddingVertical: px(10),
                  borderRadius: px(16),
                  borderWidth: 2,
                  borderColor: on ? color.indigo : hovered || pressed ? '#C9C3EA' : color.border,
                  backgroundColor: on ? color.selectedBg : pressed ? color.selectedBg : color.card,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: px(10),
                },
                hoverable,
              ]}
            >
              <Text style={{ flex: 1, fontFamily: on ? font.semibold : font.regular, fontSize: px(16), lineHeight: px(22), color: color.ink }}>{a.label}</Text>
              <Delta value={a.delta} small />
            </Pressable>
          );
        })}
      </View>
      <Text style={{ marginTop: px(14), fontFamily: font.regular, fontSize: px(14.5), lineHeight: px(20), color: color.inkSoft }}>
        Samo predogled – tvoji odgovori se ne spremenijo.
      </Text>
    </View>
  );
}

function Delta({ value, small }: { value: number; small?: boolean }) {
  const { px } = useScale();
  const up = value > 0;
  return (
    <View
      style={{
        paddingHorizontal: px(small ? 9 : 11),
        paddingVertical: px(small ? 3 : 4),
        borderRadius: radius.pill,
        backgroundColor: up ? color.indigo : color.track,
      }}
    >
      <Text style={{ fontFamily: font.bold, fontSize: px(small ? 14.5 : 17), color: up ? color.white : color.ink, fontVariant: ['tabular-nums'] }}>
        {signed(value)}
      </Text>
    </View>
  );
}

// ------------------------------------------------------------------ erase answers

/** Right to erasure in one place: asks once (inline, works on the web too), then deletes on the server. */
export function DeleteAnswers({ onDelete }: { onDelete: () => Promise<void> }) {
  const { px } = useScale();
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy' | 'failed'>('idle');

  if (step === 'idle') {
    return (
      <Pressable
        onPress={() => setStep('confirm')}
        accessibilityRole="button"
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
          {
            alignSelf: 'center',
            minHeight: 44,
            paddingHorizontal: px(14),
            borderRadius: px(14),
            flexDirection: 'row',
            alignItems: 'center',
            gap: px(8),
            backgroundColor: hovered ? color.errorBg : 'transparent',
          },
          hoverable,
        ]}
      >
        <Trash size={px(18)} color={color.error} />
        <Text style={{ fontFamily: font.semibold, fontSize: px(16), color: color.error }}>Izbriši moje odgovore</Text>
      </Pressable>
    );
  }

  const run = async () => {
    setStep('busy');
    try {
      await onDelete();
    } catch {
      setStep('failed');
    }
  };

  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: color.errorBg, borderRadius: px(radius.card), padding: px(20), gap: px(14) }}
    >
      <Text style={{ fontFamily: font.medium, fontSize: px(16.5), lineHeight: px(23), color: color.ink }}>
        {step === 'failed'
          ? 'Brisanje ni uspelo. Preveri povezavo in poskusi znova.'
          : 'Odgovori bodo trajno izbrisani tudi s strežnika. Tega ni mogoče razveljaviti.'}
      </Text>
      <View style={{ flexDirection: 'row', gap: px(10) }}>
        <Pressable
          onPress={run}
          disabled={step === 'busy'}
          accessibilityRole="button"
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 48,
            borderRadius: px(14),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? '#86192B' : color.error,
            opacity: step === 'busy' ? 0.6 : 1,
          })}
        >
          <Text style={{ fontFamily: font.semibold, fontSize: px(16.5), color: color.white }}>{step === 'busy' ? 'Brišem …' : 'Izbriši'}</Text>
        </Pressable>
        <Pressable
          onPress={() => setStep('idle')}
          accessibilityRole="button"
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 48,
            borderRadius: px(14),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? color.selectedBg : color.card,
          })}
        >
          <Text style={{ fontFamily: font.semibold, fontSize: px(16.5), color: color.indigo }}>Prekliči</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ connections between answers

/**
 * 1–2 short connections between answers ("you train late and sleep 6–7 hours, ...").
 * Texts come from the reviewed library; each one shows the answers it is based on.
 */
export function InsightCard({ items, chosenBy }: { items: Insight[]; chosenBy: 'ai' | 'rules' }) {
  const { px } = useScale();
  if (!items.length) return null;
  return (
    <View style={{ backgroundColor: color.note, borderRadius: px(radius.card), padding: px(22), gap: px(18) }}>
      <Text accessibilityRole="header" style={{ fontFamily: font.semibold, fontSize: px(19), color: color.noteInk }}>
        Povezave v tvojih odgovorih
      </Text>
      {items.map((it) => (
        <View key={it.id} style={{ gap: px(10) }}>
          <Text style={{ fontFamily: font.regular, fontSize: px(17), lineHeight: px(25), color: color.ink }}>{it.text}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: px(6) }} accessibilityLabel={`Na podlagi: ${it.basedOn.map((b) => `${b.label} ${b.answer}`).join(', ')}`}>
            {it.basedOn.map((b) => (
              <View key={b.questionId} style={{ paddingHorizontal: px(10), paddingVertical: px(4), borderRadius: radius.pill, backgroundColor: color.card }}>
                <Text style={{ fontFamily: font.medium, fontSize: px(14), color: color.noteInk }}>
                  {b.label}: <Text style={{ fontFamily: font.semibold }}>{b.answer}</Text>
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
      {chosenBy === 'ai' && (
        <Text style={{ fontFamily: font.regular, fontSize: px(14), lineHeight: px(19), color: color.inkSoft }}>
          Povezave in predloge je za tvoje odgovore izbrala umetna inteligenca iz naše preverjene knjižnice.
        </Text>
      )}
    </View>
  );
}

// ------------------------------------------------------------------ my step and the previous attempt

/** Turns one suggestion into "my step"; pressing it again clears the choice. */
export function StepButton({ chosen, title, onPress }: { chosen: boolean; title: string; onPress: () => void }) {
  const { px } = useScale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      aria-pressed={chosen}
      accessibilityLabel={chosen ? `Moj korak: ${title}. Izbrano.` : `Izberi za svoj korak: ${title}`}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        {
          marginTop: px(16),
          minHeight: 48,
          paddingHorizontal: px(16),
          borderRadius: px(16),
          borderWidth: 1.5,
          borderColor: chosen ? color.indigo : hovered || pressed ? '#C9C3EA' : color.border,
          backgroundColor: chosen ? color.indigo : pressed ? color.selectedBg : hovered ? '#F1EFFB' : color.card,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(8),
        },
        hoverable,
      ]}
    >
      {chosen && <Check size={px(18)} color={color.white} />}
      <Text style={{ fontFamily: font.semibold, fontSize: px(16.5), color: chosen ? color.white : color.indigo }}>
        {chosen ? 'Moj korak za ta teden' : 'To bo moj korak'}
      </Text>
    </Pressable>
  );
}

function changeText(delta: number) {
  if (delta > 0) return 'Lep napredek. Nadaljuj z majhnimi koraki.';
  if (delta === 0) return 'Ocena je enaka kot zadnjič.';
  return 'Ocena niha iz tedna v teden, zato en nižji rezultat še ne pomeni veliko.';
}

/** Score and areas next to the previous attempt on this device. */
export function ComparisonCard({ data }: { data: Comparison }) {
  const { px } = useScale();
  return (
    <View style={{ backgroundColor: color.card, borderRadius: px(radius.card), borderWidth: 1, borderColor: color.border, padding: px(22) }}>
      <Text accessibilityRole="header" style={{ fontFamily: font.semibold, fontSize: px(19), color: color.ink }}>
        V primerjavi z zadnjič ({shortDate(data.date)})
      </Text>
      <View
        accessible
        accessibilityLabel={`Prej ${data.from}, zdaj ${data.to}, sprememba ${signed(data.delta)}`}
        style={{ marginTop: px(12), flexDirection: 'row', alignItems: 'center', gap: px(10) }}
      >
        <Text style={{ fontFamily: font.bold, fontSize: px(36), lineHeight: px(42), color: color.inkSoft, fontVariant: ['tabular-nums'] }}>{data.from}</Text>
        <Text style={{ fontFamily: font.bold, fontSize: px(24), color: color.inkSoft }}>→</Text>
        <Text style={{ fontFamily: font.bold, fontSize: px(36), lineHeight: px(42), color: color.indigo, fontVariant: ['tabular-nums'] }}>{data.to}</Text>
        <Delta value={data.delta} />
      </View>
      <Text style={{ marginTop: px(6), fontFamily: font.regular, fontSize: px(16), lineHeight: px(23), color: color.inkSoft }}>{changeText(data.delta)}</Text>
      <View style={{ marginTop: px(16), gap: px(10) }}>
        {data.areas.map((a) => (
          <View
            key={a.area}
            accessible
            accessibilityLabel={`${a.label}: ${signed(a.delta)}`}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text style={{ fontFamily: font.medium, fontSize: px(16.5), color: color.ink }}>{a.label}</Text>
            <Delta value={a.delta} small />
          </View>
        ))}
      </View>
      {data.step && (
        <Text
          style={{
            marginTop: px(16),
            paddingTop: px(14),
            borderTopWidth: 1,
            borderTopColor: color.border,
            fontFamily: font.regular,
            fontSize: px(16),
            lineHeight: px(23),
            color: color.inkSoft,
          }}
        >
          Tvoj korak: <Text style={{ fontFamily: font.semibold, color: color.ink }}>{data.step.title}</Text>
        </Text>
      )}
    </View>
  );
}
