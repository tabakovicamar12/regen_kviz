import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api/client';
import { clearStoredSession, getStoredSessionId } from '../quiz/useQuizSession';
import { clearProgress, compare, loadProgress, saveProgress, withResult, withStep, type Progress } from '../quiz/progress';
import { ApiError, type QuizResult } from '../quiz/types';
import { Disclaimer, ErrorBanner, Illustration, PrimaryButton, useReduceMotion } from '../ui/components';
import { ArrowRight, Refresh } from '../ui/icons';
import { ComparisonCard, DeleteAnswers, InsightCard, ScoreBreakdown, StepButton, WhatIfPanel } from '../ui/result-parts';
import { resultImageFor } from '../ui/illustrations';
import { color, font, radius, useScale } from '../ui/theme';

/** One sentence about the total score. Calm and encouraging; no diagnoses. */
function verdict(score: number) {
  if (score >= 80) return 'Odlično skrbiš za regeneracijo. Ohrani svoje navade.';
  if (score >= 60) return 'Dobra osnova. Z nekaj majhnimi koraki bo še boljše.';
  if (score >= 40) return 'Telo bi ti bilo hvaležno za malo več počitka.';
  return 'Regeneracija trenutno zaostaja. Začni z enim majhnim korakom.';
}

export default function ResultScreen() {
  const { px, width, height } = useScale();
  const insets = useSafeAreaInsets();
  const [result, setResult] = useState<QuizResult | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [whatIfQ, setWhatIfQ] = useState<string>('');
  const scroll = useRef<ScrollViewInstance>(null);
  const whatIfY = useRef(0);

  const load = async () => {
    setError(null);
    const id = await getStoredSessionId();
    if (!id) return router.replace('/');
    try {
      const r = await api.getResult(id);
      const p = withResult(await loadProgress(), r, new Date());
      await saveProgress(p);
      setProgress(p);
      setResult(r);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'QUIZ_NOT_FINISHED') return router.replace('/quiz');
      if (e instanceof ApiError && e.code === 'SESSION_NOT_FOUND') return router.replace('/');
      setError('Rezultata trenutno ni bilo mogoče naložiti.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  /** A new attempt erases the previous answers on the server too: nothing is kept that is not needed. */
  const restart = async () => {
    await api.deleteSession(result!.sessionId).catch(() => {});
    await clearStoredSession();
    router.replace('/quiz');
  };

  const erase = async () => {
    await api.deleteSession(result!.sessionId);
    await clearStoredSession();
    await clearProgress();
    router.replace('/?deleted=1');
  };

  const chooseStep = (step: { id: string; title: string }) => {
    if (!progress) return;
    const p = withStep(progress, step);
    setProgress(p);
    saveProgress(p);
  };

  const openWhatIf = (qid: string) => {
    setWhatIfQ(qid);
    scroll.current?.scrollTo({ y: whatIfY.current - 16, animated: true });
  };

  if (!result) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: color.ground }}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : <ActivityIndicator color={color.indigo} />}
      </View>
    );
  }

  const comparison = progress && compare(progress);

  return (
    <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: color.ground }} contentContainerStyle={{ alignItems: 'center' }}>
      <View
        style={{
          width,
          minHeight: height,
          paddingTop: insets.top + px(28),
          paddingBottom: insets.bottom + px(32),
          paddingHorizontal: px(32),
        }}
      >
        {/* scene by score band: the world's reacting scene is also the hero of the result */}
        <Illustration source={resultImageFor(result.score)} label="Prizor, ki ponazarja tvoj rezultat" width={px(353)} height={px(263)} />

        <View
          accessible
          accessibilityLabel={`Tvoj rezultat: ${result.score} od 100`}
          style={{ marginTop: px(18), flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: px(8) }}
        >
          <Text style={{ fontFamily: font.bold, fontSize: px(84), lineHeight: px(92), letterSpacing: px(-2), color: color.indigo, fontVariant: ['tabular-nums'] }}>
            {result.score}
          </Text>
          <Text style={{ fontFamily: font.medium, fontSize: px(22), color: color.inkSoft }}>od 100</Text>
        </View>
        <Text
          accessibilityRole="header"
          style={{
            marginTop: px(8),
            marginHorizontal: px(8),
            fontFamily: font.bold,
            fontSize: px(30),
            lineHeight: px(37),
            letterSpacing: px(-0.3),
            color: color.ink,
            textAlign: 'center',
          }}
        >
          {verdict(result.score)}
        </Text>

        {comparison && (
          <View style={{ marginTop: px(28) }}>
            <ComparisonCard data={comparison} />
          </View>
        )}

        {/* how the answers affect each other */}
        <View style={{ marginTop: px(28) }}>
          <InsightCard items={result.insights} chosenBy={result.chosenBy} />
        </View>

        {/* areas */}
        <View style={{ marginTop: px(16), backgroundColor: color.card, borderRadius: px(radius.card), padding: px(22), gap: px(18), borderWidth: 1, borderColor: color.border }}>
          <Text style={{ fontFamily: font.semibold, fontSize: px(19), color: color.ink }}>Po področjih</Text>
          {result.areas.map((a, i) => (
            <AreaBar key={a.area} label={a.label} score={a.score} delay={200 + i * 90} />
          ))}
          <ScoreBreakdown parts={result.breakdown} score={result.score} />
        </View>

        {/* suggestions */}
        <Text
          accessibilityRole="header"
          style={{ marginTop: px(40), fontFamily: font.bold, fontSize: px(26), lineHeight: px(32), color: color.ink }}
        >
          {result.suggestions.length === 2 ? 'Dva predloga zate' : 'Trije predlogi zate'}
        </Text>
        <Text style={{ marginTop: px(6), fontFamily: font.regular, fontSize: px(17), lineHeight: px(24), color: color.inkSoft }}>
          Splošne navade, s katerimi lahko začneš že jutri. Izberi enega za svoj korak, čez teden dni pa reši kviz znova in primerjaj oceno.
        </Text>

        <View style={{ marginTop: px(18), gap: px(14) }}>
          {result.suggestions.map((s, i) => (
            <View
              key={s.id}
              style={{ backgroundColor: color.card, borderRadius: px(radius.card), borderWidth: 1, borderColor: color.border, padding: px(22) }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: px(14) }}>
                <View
                  style={{
                    width: px(32),
                    height: px(32),
                    borderRadius: px(16),
                    backgroundColor: color.indigo,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: font.bold, fontSize: px(16), color: color.white }}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: font.bold, fontSize: px(20), lineHeight: px(26), color: color.ink }}>{s.title}</Text>
                  <Text style={{ marginTop: px(6), fontFamily: font.regular, fontSize: px(17), lineHeight: px(25), color: color.ink }}>
                    {s.body}
                  </Text>
                </View>
              </View>

              <View style={{ marginTop: px(16), paddingTop: px(14), borderTopWidth: 1, borderTopColor: color.border, gap: px(10) }}>
                <Text style={{ fontFamily: font.semibold, fontSize: px(16), color: color.ink }}>Zakaj ta predlog:</Text>
                {s.because.map((b) => (
                  <View key={b.questionId}>
                    <Text style={{ fontFamily: font.regular, fontSize: px(15.5), lineHeight: px(21), color: color.inkSoft }}>{b.question}</Text>
                    <Text style={{ fontFamily: font.semibold, fontSize: px(16.5), lineHeight: px(23), color: color.noteInk }}>
                      {b.answer}
                    </Text>
                  </View>
                ))}
                {(() => {
                  const target = s.because.find((b) => result.whatIf.some((w) => w.questionId === b.questionId));
                  return target ? <WhatIfLink onPress={() => openWhatIf(target.questionId)} /> : null;
                })()}
              </View>
              <StepButton chosen={progress?.latest.step?.id === s.id} title={s.title} onPress={() => chooseStep({ id: s.id, title: s.title })} />
            </View>
          ))}
        </View>
        <Text style={{ marginTop: px(12), fontFamily: font.regular, fontSize: px(14.5), lineHeight: px(20), color: color.inkSoft }}>
          Tvoj korak in ocena se za primerjavo shranita samo v tej napravi.
        </Text>

        {result.whatIf.length > 0 && (
          <View onLayout={(e) => (whatIfY.current = e.nativeEvent.layout.y)}>
            <Text
              accessibilityRole="header"
              style={{ marginTop: px(40), fontFamily: font.bold, fontSize: px(26), lineHeight: px(32), color: color.ink }}
            >
              Kaj če?
            </Text>
            <Text style={{ marginTop: px(6), marginBottom: px(18), fontFamily: font.regular, fontSize: px(17), lineHeight: px(24), color: color.inkSoft }}>
              Poglej, koliko bi ena sprememba premaknila tvojo oceno.
            </Text>
            <WhatIfPanel items={result.whatIf} score={result.score} questionId={whatIfQ} onQuestion={setWhatIfQ} />
          </View>
        )}

        <View style={{ marginTop: px(36) }}>
          <PrimaryButton label="Reši kviz znova" onPress={restart} icon={<Refresh size={px(20)} color={color.white} />} />
        </View>

        <Text
          selectable
          style={{ marginTop: px(20), fontFamily: font.regular, fontSize: px(15), lineHeight: px(21), color: color.inkSoft, textAlign: 'center' }}
        >
          Koda odgovorov <Text style={{ fontFamily: font.semibold, color: color.ink }}>{result.answerCode}</Text>
          {'\n'}Enaki odgovori vedno dajo enak rezultat.
        </Text>

        <View style={{ marginTop: px(12) }}>
          <DeleteAnswers onDelete={erase} />
        </View>

        <View style={{ marginTop: px(16) }}>
          <Disclaimer long />
        </View>
      </View>
    </ScrollView>
  );
}

function WhatIfLink({ onPress }: { onPress: () => void }) {
  const { px } = useScale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, marginTop: px(2), flexDirection: 'row', alignItems: 'center', gap: px(6), opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={{ fontFamily: font.semibold, fontSize: px(16), color: color.indigo }}>Kaj če to spremeniš?</Text>
      <ArrowRight size={px(18)} color={color.indigo} />
    </Pressable>
  );
}

/** Area bar: fills after the ring, bars one after another (90 ms apart); static with reduce-motion. */
function AreaBar({ label, score, delay }: { label: string; score: number; delay: number }) {
  const { px } = useScale();
  const reduce = useReduceMotion();
  const w = useRef(new Animated.Value(reduce ? score : 0)).current;
  useEffect(() => {
    if (reduce) return w.setValue(score);
    Animated.timing(w, { toValue: score, duration: 700, delay, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: false }).start();
  }, [score, delay, reduce, w]);
  return (
    <View accessible accessibilityLabel={`${label}: ${score} od 100`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: px(7) }}>
        <Text style={{ fontFamily: font.medium, fontSize: px(17), color: color.ink }}>{label}</Text>
        <Text style={{ fontFamily: font.semibold, fontSize: px(17), color: color.ink, fontVariant: ['tabular-nums'] }}>{score}</Text>
      </View>
      <View style={{ height: px(9), borderRadius: radius.pill, backgroundColor: color.track, overflow: 'hidden' }}>
        <Animated.View style={{ width: w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }), height: '100%', borderRadius: radius.pill, backgroundColor: color.indigo }} />
      </View>
    </View>
  );
}
