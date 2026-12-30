import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:record/record.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:ally_mobile_flutter/core/permissions/permissions_repository.dart';
import 'package:ally_mobile_flutter/core/permissions/user_permissions.dart';
import 'package:ally_mobile_flutter/core/settings/settings_repository.dart';
import 'package:ally_mobile_flutter/core/widgets/toast/toast_controller.dart';
import 'package:ally_mobile_flutter/features/calllog/data/call_log_repository.dart';
import 'package:ally_mobile_flutter/features/calllog/presentation/voice_note_section.dart';

import '../../../support/mock_path_provider.dart';
import '../../../support/mock_record_platform.dart';
import '../../../support/pump_app.dart';

class MockCallLogRepository extends Mock implements CallLogRepository {}

List<Override> _overrides(
  MockCallLogRepository repository, {
  bool isCounselor = true,
  bool voiceEnabled = true,
}) => [
  userPermissionsProvider.overrideWith((ref) async => isCounselor ? [UserPermissions.counselorAccess] : <String>[]),
  scribeVoiceNoteEnabledProvider.overrideWith((ref) async => voiceEnabled),
  callLogRepositoryProvider.overrideWithValue(repository),
];

void main() {
  setUpAll(() {
    registerFallbackValue(const RecordConfig());
    installFakePathProvider();
  });

  late MockCallLogRepository repository;
  late MockRecordPlatform platform;

  setUp(() {
    repository = MockCallLogRepository();
    platform = installMockRecordPlatform();
    when(() => platform.onStateChanged(any())).thenAnswer((_) => const Stream.empty());
  });

  // One comprehensive `testWidgets` with sequential steps — per
  // `pump_app.dart`'s documented translation stall, a second `testWidgets`
  // calling `pumpApp` in this file would leave `localizationControllerProvider`
  // stuck loading. Also deliberately avoids `pumpAndSettle()` from the point
  // recording starts onward: `VoiceNoteRecorder`'s duration ticker and
  // `_VoiceNotePanel`'s generating-message cycler are both real
  // `Timer.periodic`s, and `pumpAndSettle()` repeatedly advances
  // `flutter_test`'s fake clock looking for a quiet frame — which a
  // perpetually-rearming periodic timer never produces, hanging the test
  // (same class of issue documented in
  // `branching_scenario_player_test.dart`'s exhausted-pause test). Bare
  // zero-duration `pump()` calls never advance the fake clock, so the
  // tickers never fire, while still draining the microtask-resolved mocked
  // Futures.
  //
  // A SECOND, distinct translation-stall trap found while writing this test
  // (not the one `pump_app.dart` documents): `VoiceNoteSection.build()` only
  // calls `ref.t()` — and so only *first touches*
  // `localizationControllerProvider` — once `canUseVoice` is true, which
  // itself depends on two other `FutureProvider`s
  // (`userPermissionsProvider`/`scribeVoiceNoteEnabledProvider`) that are
  // still `AsyncLoading` on the very first build. `pumpApp()`'s own
  // `runAsync(...)` call (the one real-zone window that drains
  // `rootBundle.loadString`) has already happened by the time those two
  // providers resolve and the widget rebuilds into the branch that first
  // touches `localizationControllerProvider` — so that provider's real I/O
  // only *starts* after `pumpApp()` returns, inside `pumpAndSettle()`'s
  // fake-async pumping, which never drains real I/O. The fix is the second
  // `runAsync`+`pumpAndSettle` pair right after `pumpApp()` below — it gives
  // that now-freshly-started load a real-zone window of its own. Any other
  // widget gating its *first* `ref.t()`/`ref.tr()` call behind another async
  // provider will hit this same trap.
  testWidgets('record -> pause/resume -> stop -> generate applies values and appends to the saved transcript', (tester) async {
    when(() => platform.hasPermission(any(), request: any(named: 'request'))).thenAnswer((_) async => true);
    when(() => platform.start(any(), any(), path: any(named: 'path'))).thenAnswer((_) async {});
    when(() => platform.pause(any())).thenAnswer((_) async {});
    when(() => platform.resume(any())).thenAnswer((_) async {});
    when(() => platform.stop(any())).thenAnswer((_) async => null);
    when(
      () => repository.generateNoteFromAudio(
        audioFilePath: any(named: 'audioFilePath'),
        fields: any(named: 'fields'),
      ),
    ).thenAnswer(
      (_) async => (
        transcript: 'Client discussed anxiety.',
        values: [(id: 'sessionSummary', value: 'Discussed anxiety')],
      ),
    );
    when(
      () => repository.saveNoteTranscript(
        chatId: any(named: 'chatId'),
        transcript: any(named: 'transcript'),
        durationSeconds: any(named: 'durationSeconds'),
      ),
    ).thenAnswer((_) async {});

    Map<String, dynamic>? appliedValues;
    var transcriptSavedCalls = 0;
    await pumpApp(
      tester,
      Scaffold(
        body: VoiceNoteSection(
          chatId: 42,
          // S44: a note that already has a saved dictation.
          existingTranscript: 'Earlier dictation.',
          onValuesApplied: (updates) async {
            appliedValues = updates;
          },
          onTranscriptSaved: () => transcriptSavedCalls++,
        ),
      ),
      overrides: _overrides(repository),
    );
    // See the comment above — drains the localization load that only
    // started once the gating providers resolved.
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
    await tester.pumpAndSettle();

    // 1. Idle: the record CTA is offered.
    expect(find.byKey(const Key('voice-note-record-cta')), findsOneWidget);

    // 2. Tap -> opens the panel and starts recording immediately.
    await tester.tap(find.byKey(const Key('voice-note-record-cta')));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const Key('voice-note-recording')), findsOneWidget);
    expect(find.byKey(const Key('voice-note-pause')), findsOneWidget);
    verify(() => platform.start(any(), any(), path: any(named: 'path'))).called(1);

    // 3. Pause -> Resume.
    await tester.tap(find.byKey(const Key('voice-note-pause')));
    await tester.pump();
    expect(find.byKey(const Key('voice-note-resume')), findsOneWidget);

    await tester.tap(find.byKey(const Key('voice-note-resume')));
    await tester.pump();
    expect(find.byKey(const Key('voice-note-pause')), findsOneWidget);

    // 4. Stop -> the "ready" panel (discard/generate).
    await tester.tap(find.byKey(const Key('voice-note-stop')));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const Key('voice-note-ready')), findsOneWidget);
    expect(find.byKey(const Key('voice-note-generate')), findsOneWidget);

    // 5. Generate -> applies the extracted values, saves the transcript, and
    // closes the panel back to the idle CTA.
    await tester.tap(find.byKey(const Key('voice-note-generate')));
    await tester.pump();
    expect(find.byKey(const Key('voice-note-generating')), findsOneWidget);
    await tester.pump();
    await tester.pump();

    expect(appliedValues, {'sessionSummary': 'Discussed anxiety'});
    verify(
      // RN `transcriptRef`: seeded from the saved transcript, then appended.
      () => repository.saveNoteTranscript(
        chatId: 42,
        transcript: 'Earlier dictation.\nClient discussed anxiety.',
        durationSeconds: any(named: 'durationSeconds'),
      ),
    ).called(1);
    // The caller's Transcript tab has its own provider that nothing else in
    // this flow refreshes — without this callback firing, a saved dictation
    // transcript stayed invisible until the app itself was restarted.
    expect(transcriptSavedCalls, 1);

    // `VoiceNoteRecorder.reset()` (called once generation succeeds) does
    // real `dart:io` file-existence/delete calls on the fake temp path —
    // genuine I/O, same class of real-zone requirement as
    // `rootBundle.loadString` above, which plain `pump()` can't drain inside
    // `testWidgets`'s fake-async zone.
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
    await tester.pump();

    expect(find.byKey(const Key('voice-note-record-cta')), findsOneWidget);
  });

  // `pumpApp`'s documented translation stall (see the comment above) rules
  // out a second `pumpApp` call anywhere else in this file — these
  // independent-state scenarios instead use a bare `pumpWidget` (no
  // `pumpApp`, no `runAsync`), matching `bucket_sort_player_test.dart`'s
  // established pattern for the same constraint. Both scenarios below only
  // assert on widget *presence*, not translated copy, so the fallback-to-
  // raw-i18n-key behavior doesn't matter here.
  Future<void> pumpBare(WidgetTester tester, Widget child, List<Override> overrides) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(
      ProviderScope(overrides: overrides, child: MaterialApp(home: Scaffold(body: child))),
    );
  }

  testWidgets('offers nothing when the tenant has not enabled voice notes', (tester) async {
    await pumpBare(
      tester,
      VoiceNoteSection(chatId: 1, onValuesApplied: (_) async {}),
      _overrides(repository, voiceEnabled: false),
    );
    await tester.pump();
    await tester.pump();

    expect(find.byKey(const Key('voice-note-record-cta')), findsNothing);
  });

  testWidgets('a mic-permission denial closes the panel and resets to the idle CTA', (tester) async {
    when(() => platform.hasPermission(any(), request: any(named: 'request'))).thenAnswer((_) async => false);

    await pumpBare(
      tester,
      VoiceNoteSection(chatId: 2, onValuesApplied: (_) async {}),
      _overrides(repository),
    );
    await tester.pump();
    await tester.pump();

    await tester.tap(find.byKey(const Key('voice-note-record-cta')));
    await tester.pump();
    await tester.pump();

    expect(find.byKey(const Key('voice-note-recording')), findsNothing);
    expect(find.byKey(const Key('voice-note-record-cta')), findsOneWidget);
  });

  group('Generate fails', () {
    late int savedCalls;

    /// Records, stops and taps Generate, which fails with [body].
    Future<void> generateFailing(WidgetTester tester, Map<String, dynamic> body, {bool saveFails = false}) async {
      savedCalls = 0;
      // Raw keys are far longer than the real labels; give them room.
      tester.view.physicalSize = const Size(1600, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      when(() => platform.hasPermission(any(), request: any(named: 'request'))).thenAnswer((_) async => true);
      when(() => platform.start(any(), any(), path: any(named: 'path'))).thenAnswer((_) async {});
      when(() => platform.stop(any())).thenAnswer((_) async => null);
      final request = RequestOptions(path: '/chats/note/generate-from-audio');
      when(
        () => repository.generateNoteFromAudio(audioFilePath: any(named: 'audioFilePath'), fields: any(named: 'fields')),
      ).thenAnswer(
        (_) async => throw DioException(
          requestOptions: request,
          response: Response<dynamic>(requestOptions: request, statusCode: body['statusCode'] as int, data: body),
        ),
      );
      when(
        () => repository.saveNoteTranscript(
          chatId: any(named: 'chatId'),
          transcript: any(named: 'transcript'),
          durationSeconds: any(named: 'durationSeconds'),
        ),
      ).thenAnswer((_) async {
        if (saveFails) throw DioException(requestOptions: request);
      });
      await pumpBare(
        tester,
        VoiceNoteSection(
          chatId: 42,
          existingTranscript: 'Earlier dictation.',
          onValuesApplied: (_) async {},
          onTranscriptSaved: () => savedCalls++,
        ),
        _overrides(repository),
      );
      await tester.pump();
      await tester.pump();
      for (final key in ['voice-note-record-cta', 'voice-note-stop', 'voice-note-generate']) {
        await tester.tap(find.byKey(Key(key)));
        await tester.pump();
        await tester.pump();
      }
      // `reset()` deletes the recording with real file I/O.
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump();
    }

    // No ToastHost here: stand in for it, so toasts are recorded. Text shows
    // as its raw key, translations being unloaded (see `pumpBare`).
    setUp(toastController.attachHost);
    tearDown(toastController.detachHost);
    String? toastText() => toastController.current?.message;

    const extractionFailed = {
      'statusCode': 500,
      'message': 'x',
      'errorCode': 'VOICE_NOTE_EXTRACTION_FAILED',
      'transcript': ' Client discussed anxiety. ',
    };

    testWidgets('filling the fields: the dictated words are kept on the note', (tester) async {
      await generateFailing(tester, extractionFailed);

      verify(
        () => repository.saveNoteTranscript(
          chatId: 42,
          transcript: 'Earlier dictation.\nClient discussed anxiety.',
          durationSeconds: any(named: 'durationSeconds'),
        ),
      ).called(1);
      expect(savedCalls, 1);
      expect(toastText(), 'calls.createNote.voice.extractionFailed');
      expect(find.byKey(const Key('voice-note-record-cta')), findsOneWidget);
    });

    testWidgets('filling the fields and saving the words: the recording stays, to retry', (tester) async {
      await generateFailing(tester, extractionFailed, saveFails: true);

      expect(savedCalls, 0);
      expect(toastText(), 'calls.createNote.voice.generateError');
      expect(find.byKey(const Key('voice-note-generate')), findsOneWidget);
    });

    testWidgets('voice notes switched off: says so instead of "try again"', (tester) async {
      await generateFailing(tester, {'statusCode': 403, 'message': 'x', 'errorCode': 'FEATURE_NOT_ENABLED'});

      expect(toastText(), 'calls.createNote.voice.notEnabled');
      expect(find.byKey(const Key('voice-note-generate')), findsOneWidget);
    });
  });
}
