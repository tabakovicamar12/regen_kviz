import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AREA_LABELS } from '../quiz/questions';
import { useQuizSession } from '../quiz/useQuizSession';
import {
  ChoiceList,
  Disclaimer,
  Enter,
  ErrorBanner,
  Illustration,
  NoteCard,
  PreloadImages,
  PrimaryButton,
  ProgressBar,
  ScaleInput,
} from '../ui/components';
import { ChevronLeft, Spark } from '../ui/icons';
import { ALL_IMAGES, illustrationFor } from '../ui/illustrations';
import { color, font, useScale } from '../ui/theme';

/*
 * Question screen. Vertical rhythm measured from the approved comp
 * (510 pt design space): counter 38, progress 110, image 157 (353×263),
 * question 433, scale 555, labels 605, note 660, button 766, disclaimer 852.
 */
export default function QuizScreen() {
  const quiz = useQuizSession();
  const { px, width, height } = useScale();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (quiz.finished) router.replace('/result');
  }, [quiz.finished]);

  // Dev only: ?preselect=<optionId> preselects an answer (for visual checks against the comp).
  const { preselect } = useLocalSearchParams<{ preselect?: string }>();
  const qid = quiz.question?.id;
  useEffect(() => {
    if (__DEV__ && preselect && qid) quiz.select(preselect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselect, qid]);

  if (!quiz.state || !quiz.question) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: color.ground }}>
        {quiz.error ? <ErrorBanner message={quiz.error} onRetry={quiz.retry} /> : <ActivityIndicator color={color.indigo} />}
      </View>
    );
  }

  const q = quiz.question;
  const art = illustrationFor(q.id, quiz.selected);
  const isLast = quiz.position === quiz.total;
  // Lists with 4 answers are taller than the scale: the scene shrinks a little so "Naprej" stays on the first screen.
  // On phones taller than the comp (e.g. 390 × 844) the extra height goes into the scene, not into an empty band.
  const tallBoost = Math.min(1.3, Math.max(1, height / width / (907 / 510)));
  const artScale = (q.kind === 'choice' ? (q.options.length > 4 ? 0.7 : q.options.length > 3 ? 0.82 : 1) : 1) * tallBoost;
  const progress = quiz.position / quiz.total; // "I am on question 3 of 10" = 30 %

  const backSize = Math.max(48, px(52));
  const onBack = () => {
    if (!quiz.back()) router.replace('/');
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.ground }}
      contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}
      keyboardShouldPersistTaps="handled"
    >
      <View
        style={{
          width,
          minHeight: height,
          paddingTop: insets.top + px(40),
          paddingBottom: insets.bottom + px(10),
          paddingHorizontal: px(32),
        }}
      >
        {/* header: back, counter + area */}
        <View style={{ height: px(50), justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ alignItems: 'center' }} accessibilityRole="header">
            <Text style={{ fontFamily: font.semibold, fontSize: px(23), color: color.ink, fontVariant: ['tabular-nums'] }}>
              {quiz.position}/{quiz.total}
            </Text>
            <Text
              style={{
                fontFamily: font.medium,
                fontSize: px(16.5),
                letterSpacing: px(0.8),
                color: color.caption,
                marginTop: px(5),
              }}
            >
              {AREA_LABELS[q.area].toUpperCase()}
              {q.adaptive ? ' · DODATNO' : ''}
            </Text>
          </View>
          {/* after the counter: the counter row spans the full width and would otherwise cover the button */}
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={quiz.position > 1 ? 'Prejšnje vprašanje' : 'Nazaj na začetek'}
            hitSlop={8}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              position: 'absolute',
              left: px(-10),
              width: backSize,
              height: backSize,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: backSize / 2,
              borderWidth: 1,
              borderColor: color.border,
              backgroundColor: pressed ? color.selectedBg : hovered ? '#EFEDF8' : color.card,
            })}
          >
            <ChevronLeft size={px(30)} color={color.indigo} strokeWidth={2.4} />
          </Pressable>
        </View>

        <View style={{ marginTop: px(25) }}>
          <ProgressBar value={progress} label={`Vprašanje ${quiz.position} od ${quiz.total}`} />
        </View>

        <View style={{ marginTop: px(33) }}>
          <Illustration source={art.source} scenes={art.scenes} label={art.alt} width={px(353 * artScale)} height={px(263 * artScale)} />
          <PreloadImages sources={ALL_IMAGES} />
        </View>

        <Enter id={q.id}>
          <Text
            accessibilityRole="header"
            style={{
              marginTop: px(26),
              marginHorizontal: px(10),
              fontFamily: font.bold,
              fontSize: px(36),
              lineHeight: px(45),
              letterSpacing: px(-0.4),
              color: color.ink,
              textAlign: 'center',
            }}
          >
            {q.text}
          </Text>

          {/* adaptive follow-up: say plainly why this question appears (generated from answers, not by the AI) */}
          {q.adaptive && (
            <View
              accessible
              accessibilityLabel={`Dodatno vprašanje, ocene ne spremeni. ${q.adaptive.reason}`}
              style={{
                marginTop: px(14),
                alignSelf: 'center',
                maxWidth: '100%',
                flexDirection: 'row',
                alignItems: 'center',
                gap: px(8),
                paddingVertical: px(8),
                paddingLeft: px(12),
                paddingRight: px(16),
                borderRadius: px(18),
                backgroundColor: color.note,
              }}
            >
              <Spark size={px(20)} color={color.indigo} />
              <Text style={{ flexShrink: 1, fontFamily: font.medium, fontSize: px(16), lineHeight: px(21), color: color.noteInk }}>
                {q.adaptive.reason}
              </Text>
            </View>
          )}

          <View style={{ marginTop: q.kind === 'scale' ? px(38) : px(28) }}>
            {q.kind === 'scale' ? (
              <ScaleInput options={q.options} value={quiz.selected} onChange={quiz.select} label={q.text} />
            ) : (
              <ChoiceList options={q.options} value={quiz.selected} onChange={quiz.select} label={q.text} />
            )}
          </View>

          {q.note && (
            <View style={{ marginTop: px(26) }}>
              <NoteCard>{q.note}</NoteCard>
            </View>
          )}
        </Enter>

        {quiz.error && (
          <View style={{ marginTop: px(16) }}>
            <ErrorBanner message={quiz.error} />
          </View>
        )}

        <View style={{ flexGrow: 1, minHeight: px(30) }} />

        <PrimaryButton
          label={isLast ? 'Pokaži rezultat' : 'Naprej'}
          onPress={quiz.submit}
          disabled={!quiz.selected}
          loading={quiz.pending}
        />
        <View style={{ marginTop: px(20) }}>
          <Disclaimer />
        </View>
      </View>
    </ScrollView>
  );
}
