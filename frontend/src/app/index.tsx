import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api/client';
import { clearStoredSession, getStoredSessionId } from '../quiz/useQuizSession';
import { clearProgress, loadProgress } from '../quiz/progress';
import { Disclaimer, NoteCard, PreloadImages, PrimaryButton, SecondaryButton, WavingIllustration } from '../ui/components';
import { Clock, Heart, Lock } from '../ui/icons';
import { ALL_IMAGES, INTRO_IMAGE, INTRO_WAVE } from '../ui/illustrations';
import { color, font, useScale } from '../ui/theme';

export default function Intro() {
  const { px, width, height } = useScale();
  const insets = useSafeAreaInsets();
  const [resume, setResume] = useState<'none' | 'quiz' | 'result'>('none');
  const [step, setStep] = useState<string | null>(null);
  const { deleted } = useLocalSearchParams<{ deleted?: string }>();

  // Unfinished session from before (e.g. after a refresh) -> offer to continue.
  useEffect(() => {
    loadProgress().then((p) => setStep(p?.latest.step?.title ?? null));
    (async () => {
      const id = await getStoredSessionId();
      if (!id) return;
      try {
        const s = await api.getSession(id);
        setResume(s.current ? (s.answeredPath.length > 0 ? 'quiz' : 'none') : 'result');
      } catch {
        await clearStoredSession();
      }
    })();
  }, []);

  /** Starting over erases the previous session on the server as well (best effort). */
  const startFresh = async () => {
    const id = await getStoredSessionId();
    if (id) await api.deleteSession(id).catch(() => {});
    await clearStoredSession();
    router.push('/quiz');
  };

  const forgetStep = async () => {
    await clearProgress();
    setStep(null);
  };

  const facts = [
    { icon: <Clock size={px(20)} color={color.indigo} />, text: 'Do 12 kratkih vprašanj, 2–3 minute' },
    { icon: <Lock size={px(20)} color={color.indigo} />, text: 'Brez registracije in osebnih podatkov' },
    { icon: <Heart size={px(20)} color={color.indigo} />, text: 'Ob vsakem predlogu vidiš, zakaj ga dobiš' },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.ground }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
      <View
        style={{
          width,
          minHeight: height,
          paddingTop: insets.top + px(40),
          paddingBottom: insets.bottom + px(28),
          paddingHorizontal: px(32),
        }}
      >
        <Text style={{ fontFamily: font.semibold, fontSize: px(18), color: color.indigo, textAlign: 'center' }}>Regeneracija</Text>

        {deleted ? (
          <View style={{ marginTop: px(18) }} accessibilityLiveRegion="polite">
            <NoteCard>Tvoji odgovori so izbrisani. Na strežniku ni ostalo nič.</NoteCard>
          </View>
        ) : null}

        <View style={{ marginTop: px(28) }}>
          <WavingIllustration still={INTRO_IMAGE} wave={INTRO_WAVE} label="Oseba na lebdečem otoku pomaha v pozdrav" width={px(380)} height={px(285)} />
          <PreloadImages sources={ALL_IMAGES} />
        </View>

        <Text
          accessibilityRole="header"
          style={{
            marginTop: px(24),
            fontFamily: font.bold,
            fontSize: px(38),
            lineHeight: px(45),
            letterSpacing: px(-0.5),
            color: color.ink,
            textAlign: 'center',
          }}
        >
          Kako dobro se regeneriraš?
        </Text>
        <Text
          style={{
            marginTop: px(12),
            fontFamily: font.regular,
            fontSize: px(19),
            lineHeight: px(27),
            color: color.inkSoft,
            textAlign: 'center',
          }}
        >
          Odgovori na nekaj vprašanj o spanju, treningu, počutju in stresu. Dobiš oceno od 0 do 100 in 2–3 predloge, ki jih lahko začneš že jutri.
        </Text>

        <View style={{ marginTop: px(28), gap: px(14), alignSelf: 'center' }}>
          {facts.map((f) => (
            <View key={f.text} style={{ flexDirection: 'row', alignItems: 'center', gap: px(12) }}>
              {f.icon}
              <Text style={{ fontFamily: font.medium, fontSize: px(17), color: color.ink }}>{f.text}</Text>
            </View>
          ))}
        </View>

        <View style={{ flexGrow: 1, minHeight: px(32) }} />

        {step ? (
          <View style={{ marginBottom: px(16) }}>
            <NoteCard>{`Tvoj korak: ${step}. Po kakšnem tednu reši kviz znova in primerjaj oceno.`}</NoteCard>
            <Pressable onPress={forgetStep} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 44, paddingHorizontal: px(14), justifyContent: 'center' }}>
              <Text style={{ fontFamily: font.medium, fontSize: px(15), color: color.inkSoft, textDecorationLine: 'underline' }}>Pozabi korak in pretekle ocene</Text>
            </Pressable>
          </View>
        ) : null}

        {resume === 'quiz' ? (
          <View style={{ gap: px(12) }}>
            <PrimaryButton label="Nadaljuj kviz" onPress={() => router.push('/quiz')} />
            <SecondaryButton label="Začni znova" onPress={startFresh} />
          </View>
        ) : resume === 'result' ? (
          <View style={{ gap: px(12) }}>
            <PrimaryButton label="Poglej zadnji rezultat" onPress={() => router.push('/result')} />
            <SecondaryButton label="Reši kviz znova" onPress={startFresh} />
          </View>
        ) : (
          <PrimaryButton label="Začni kviz" onPress={startFresh} />
        )}

        <View style={{ marginTop: px(20) }}>
          <Disclaimer long />
        </View>
      </View>
    </ScrollView>
  );
}
