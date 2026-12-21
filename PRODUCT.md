# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(React Native via Expo, exported to the web with react-native-web. One custom design language, the same on iOS, Android and mobile browsers. Mobile-first; desktop shows the phone-width column.)

## Stack
Frontend: React Native + Expo (TypeScript), deployed as a static Expo web export. Backend: Go on AWS Lambda behind API Gateway (HTTP API), DynamoDB, SAM (see README). Without EXPO_PUBLIC_API_URL the frontend runs on a mock API with the same contract and logic.

## Users
Everyone who moves or wants to: from people who barely train, through recreational athletes (2–5 sessions per week), to ambitious amateurs. Use it on a phone, in a spare moment (after training, on the bus, in bed), with no account. Job: "in 2–3 minutes, find out how well I really recover and what to change first."
Copy must work without jargon for beginners and stay neither silly nor patronizing for athletes (terms like HRV are optional with an explanation, never assumed).

## Product Purpose
Web quiz on training and recovery: 8–12 questions on sleep, training, wellbeing and stress, with at least one question that depends on a previous answer. Ends with a 0–100 score, scores by area, and 2–3 suggestions, each showing the answers that led to it. Success: the user finishes in under 3 minutes, understands why they got their score, and leaves with one concrete habit.

## Positioning
Transparency of the calculation: every suggestion points to the user's own answers that triggered it, and the result is reproducible (same answers → same score, computed on the server). Not a black box or a "wellness horoscope".

## Operating Context
- One person, one phone, one hand; often tired after training or in the evening.
- No registration, no personal data. Session progress lives on the server under an anonymous session ID; a page refresh continues where the user left off.
- Must withstand refresh, a double-submitted answer and invalid input (idempotent answers, server-side validation).

## Capabilities and Constraints
- Question selection, branching, answer validation and score calculation are server-side (Go/Lambda); the frontend only displays.
- Suggestions limited to general habits (sleep, load, rest, stress management, meals in general). NO diagnoses, medicines, supplements or doses.
- Visible notice that the app does not replace medical advice.
- Does not collect personal data (no name, email, age as an identifier, location).
- UI language: Slovenian.
- Quiz form (questionnaire vs. game): delegated to the designer; the goal is well-designed and finishable in 2–3 min.
- Undecided: storage (DynamoDB/S3/Postgres), the exact questions and scoring weights (invented by us, documented in README).

## Evidence on Hand
No real user data, testimonials or research. Do not invent "X users", clinical claims or precision percentages. Example results in the design are synthetic and marked as such.

## Product Principles
1. Show why: every number and suggestion can be traced back to answers.
2. Brief and honest: 2–3 minutes, no fake precision, no medical language.
3. One habit, not a lecture: suggestions are concrete and doable from tomorrow.
4. Anonymous by default: we collect nothing we don't need.
5. Resilient: refreshing, going back and a poor connection must not lose progress.

## Accessibility & Inclusion
WCAG 2.2 AA: contrast, touch targets ≥ 44 px, screen readers (accessible labels on answers and the score), respect reduce-motion. Works one-handed on small phones (360 px wide).

## Brand Commitments
- Visual direction: the category standard (a light wellness quiz with an illustration above each question), chosen deliberately by the user on 2026-12-17. Executed without irony, at full craft.
- Quality bar: Headspace — warm, simple illustrations, calm purposeful animations, a lot of personality without distraction.
- Each question has its own characteristic illustration that responds gently to the selected answer (the user's explicit wish); motion must never distract and respects reduce-motion.
