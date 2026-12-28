import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/features/courses/data/courses_repository.dart';
import 'package:ally_mobile_flutter/features/courses/data/start_item_payload.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/bucket_sort/bucket_sort_player.dart';

import '../../../../support/pump_app.dart';

class MockCoursesRepository extends Mock implements CoursesRepository {}

/// OPP-0915: a Bucket Sort with a pass mark and an attempt limit.
///
/// Assertions are by key only: `pump_app.dart` documents that translated copy
/// can stay as raw keys when a file pumps the app more than once.
StartItemPayload _payload({
  int? passScore = 80,
  int? maxAttempts = 2,
  int attemptsUsed = 0,
  bool exhausted = false,
  String? nextRoundAt,
}) => StartItemPayload(
  trackItemProgressId: 'prog-1',
  type: 'BUCKET_SORT',
  bucketSortBuckets: [
    BucketSortBucket(id: 'myth', label: 'Myth'),
    BucketSortBucket(id: 'fact', label: 'Fact'),
  ],
  bucketSortItems: [
    BucketSortItem(id: 'i1', text: 'Asking puts the idea in their head'),
    BucketSortItem(id: 'i2', text: 'Removing means saves lives'),
  ],
  bucketSortAnswered: const {},
  bucketSortRounds: attemptsUsed,
  attemptsUsed: attemptsUsed,
  maxAttempts: maxAttempts,
  bucketSortPassScore: passScore,
  bucketSortExhausted: exhausted,
  bucketSortNextRoundAt: nextRoundAt,
  bucketSortCompleted: false,
);

BucketSortPlacementResult _result({
  required String sortItemId,
  required bool correct,
  required String placed,
  required String right,
  required int placedCount,
  bool finished = false,
  int? firstTryPct,
  bool? passed,
  int attemptsUsed = 0,
  bool exhausted = false,
  String? nextRoundAt,
}) => BucketSortPlacementResult(
  sortItemId: sortItemId,
  correct: correct,
  placedBucketId: placed,
  correctBucketId: right,
  placedCount: placedCount,
  totalCount: 2,
  finished: finished,
  firstTryPct: firstTryPct,
  passed: passed,
  passScore: 80,
  attemptsUsed: attemptsUsed,
  maxAttempts: 2,
  exhausted: exhausted,
  nextRoundAt: nextRoundAt,
  itemCompleted: false,
);

void main() {
  late MockCoursesRepository repository;

  setUp(() => repository = MockCoursesRepository());

  Future<void> playRound(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('bucket-myth')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bucket-sort-next')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bucket-myth')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bucket-sort-next')));
    await tester.pumpAndSettle();
  }

  testWidgets('below the pass mark: Try again and attempts left, no Continue', (tester) async {
    when(
      () => repository.placeBucketSortItem(itemId: 'item-1', sortItemId: 'i1', bucketId: 'myth'),
    ).thenAnswer(
      (_) async => _result(sortItemId: 'i1', correct: true, placed: 'myth', right: 'myth', placedCount: 1),
    );
    when(
      () => repository.placeBucketSortItem(itemId: 'item-1', sortItemId: 'i2', bucketId: 'myth'),
    ).thenAnswer(
      (_) async => _result(
        sortItemId: 'i2',
        correct: false,
        placed: 'myth',
        right: 'fact',
        placedCount: 2,
        finished: true,
        firstTryPct: 50,
        passed: false,
        attemptsUsed: 1,
      ),
    );

    await pumpApp(
      tester,
      Scaffold(
        body: BucketSortPlayer(
          payload: _payload(),
          itemId: 'item-1',
          onCompleted: (_) {},
          onRequestNext: () {},
        ),
      ),
      overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
    );

    expect(find.byKey(const Key('bucket-sort-gate')), findsOneWidget);
    await playRound(tester);

    expect(find.byKey(const Key('bucket-sort-verdict')), findsOneWidget);
    expect(find.byKey(const Key('bucket-sort-try-again')), findsOneWidget);
    expect(find.byKey(const Key('bucket-sort-attempts-left')), findsOneWidget);
    expect(find.byKey(const Key('bucket-sort-continue')), findsNothing);
    expect(find.byKey(const Key('bucket-sort-gate')), findsNothing);
  });

  testWidgets('last attempt failed: says when to come back, offers no retry', (tester) async {
    when(
      () => repository.placeBucketSortItem(itemId: 'item-1', sortItemId: 'i1', bucketId: 'myth'),
    ).thenAnswer(
      (_) async => _result(sortItemId: 'i1', correct: true, placed: 'myth', right: 'myth', placedCount: 1),
    );
    when(
      () => repository.placeBucketSortItem(itemId: 'item-1', sortItemId: 'i2', bucketId: 'myth'),
    ).thenAnswer(
      (_) async => _result(
        sortItemId: 'i2',
        correct: false,
        placed: 'myth',
        right: 'fact',
        placedCount: 2,
        finished: true,
        firstTryPct: 50,
        passed: false,
        attemptsUsed: 2,
        exhausted: true,
        nextRoundAt: '2026-12-26T10:00:00.000Z',
      ),
    );

    await pumpApp(
      tester,
      Scaffold(
        body: BucketSortPlayer(
          payload: _payload(attemptsUsed: 1),
          itemId: 'item-1',
          onCompleted: (_) {},
          onRequestNext: () {},
        ),
      ),
      overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
    );
    await playRound(tester);

    expect(find.byKey(const Key('bucket-sort-out-of-attempts')), findsOneWidget);
    expect(find.byKey(const Key('bucket-sort-try-again')), findsNothing);
    expect(find.byKey(const Key('bucket-sort-continue')), findsNothing);
  });

  testWidgets('opened while out of attempts: the wait message, no buckets', (tester) async {
    await pumpApp(
      tester,
      Scaffold(
        body: BucketSortPlayer(
          payload: _payload(attemptsUsed: 2, exhausted: true, nextRoundAt: '2026-12-26T10:00:00.000Z'),
          itemId: 'item-1',
          onCompleted: (_) {},
          onRequestNext: () {},
        ),
      ),
      overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
    );

    expect(find.byKey(const Key('bucket-sort-locked')), findsOneWidget);
    expect(find.byKey(const Key('bucket-myth')), findsNothing);
    expect(find.byKey(const Key('bucket-sort-gate')), findsNothing);
  });

  testWidgets('no pass mark: Continue as before', (tester) async {
    when(
      () => repository.placeBucketSortItem(itemId: 'item-1', sortItemId: 'i1', bucketId: 'myth'),
    ).thenAnswer(
      (_) async => _result(sortItemId: 'i1', correct: true, placed: 'myth', right: 'myth', placedCount: 1),
    );
    when(
      () => repository.placeBucketSortItem(itemId: 'item-1', sortItemId: 'i2', bucketId: 'myth'),
    ).thenAnswer(
      (_) async => _result(
        sortItemId: 'i2',
        correct: false,
        placed: 'myth',
        right: 'fact',
        placedCount: 2,
        finished: true,
        firstTryPct: 50,
        passed: true,
        attemptsUsed: 1,
      ),
    );

    await pumpApp(
      tester,
      Scaffold(
        body: BucketSortPlayer(
          payload: _payload(passScore: null, maxAttempts: null),
          itemId: 'item-1',
          onCompleted: (_) {},
          onRequestNext: () {},
        ),
      ),
      overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
    );

    expect(find.byKey(const Key('bucket-sort-gate')), findsNothing);
    await playRound(tester);
    expect(find.byKey(const Key('bucket-sort-continue')), findsOneWidget);
    expect(find.byKey(const Key('bucket-sort-verdict')), findsNothing);
    expect(find.byKey(const Key('bucket-sort-try-again')), findsNothing);
  });
}
