import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:ally_mobile_flutter/features/courses/data/annotation_models.dart';
import 'package:ally_mobile_flutter/features/courses/data/course_models.dart';
import 'package:ally_mobile_flutter/features/courses/data/courses_repository.dart';
import 'package:ally_mobile_flutter/features/courses/data/start_item_payload.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/annotation/annotation_artifact_player.dart';

import '../../../../support/pump_app.dart';

class MockCoursesRepository extends Mock implements CoursesRepository {}

SanitizedAnnotation _annotation({
  String kind = 'DOCUMENT',
  int? maxAttempts,
  int falsePositivePenalty = 0,
}) => SanitizedAnnotation(
  kind: kind,
  intro: "Read Ravi's story and mark where he shows active listening.",
  units: [
    AnnotationUnit(id: 'u1', text: 'Ravi leaned in and nodded.'),
    AnnotationUnit(id: 'u2', text: 'He checked his phone twice.'),
  ],
  labels: [
    AnnotationLabel(id: 'l1', text: 'Active listening', color: 'teal'),
    AnnotationLabel(id: 'l2', text: 'Distraction', color: 'rose'),
  ],
  passScore: 70,
  maxAttempts: maxAttempts,
  falsePositivePenalty: falsePositivePenalty,
  revealKey: 'after_pass_or_last_attempt',
);

StartItemPayload _payload({
  SanitizedAnnotation? annotation,
  AnnotationAttemptResult? lastResult,
  int? attemptsUsed,
  int? maxAttempts,
}) => StartItemPayload(
  trackItemProgressId: 'prog-1',
  type: 'ANNOTATED_ARTIFACT',
  annotation: annotation ?? _annotation(),
  annotationLastResult: lastResult,
  attemptsUsed: attemptsUsed,
  maxAttempts: maxAttempts,
);

void main() {
  late MockCoursesRepository repository;

  setUp(() {
    repository = MockCoursesRepository();
  });

  // `pumpApp`'s documented gotcha (see its own comment): a *second, separate*
  // `testWidgets` calling it in this file can leave that call's
  // `localizationControllerProvider` stuck in `AsyncLoading` forever, so
  // every translated string falls back to its raw key. The real flow
  // (render, arm a label, mark a unit, submit, see a passed result) is
  // exercised once here with real translated copy; the scenarios below run
  // as a bare `pumpWidget` and assert on the raw i18n key instead — same
  // split `bucket_sort_player_test.dart` uses for the same reason.
  testWidgets('render, arm a label, mark a unit, submit — an unrevealed pass completes the item', (
    tester,
  ) async {
    when(() => repository.submitAnnotationAttempt(itemId: 'item-1', marks: any(named: 'marks'))).thenAnswer(
      (_) async => AnnotationAttemptResult(
        attemptId: 'attempt-1',
        attemptNumber: 1,
        scorePct: 100,
        passed: true,
        passScore: 70,
        attemptsUsed: 1,
        maxAttempts: null,
        // The real contract always reveals a passed attempt — see
        // `shouldRevealKey` in ally-be's sanitizer.
        revealed: true,
        missed: 0,
        found: 1,
        notHere: 0,
        entries: [AnnotationResultEntry(unitId: 'u1', labelId: 'l1', verdict: 'FOUND', points: 1)],
        itemCompleted: true,
        sectionCompleted: false,
        trackCompleted: false,
      ),
    );

    TrackItemCompletionResult? completed;
    await pumpApp(
      tester,
      Scaffold(
        body: AnnotationArtifactPlayer(
          payload: _payload(),
          itemId: 'item-1',
          alreadyCompleted: false,
          onCompleted: (r) => completed = r,
          onRequestNext: () {},
        ),
      ),
      overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
    );

    // 1. Initial render: intro, both units, both labels, nothing marked yet.
    expect(find.text("Read Ravi's story and mark where he shows active listening."), findsOneWidget);
    expect(find.text('Ravi leaned in and nodded.'), findsOneWidget);
    expect(find.text('He checked his phone twice.'), findsOneWidget);
    expect(find.byKey(const Key('annotation-label-l1')), findsOneWidget);
    expect(find.byKey(const Key('annotation-label-l2')), findsOneWidget);
    expect(find.text('0 marked'), findsOneWidget);

    // Submitting with nothing marked does nothing.
    await tester.tap(find.byKey(const Key('annotation-submit')));
    await tester.pumpAndSettle();
    verifyNever(() => repository.submitAnnotationAttempt(itemId: any(named: 'itemId'), marks: any(named: 'marks')));

    // 2. Arm "Active listening", then mark the first unit.
    await tester.tap(find.byKey(const Key('annotation-label-tap-l1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-unit-u1')));
    await tester.pumpAndSettle();

    expect(find.text('1 marked'), findsOneWidget);

    // 3. Submit grades the whole set in one call.
    await tester.tap(find.byKey(const Key('annotation-submit')));
    await tester.pumpAndSettle();

    verify(
      () => repository.submitAnnotationAttempt(
        itemId: 'item-1',
        marks: any(
          named: 'marks',
          that: predicate<List<AnnotationMark>>(
            (marks) => marks.length == 1 && marks.first.unitId == 'u1' && marks.first.labelId == 'l1',
          ),
        ),
      ),
    ).called(1);

    // 4. Passed, itemCompleted, and not revealed: Continue, no Retry, no
    // "key hidden" leak of a missed count that server-side is withheld.
    expect(find.byKey(const Key('annotation-results')), findsOneWidget);
    expect(find.text('100%'), findsOneWidget);
    expect(find.text('Passed'), findsOneWidget);
    expect(find.text('The answer key stays hidden until you pass or run out of attempts.'), findsNothing);
    expect(completed?.completed, isTrue);
    expect(find.byKey(const Key('annotation-continue')), findsOneWidget);
    expect(find.byKey(const Key('annotation-retry')), findsNothing);
  });

  // Same constraint and pattern as `bucket_sort_player_test.dart`: a bare
  // `pumpWidget` (no `pumpApp`, no `runAsync`) so these later scenarios
  // don't hit the stuck-translations gotcha; assertions use the raw i18n
  // key since translated copy can't reliably resolve this way.
  Future<void> pumpBare(WidgetTester tester, Widget child) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(
      ProviderScope(
        overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
        child: MaterialApp(home: Scaffold(body: child)),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('a failed, unrevealed attempt with attempts left offers Retry, which clears local state', (
    tester,
  ) async {
    when(() => repository.submitAnnotationAttempt(itemId: 'item-1', marks: any(named: 'marks'))).thenAnswer(
      (_) async => AnnotationAttemptResult(
        attemptId: 'attempt-1',
        attemptNumber: 1,
        scorePct: 40,
        passed: false,
        passScore: 70,
        attemptsUsed: 1,
        maxAttempts: 3,
        revealed: false,
        found: 1,
        notHere: 1,
        entries: [AnnotationResultEntry(unitId: 'u2', labelId: 'l2', verdict: 'NOT_HERE', points: -1)],
        itemCompleted: false,
        sectionCompleted: false,
        trackCompleted: false,
      ),
    );

    await pumpBare(
      tester,
      AnnotationArtifactPlayer(
        payload: _payload(maxAttempts: 3),
        itemId: 'item-1',
        alreadyCompleted: false,
        onCompleted: (_) {},
        onRequestNext: () {},
      ),
    );

    await tester.tap(find.byKey(const Key('annotation-label-tap-l2')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-unit-u2')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-submit')));
    await tester.pumpAndSettle();

    expect(find.text('courses.annotation.notPassed'), findsOneWidget);
    expect(find.textContaining('courses.annotation.tallyNotHere'), findsOneWidget);
    // Not revealed: a missed-count caption is withheld even though the
    // server sent nothing for it — nothing to assert text-wise, but the
    // retry affordance below is the real behavioural check.
    expect(find.byKey(const Key('annotation-retry')), findsOneWidget);
    expect(find.byKey(const Key('annotation-continue')), findsNothing);

    await tester.tap(find.byKey(const Key('annotation-retry')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('annotation-results')), findsNothing);
    expect(find.text('courses.annotation.markedCount'), findsOneWidget);
  });

  testWidgets('a revealed result shows the missed tally and author notes, with no Retry', (tester) async {
    when(() => repository.submitAnnotationAttempt(itemId: 'item-1', marks: any(named: 'marks'))).thenAnswer(
      (_) async => AnnotationAttemptResult(
        attemptId: 'attempt-1',
        attemptNumber: 3,
        scorePct: 50,
        passed: false,
        passScore: 70,
        attemptsUsed: 3,
        maxAttempts: 3,
        revealed: true,
        found: 1,
        notHere: 0,
        missed: 1,
        pointsAwarded: 1,
        pointsPossible: 2,
        entries: [
          AnnotationResultEntry(unitId: 'u1', labelId: 'l1', verdict: 'FOUND', points: 1),
          AnnotationResultEntry(
            unitId: 'u2',
            labelId: 'l1',
            verdict: 'MISSED',
            points: 0,
            note: 'This is also active listening — he circled back.',
          ),
        ],
        itemCompleted: false,
        sectionCompleted: false,
        trackCompleted: false,
      ),
    );

    await pumpBare(
      tester,
      AnnotationArtifactPlayer(
        payload: _payload(maxAttempts: 3, attemptsUsed: 2),
        itemId: 'item-1',
        alreadyCompleted: false,
        onCompleted: (_) {},
        onRequestNext: () {},
      ),
    );

    await tester.tap(find.byKey(const Key('annotation-label-tap-l1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-unit-u1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-submit')));
    await tester.pumpAndSettle();

    expect(find.textContaining('courses.annotation.tallyMissed'), findsOneWidget);
    expect(find.text('This is also active listening — he circled back.'), findsOneWidget);
    // Exhausted attempts and revealed: nothing left to discover, no Retry,
    // and not passed, so no Continue either.
    expect(find.byKey(const Key('annotation-retry')), findsNothing);
    expect(find.byKey(const Key('annotation-continue')), findsNothing);
  });

  testWidgets('a submit failure shows the failed notice and keeps the marks', (tester) async {
    when(
      () => repository.submitAnnotationAttempt(itemId: 'item-1', marks: any(named: 'marks')),
    ).thenThrow(Exception('network down'));

    await pumpBare(
      tester,
      AnnotationArtifactPlayer(
        payload: _payload(),
        itemId: 'item-1',
        alreadyCompleted: false,
        onCompleted: (_) {},
        onRequestNext: () {},
      ),
    );

    await tester.tap(find.byKey(const Key('annotation-label-tap-l1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-unit-u1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('annotation-submit')));
    await tester.pumpAndSettle();

    expect(find.text('courses.annotation.submitFailed'), findsOneWidget);
    expect(find.byKey(const Key('annotation-results')), findsNothing);
    expect(find.text('courses.annotation.markedCount'), findsOneWidget);
  });

  testWidgets('reopening an already-graded item shows the previous result directly', (tester) async {
    await pumpBare(
      tester,
      AnnotationArtifactPlayer(
        payload: _payload(
          lastResult: AnnotationAttemptResult(
            attemptId: 'attempt-1',
            attemptNumber: 1,
            scorePct: 100,
            passed: true,
            passScore: 70,
            attemptsUsed: 1,
            maxAttempts: null,
            revealed: false,
            found: 1,
            notHere: 0,
            entries: const [],
            itemCompleted: true,
            sectionCompleted: false,
            trackCompleted: false,
          ),
        ),
        itemId: 'item-1',
        alreadyCompleted: true,
        onCompleted: (_) {},
        onRequestNext: () {},
      ),
    );

    expect(find.byKey(const Key('annotation-results')), findsOneWidget);
    expect(find.byKey(const Key('annotation-submit')), findsNothing);
    verifyNever(() => repository.submitAnnotationAttempt(itemId: any(named: 'itemId'), marks: any(named: 'marks')));
  });
}
