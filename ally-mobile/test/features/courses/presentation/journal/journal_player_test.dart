import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/features/courses/presentation/course_button.dart';
import 'package:ally_mobile_flutter/features/courses/data/course_models.dart';
import 'package:ally_mobile_flutter/features/courses/data/courses_repository.dart';
import 'package:ally_mobile_flutter/features/courses/data/start_item_payload.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/journal/journal_player.dart';
import 'package:ally_mobile_flutter/features/calllog/presentation/voice_note_recorder.dart';
import 'package:record/record.dart';

import '../../../../support/pump_app.dart';

class MockCoursesRepository extends Mock implements CoursesRepository {}

class _MockAudioRecorder extends Mock implements AudioRecorder {}

/// OPP-0628: stands in for the microphone; the test drives its state.
class _FakeRecorder extends VoiceNoteRecorder {
  _FakeRecorder() : super(recorder: _audio());

  static AudioRecorder _audio() {
    final audio = _MockAudioRecorder();
    when(audio.dispose).thenAnswer((_) async {});
    return audio;
  }
  int starts = 0;
  int resets = 0;

  @override
  Future<void> start() async {
    starts++;
    status = VoiceRecorderStatus.recording;
    durationMs = 0;
    notifyListeners();
  }

  @override
  Future<void> stop() async {
    durationMs = 4000;
    filePath = '/tmp/journal-test.wav';
    status = VoiceRecorderStatus.stopped;
    notifyListeners();
  }

  @override
  Future<void> reset() async {
    resets++;
    status = VoiceRecorderStatus.idle;
    filePath = null;
    durationMs = 0;
  }

}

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

  final prompts = [
    JournalPrompt(
      id: 'p1',
      prompt: 'What went well today?',
      required: true,
      placeholder: null,
    ),
    JournalPrompt(
      id: 'p2',
      prompt: 'Anything optional?',
      required: false,
      placeholder: null,
    ),
  ];

  testWidgets('renders one card per prompt', (tester) async {
    await pump(
      tester,
      JournalPlayer(
        payload: _payload(prompts: prompts),
        itemId: 'item1',
        alreadyCompleted: false,
        onCompleted: (_) {},
      ),
    );

    // Prompt text renders via a bare `RichText` (not `Text`/`Text.rich`), so
    // `find.text()` needs `findRichText: true` to see it at all. The
    // required prompt also appends a "(Required)" marker as a second
    // `TextSpan` in the same run, so its plain text is the prompt plus that
    // suffix rather than an exact match.
    expect(
      find.textContaining('What went well today?', findRichText: true),
      findsOneWidget,
    );
    expect(find.text('Anything optional?', findRichText: true), findsOneWidget);
    expect(find.byType(TextField), findsNWidgets(2));
  });

  testWidgets('submit is disabled until every required prompt has text', (
    tester,
  ) async {
    await pump(
      tester,
      JournalPlayer(
        payload: _payload(prompts: prompts),
        itemId: 'item1',
        alreadyCompleted: false,
        onCompleted: (_) {},
      ),
    );

    CourseButton submitButton() =>
        tester.widget<CourseButton>(find.byKey(const Key('journal-submit')));

    // Only the required prompt is missing text — Submit stays disabled.
    expect(submitButton().isDisabled, isTrue);

    await tester.enterText(find.byType(TextField).first, 'Learned a lot');
    await tester.pump();

    expect(submitButton().isDisabled, isFalse);
  });

  testWidgets('debounced autosave persists the draft after the delay', (
    tester,
  ) async {
    await pump(
      tester,
      JournalPlayer(
        payload: _payload(prompts: prompts),
        itemId: 'item1',
        alreadyCompleted: false,
        onCompleted: (_) {},
      ),
    );

    await tester.enterText(find.byType(TextField).first, 'Learned a lot');
    await tester.pump();

    verifyNever(
      () => repository.saveJournalDraft(
        itemId: any(named: 'itemId'),
        responses: any(named: 'responses'),
      ),
    );

    // The debounce delay is 1 second (`_autosaveDelay` in journal_player.dart).
    await tester.pump(const Duration(seconds: 1));

    verify(
      () => repository.saveJournalDraft(
        itemId: 'item1',
        responses: any(named: 'responses'),
      ),
    ).called(1);
  });

  testWidgets(
    'submit persists the draft, submits, and shows the submitted state',
    (tester) async {
      var completedCalled = false;
      await pump(
        tester,
        JournalPlayer(
          payload: _payload(prompts: prompts),
          itemId: 'item1',
          alreadyCompleted: false,
          onCompleted: (_) => completedCalled = true,
        ),
      );

      await tester.enterText(find.byType(TextField).first, 'Learned a lot');
      await tester.pump();

      await tester.tap(find.byKey(const Key('journal-submit')));
      await tester.pumpAndSettle();

      verify(() => repository.submitJournal('item1')).called(1);
      expect(completedCalled, isTrue);
      // Submitted state: no Submit button, fields disabled.
      expect(find.byType(CourseButton), findsNothing);
      final field = tester.widget<TextField>(find.byType(TextField).first);
      expect(field.enabled, isFalse);
    },
  );

  testWidgets(
    'already-completed initial state disables fields and hides Submit',
    (tester) async {
      await pump(
        tester,
        JournalPlayer(
          payload: _payload(
            prompts: prompts,
            saved: [
              JournalSavedResponse(
                promptId: 'p1',
                response: 'Already answered',
              ),
            ],
          ),
          itemId: 'item1',
          alreadyCompleted: true,
          onCompleted: (_) {},
        ),
      );

      expect(find.byType(CourseButton), findsNothing);
      final field = tester.widget<TextField>(find.byType(TextField).first);
      expect(field.enabled, isFalse);
      expect(field.controller?.text, 'Already answered');
    },
  );

  testWidgets('speaking an answer adds the words after what was typed (OPP-0628)', (tester) async {
    when(
      () => repository.dictateJournal(
        itemId: any(named: 'itemId'),
        audioFilePath: any(named: 'audioFilePath'),
        durationMs: any(named: 'durationMs'),
      ),
    ).thenAnswer((_) async => 'I stayed calm.');
    final recorder = _FakeRecorder();
    await pump(
      tester,
      JournalPlayer(
        payload: _payload(prompts: prompts),
        itemId: 'item1',
        alreadyCompleted: false,
        onCompleted: (_) {},
        recorderFactory: () => recorder,
      ),
    );
    await tester.enterText(find.byKey(const Key('journal-response-p1')), 'At first');
    await tester.tap(find.byKey(const Key('journal-voice-start-p1')));
    await tester.pump();
    expect(recorder.starts, 1);
    expect(find.byKey(const Key('journal-voice-stop-p1')), findsOneWidget);

    await tester.tap(find.byKey(const Key('journal-voice-stop-p1')));
    await tester.pumpAndSettle(const Duration(seconds: 2));

    final field = tester.widget<TextField>(find.byKey(const Key('journal-response-p1')));
    expect(field.controller?.text, 'At first I stayed calm.');
    verify(
      () => repository.dictateJournal(itemId: 'item1', audioFilePath: '/tmp/journal-test.wav', durationMs: 4000),
    ).called(1);
    expect(recorder.resets, greaterThanOrEqualTo(1));
    expect(find.byKey(const Key('journal-voice-start-p1')), findsOneWidget);
  });

  testWidgets('a submitted journal offers no mic', (tester) async {
    await pump(
      tester,
      JournalPlayer(
        payload: _payload(
          prompts: prompts,
          saved: [JournalSavedResponse(promptId: 'p1', response: 'Done')],
        ),
        itemId: 'item1',
        alreadyCompleted: true,
        onCompleted: (_) {},
      ),
    );
    expect(find.byKey(const Key('journal-voice-start-p1')), findsNothing);
  });
}
