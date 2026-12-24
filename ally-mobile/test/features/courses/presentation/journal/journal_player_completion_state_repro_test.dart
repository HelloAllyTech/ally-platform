import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/features/courses/presentation/course_button.dart';
import 'package:ally_mobile_flutter/features/courses/data/course_models.dart';
import 'package:ally_mobile_flutter/features/courses/data/courses_repository.dart';
import 'package:ally_mobile_flutter/features/courses/data/start_item_payload.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/journal/journal_player.dart';

import '../../../../support/pump_app.dart';

class MockCoursesRepository extends Mock implements CoursesRepository {}

StartItemPayload _payload({
  required List<JournalPrompt> prompts,
  List<JournalSavedResponse> saved = const [],
}) => StartItemPayload(
  trackItemProgressId: 'p1',
  type: 'JOURNAL',
  journalPrompts: prompts,
  journalSavedResponses: saved,
);

void main() {
  late MockCoursesRepository repository;

  setUp(() {
    repository = MockCoursesRepository();
    when(
      () => repository.saveJournalDraft(
        itemId: any(named: 'itemId'),
        responses: any(named: 'responses'),
      ),
    ).thenAnswer((_) async {});
    when(() => repository.submitJournal(any())).thenAnswer(
      (_) async => TrackItemCompletionResult(
        completed: true,
        sectionCompleted: false,
        trackCompleted: false,
      ),
    );
  });

  Future<void> pump(WidgetTester tester, Widget child) async {
    await pumpApp(
      tester,
      Scaffold(body: child),
      overrides: [coursesRepositoryProvider.overrideWithValue(repository)],
    );
  }

  testWidgets('generic completion without saved journal responses still starts editable', (tester) async {
    await pump(
      tester,
      JournalPlayer(
        payload: _payload(
          prompts: [
            JournalPrompt(
              id: 'p1',
              prompt: 'What went well today?',
              required: true,
              placeholder: null,
            ),
          ],
          saved: const [],
        ),
        itemId: 'item1',
        alreadyCompleted: true,
        onCompleted: (_) {},
      ),
    );

    expect(find.text('Saved'), findsOneWidget);
    expect(find.byType(CourseButton), findsOneWidget);
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.enabled, isTrue);
    expect(field.controller?.text, '');
  });
}
