import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/features/courses/data/course_models.dart';
import 'package:ally_mobile_flutter/features/simulations/data/learner_debrief_repository.dart';
import 'package:ally_mobile_flutter/features/reviews/data/review_models.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulation_models.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulation_transcript_repository.dart';
import 'package:ally_mobile_flutter/features/simulations/presentation/simulation_feedback_screen.dart';

import 'feedback_test_harness.dart';

const _note = '''Hi there, good effort today.

## [what_worked]
You **named the feeling** early [[msg:42]].

## [try_next]
Slow down before advising.

## [closing]
Reply and we'll talk it through.''';

void main() {
  setUpAll(registerFeedbackFallbacks);

  late FeedbackHarness h;
  setUp(() => h = FeedbackHarness());

  Future<void> closePopup(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('feedback-popup-backdrop')), warnIfMissed: false);
    await tester.pumpAndSettle();
  }

  group('header', () {
    testWidgets('a fresh session reads "Simulation End" with a Share switch and rating stars', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 3));
      await h.pump(tester);

      final title = tester.widget<Text>(find.byKey(const Key('simulation-feedback-title')));
      expect(title.textSpan!.toPlainText(), 'Simulation End');
      expect(find.text('Share'), findsOneWidget);
      expect(find.byKey(const Key('simulation-feedback-share-switch')), findsOneWidget);
      expect(find.byKey(const Key('session-rating-star-5')), findsOneWidget);
    });

    testWidgets('from Logs it reads "Simulation Summary"', (tester) async {
      h.stubSummary(summaryJson(note: _note));
      await h.pump(tester, fromLogs: true);

      final title = tester.widget<Text>(find.byKey(const Key('simulation-feedback-title')));
      expect(title.textSpan!.toPlainText(), 'Simulation Summary');
    });

    testWidgets('without the scenario-messages permission: no title and no tabs', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester, permissions: const []);

      expect(find.byKey(const Key('simulation-feedback-title')), findsNothing);
      expect(find.text('Debrief'), findsNothing);
    });
  });

  group('tabs', () {
    testWidgets('Debrief and Transcript by default, opening on Debrief', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester);

      expect(find.text('Debrief'), findsOneWidget);
      expect(find.text('Transcript'), findsOneWidget);
      expect(find.byKey(const Key('supervisor-note')), findsOneWidget);
    });

    testWidgets('a short session only gets Session Review with the ended-too-soon notice', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, callDuration: 20));
      await h.pump(tester);

      expect(find.text('Session Review'), findsOneWidget);
      expect(find.text('Debrief'), findsNothing);
      expect(find.text('Session ended too soon'), findsOneWidget);
      // RN hides the share switch for short sessions.
      expect(find.byKey(const Key('simulation-feedback-share-switch')), findsNothing);
    });

    testWidgets('the short-session help icon opens RN\'s SimulationDetailsModal (read-only)', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, callDuration: 20));
      await h.pump(tester);

      await tester.tap(find.byKey(const Key('short-session-help')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('simulation-info-modal')), findsOneWidget);
      expect(find.text('Simulation Details'), findsOneWidget);
      expect(find.text('Supporting a grieving parent'), findsNWidgets(2));
      await tester.tap(find.byKey(const Key('simulation-info-modal-close')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('simulation-info-modal')), findsNothing);
    });

    testWidgets('feedbackTabs.transcript off: only Debrief, and moment anchors become plain prose', (tester) async {
      h.stubSummary(
        summaryJson(note: _note, hasFeedback: true, feedbackTabs: {'debrief': true, 'transcript': false}),
      );
      await h.pump(tester);

      expect(find.text('Debrief'), findsOneWidget);
      expect(find.text('Transcript'), findsNothing);
      expect(find.byKey(const ValueKey('debrief-moment-42')), findsNothing);
    });

    testWidgets('both feedback tabs off: no tabs at all', (tester) async {
      h.stubSummary(
        summaryJson(note: _note, hasFeedback: true, feedbackTabs: {'debrief': false, 'transcript': false}),
      );
      await h.pump(tester);

      expect(find.text('Debrief'), findsNothing);
      expect(find.text('Transcript'), findsNothing);
    });
  });

  group('debrief', () {
    testWidgets('an old session\'s note shows read-only: sections, no composer, no reply prompt, no closing', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester);

      expect(find.text('WHAT WORKED'), findsOneWidget);
      expect(find.text('TRY THIS NEXT'), findsOneWidget);
      expect(find.text('from Ally'), findsOneWidget);
      expect(find.text('AI-GENERATED'), findsOneWidget);
      expect(find.byKey(const ValueKey('debrief-moment-42')), findsOneWidget);
      expect(find.byKey(const Key('ask-ai-input')), findsNothing);
      expect(find.text('Have a question about any of this? Reply below.'), findsNothing);
      expect(find.textContaining("Reply and we'll talk"), findsNothing);
      expect(find.byKey(const Key('debrief-unavailable')), findsNothing);
    });

    testWidgets('no old note: one calm static message, no waiting, no skeleton', (tester) async {
      h.stubSummary(summaryJson(hasFeedback: true));
      await h.pump(tester);

      expect(find.text("Your debrief isn't available for this session."), findsOneWidget);
      expect(find.byKey(const Key('debrief-unavailable')), findsOneWidget);
      expect(find.byKey(const Key('debrief-note-skeleton')), findsNothing);
      expect(find.textContaining('Ally is writing your debrief'), findsNothing);
      expect(find.byKey(const Key('ask-ai-input')), findsNothing);
    });

    testWidgets('a stored generation error is not shown: same static message', (tester) async {
      h.stubSummary(summaryJson(hasFeedback: true, errorMessage: 'Generation failed'));
      await h.pump(tester);

      expect(find.text('Generation failed'), findsNothing);
      expect(find.text("Your debrief isn't available for this session."), findsOneWidget);
    });

    testWidgets('from Logs it is read-only: no composer, no closing, no history load', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester, fromLogs: true);

      expect(find.byKey(const Key('ask-ai-input')), findsNothing);
      expect(find.textContaining("Reply and we'll talk"), findsNothing);
      verifyNever(() => h.chatApi.getHistory(any()));
    });

    testWidgets('a "See this moment" chip switches to the Transcript tab and outlines that row', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      when(
        () => h.transcript.getMessages(scenarioSessionId: 'session-1', offset: 0, languageCode: any(named: 'languageCode')),
      ).thenAnswer(
        (_) async => (
          messages: [
            SimulationTranscriptMessage.fromJson({'id': 41, 'senderId': -1, 'content': 'Hello', 'startSeconds': 3}),
            SimulationTranscriptMessage.fromJson({'id': 42, 'senderId': 7, 'content': 'That sounds hard', 'startSeconds': 65}),
          ],
          count: 2,
        ),
      );
      await h.pump(tester);

      await tester.tap(find.byKey(const ValueKey('debrief-moment-42')));
      await tester.pumpAndSettle();

      expect(find.text('That sounds hard'), findsOneWidget);
      expect(find.text('Asha (AI client)'), findsOneWidget);
      expect(find.text('01:05 '), findsOneWidget);
      final focused = tester.widget<Container>(
        find.ancestor(of: find.text('That sounds hard'), matching: find.byType(Container)).first,
      );
      expect((focused.decoration! as BoxDecoration).border!.top.width, 2);

      // The highlight expires after 2.5s.
      await tester.pump(const Duration(milliseconds: 2600));
      final after = tester.widget<Container>(
        find.ancestor(of: find.text('That sounds hard'), matching: find.byType(Container)).first,
      );
      expect((after.decoration! as BoxDecoration).border!.top.width, 0.5);
    });

  });

  group('rating', () {
    testWidgets('a fresh unrated session opens the rating popup straight away', (tester) async {
      h.stubSummary(summaryJson(note: _note));
      await h.pump(tester);

      expect(find.byKey(const Key('feedback-popup')), findsOneWidget);
      expect(find.text('How was your experience?'), findsOneWidget);
    });

    testWidgets('never auto-opens from Logs', (tester) async {
      h.stubSummary(summaryJson(note: _note));
      await h.pump(tester, fromLogs: true);

      expect(find.byKey(const Key('feedback-popup')), findsNothing);
    });

    testWidgets('submitting sends rating, tags and comment, then toasts', (tester) async {
      h.stubSummary(summaryJson(note: _note));
      await h.pump(tester);

      await tester.tap(find.byKey(const ValueKey('feedback-popup-star-4')));
      await tester.pumpAndSettle();
      expect(find.text('Good quality - Above expectations'), findsOneWidget);
      await tester.enterText(find.byKey(const Key('feedback-popup-comment')), 'Useful');
      await tester.tap(find.byKey(const Key('feedback-popup-submit')));
      await tester.pumpAndSettle();

      verify(
        () => h.simulations.addSimulationFeedback(
          scenarioSessionId: 'session-1',
          rating: 4,
          comment: 'Useful',
          tags: <String>[],
        ),
      ).called(1);
      expect(find.byKey(const Key('feedback-popup')), findsNothing);
      expect(find.text('Feedback submitted successfully'), findsOneWidget);
    });

    testWidgets('tapping a header star opens the popup at that rating', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester);

      await tester.tap(find.byKey(const ValueKey('session-rating-star-2')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('feedback-popup')), findsOneWidget);
      expect(find.text('Below expectations - Could be much better'), findsOneWidget);
    });

    testWidgets('leaving unrated asks again; dismissing that leaves to Learn', (tester) async {
      h.stubSummary(summaryJson(note: _note));
      await h.pump(tester);
      await closePopup(tester);
      expect(find.byKey(const Key('feedback-popup')), findsNothing);

      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('feedback-popup')), findsOneWidget);

      await closePopup(tester);
      expect(find.text('HOME'), findsOneWidget);
    });

    testWidgets('a path session goes back to the path details (RN reset)', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      final router = await h.pump(tester, pathId: 'p1');

      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.text('PATH_DETAILS:p1'), findsOneWidget);
      // The shell sits underneath, as RN's details back goes to Learn.
      router.pop();
      await tester.pumpAndSettle();
      expect(find.text('HOME'), findsOneWidget);
    });

    testWidgets('a case session reviewed from its details goes back to the case', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      await h.pump(tester, fromLogs: true, caseId: 'c1');

      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.text('CASE_DETAILS:c1'), findsOneWidget);
    });

    testWidgets('a plain rated session: no iOS swipe-back (RN gestureEnabled:false); Android back goes to Learn',
        (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      await h.pump(tester);

      final route = ModalRoute.of(tester.element(find.byType(SimulationFeedbackScreen)))!;
      expect(route.popGestureEnabled, isFalse);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('HOME'), findsOneWidget);
    });

    testWidgets('an already-rated session leaves without asking', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      await h.pump(tester);

      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.text('HOME'), findsOneWidget);
    });
  });

  group('share switch', () {
    testWidgets('on with no review yet opens Share for review with the session context', (tester) async {
      final json = summaryJson(note: _note, hasFeedback: true);
      (json['scenario'] as Map<String, dynamic>)
        ..['coverImageUrl'] = 'https://x/cover.png'
        ..['description'] = 'A parent lost a child';
      h.stubSummary(json);
      await h.pump(tester);

      await tester.tap(find.byKey(const Key('simulation-feedback-share-switch')));
      await tester.pumpAndSettle();

      // RN scenarioData carries the cover and description too.
      expect(
        find.text('SHARE:null:300:Supporting a grieving parent:https://x/cover.png:A parent lost a child'),
        findsOneWidget,
      );
    });

    testWidgets('off on an older shared review makes it private', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, reviewId: 'rev-1', reviewStatus: 'IN_REVIEW'));
      h.stubReview();
      when(
        () => h.reviews.updateReviewStatus(reviewId: 'rev-1', status: 'HIDDEN'),
      ).thenAnswer((_) async {});
      await h.pump(tester);

      await tester.tap(find.byKey(const Key('simulation-feedback-share-switch')));
      await tester.pumpAndSettle();

      verify(() => h.reviews.updateReviewStatus(reviewId: 'rev-1', status: 'HIDDEN')).called(1);
      expect(find.text('Privacy setting updated'), findsOneWidget);
    });
  });

  group('event checklist', () {
    testWidgets('CHECKLIST roleplays show which events happened', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, experienceMode: 'CHECKLIST'));
      when(() => h.simulations.getEventChecklist('session-1')).thenAnswer(
        (_) async => [
          EventChecklistItem(id: 'a', name: 'Introduced self', hasOccurred: true),
          EventChecklistItem(id: 'b', name: 'Asked about safety', hasOccurred: false),
        ],
      );
      await h.pump(tester);

      expect(find.text('Evaluation Checklist'), findsOneWidget);
      expect(find.text('Introduced self'), findsOneWidget);
      expect(find.text('Asked about safety'), findsOneWidget);
    });

    testWidgets('other modes never fetch it', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester);

      verifyNever(() => h.simulations.getEventChecklist(any()));
    });
  });

  group('floating buttons (off the Debrief tab)', () {
    Future<void> toTranscript(WidgetTester tester) async {
      await tester.tap(find.text('Transcript'));
      await tester.pumpAndSettle();
    }

    testWidgets('a shared review: the review button shows on Transcript but not Debrief', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, reviewId: 'rev-1', reviewStatus: 'IN_REVIEW'));
      h.stubReview();
      await h.pump(tester);

      expect(find.byKey(const Key('simulation-feedback-view-review')), findsNothing);
      verifyNever(() => h.reviews.getThreads(any(), limit: any(named: 'limit')));
      await toTranscript(tester);
      expect(find.byKey(const Key('simulation-feedback-view-review')), findsOneWidget);

      await tester.tap(find.byKey(const Key('simulation-feedback-view-review')));
      await tester.pumpAndSettle();
      expect(find.text('REVIEW_DETAILS:rev-1:ReviewType.simulation'), findsOneWidget);
    });

    testWidgets('a private review with nothing on it stays hidden', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, reviewId: 'rev-1', reviewStatus: 'HIDDEN'));
      h.stubReview(status: 'HIDDEN');
      await h.pump(tester);
      await toTranscript(tester);

      expect(find.byKey(const Key('simulation-feedback-view-review')), findsNothing);
      verify(() => h.reviews.getThreads('rev-1', limit: 1)).called(1);
    });

    testWidgets('a private review with a thread or reaction shows it', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, reviewId: 'rev-1', reviewStatus: 'HIDDEN'));
      h.stubReview(status: 'HIDDEN');
      when(() => h.reviews.getThreads('rev-1', limit: 1)).thenAnswer(
        (_) async => (
          threads: [
            ReviewThread.fromJson({
              'id': 'thread-1',
              'commentCount': 1,
              'createdBy': {'id': 1, 'name': 'A'},
            }),
          ],
          count: 1,
        ),
      );
      await h.pump(tester);
      await toTranscript(tester);

      expect(find.byKey(const Key('simulation-feedback-view-review')), findsOneWidget);
      verifyNever(() => h.reactions.getReactionsCount(any()));
    });

    testWidgets('a private review with only a reaction shows it', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, reviewId: 'rev-1', reviewStatus: 'HIDDEN'));
      h.stubReview(status: 'HIDDEN');
      when(() => h.reactions.getReactionsCount('rev-1')).thenAnswer((_) async => {'👍': 1});
      await h.pump(tester);
      await toTranscript(tester);

      expect(find.byKey(const Key('simulation-feedback-view-review')), findsOneWidget);
    });

    testWidgets('Try another simulation shows off Debrief and reopens the rating popup (RN handleSubmit)', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester);

      expect(find.byKey(const Key('simulation-feedback-try-another')), findsNothing);
      await toTranscript(tester);
      expect(find.text('Try another simulation'), findsOneWidget);
      expect(find.byKey(const Key('feedback-popup')), findsNothing);
      await tester.tap(find.byKey(const Key('simulation-feedback-try-another')));
      await tester.pumpAndSettle();
      expect(find.text('SIMULATIONS_LIST'), findsNothing);
      expect(find.byKey(const Key('feedback-popup')), findsOneWidget);
    });

    testWidgets('returning from Review details restarts the poll (RN useFocusEffect)', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, reviewId: 'rev-1'));
      h.stubReview();
      final router = await h.pump(tester);
      await toTranscript(tester);
      clearInteractions(h.simulations);

      router.push('/reviews/rev-1');
      await tester.pumpAndSettle();
      verifyNever(() => h.simulations.getSimulationDetails('session-1'));
      router.pop();
      await tester.pumpAndSettle();
      verify(() => h.simulations.getSimulationDetails('session-1')).called(1);
    });

    testWidgets('no Try another for a path or case session', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester, pathId: 'p1');
      await toTranscript(tester);

      expect(find.byKey(const Key('simulation-feedback-try-another')), findsNothing);
    });

    testWidgets('no Try another from Logs', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true));
      await h.pump(tester, fromLogs: true);
      await toTranscript(tester);

      expect(find.byKey(const Key('simulation-feedback-try-another')), findsNothing);
    });
  });

  group('polling', () {
    testWidgets('a loaded session is not polled again for an old note', (tester) async {
      var calls = 0;
      when(() => h.simulations.getSimulationDetails('session-1')).thenAnswer((_) async {
        calls++;
        return SimulationSummary.fromJson(summaryJson(hasFeedback: true));
      });
      await h.pump(tester);
      expect(calls, 1);

      await tester.pump(const Duration(seconds: 10));
      expect(calls, 1);
      expect(find.byKey(const Key('debrief-unavailable')), findsOneWidget);
    });
  });

  group('inside a course', () {
    void stubNext({String? itemId, bool completed = false}) {
      when(() => h.courses.getNextTrackItem('t1')).thenAnswer(
        (_) async => GetNextTrackItemResponse(
          trackCompleted: completed,
          nextItem: itemId == null
              ? null
              : NextTrackItem.fromJson({
                  'id': itemId,
                  'type': 'VIDEO',
                  'title': 'Next up',
                  'sectionId': 's1',
                  'sectionTitle': 'Section one',
                }),
        ),
      );
    }

    testWidgets('back returns to the course, with Learn underneath', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      final router = await h.pump(tester, trackId: 't1', trackItemId: 'item-1');

      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.text('COURSE:t1'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();
      expect(find.text('HOME'), findsOneWidget);
    });

    testWidgets('names the course and offers Continue the course; no Try another', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      await h.pump(tester, trackId: 't1');

      expect(find.text('Listening skills'), findsOneWidget);
      expect(find.text('Continue the course'), findsOneWidget);
      await tester.tap(find.text('Transcript'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('simulation-feedback-try-another')), findsNothing);

      // The course name goes back to the course.
      await tester.tap(find.byKey(const Key('simulation-feedback-course-name')));
      await tester.pumpAndSettle();
      expect(find.text('COURSE:t1'), findsOneWidget);
    });

    testWidgets('Continue the course opens the next item over the course', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      stubNext(itemId: 'item-2');
      final router = await h.pump(tester, trackId: 't1', trackItemId: 'item-1');

      await tester.tap(find.byKey(const Key('simulation-feedback-continue-course')));
      await tester.pumpAndSettle();
      expect(find.text('COURSE_ITEM:t1:item-2'), findsOneWidget);
      router.pop();
      await tester.pumpAndSettle();
      expect(find.text('COURSE:t1'), findsOneWidget);
    });

    testWidgets('a completed course (or a failed lookup) continues to the course itself', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      stubNext(completed: true);
      await h.pump(tester, trackId: 't1');
      await tester.tap(find.byKey(const Key('simulation-feedback-continue-course')));
      await tester.pumpAndSettle();
      expect(find.text('COURSE:t1'), findsOneWidget);
    });

    testWidgets('unrated: Continue asks for a rating first, then continues', (tester) async {
      h.stubSummary(summaryJson(note: _note));
      stubNext(itemId: 'item-2');
      await h.pump(tester, trackId: 't1');
      await closePopup(tester); // the auto-opened one

      await tester.tap(find.byKey(const Key('simulation-feedback-continue-course')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('feedback-popup')), findsOneWidget);
      await closePopup(tester);
      expect(find.text('COURSE_ITEM:t1:item-2'), findsOneWidget);
    });

    testWidgets('Debrief tab switched off: no Debrief tab, the transcript shows, back returns to the course',
        (tester) async {
      h.stubSummary(
        summaryJson(note: _note, hasFeedback: true, rating: 5, feedbackTabs: {'debrief': false, 'transcript': true}),
      );
      when(() => h.learnerDebrief.getDebrief(any()))
          .thenAnswer((_) async => const LearnerDebriefView(state: LearnerDebriefState.notAvailable));
      await h.pump(tester, trackId: 't1');

      expect(find.text('Debrief'), findsNothing);
      expect(find.descendant(of: find.byType(TabBar), matching: find.text('Transcript')), findsOneWidget);
      expect(find.byKey(const Key('debrief-cards')), findsNothing);
      expect(find.byKey(const Key('debrief-list')), findsNothing);
      expect(find.text('Continue the course'), findsOneWidget);
      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.text('COURSE:t1'), findsOneWidget);
    });

    testWidgets('both tabs off inside a course: closing the rating returns to the course', (tester) async {
      h.stubSummary(summaryJson(note: _note, feedbackTabs: {'debrief': false, 'transcript': false}));
      await h.pump(tester, trackId: 't1');
      await closePopup(tester);
      expect(find.text('COURSE:t1'), findsOneWidget);
    });

    testWidgets('a standalone roleplay has no course row and still goes back to Learn', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 5));
      await h.pump(tester);
      expect(find.byKey(const Key('simulation-feedback-course')), findsNothing);
      await tester.tap(find.byKey(const Key('simulation-feedback-back')));
      await tester.pumpAndSettle();
      expect(find.text('HOME'), findsOneWidget);
      verifyNever(() => h.courses.getLearnTrackDetail(any()));
    });
  });
  group('why the call ended (OPP-1051)', () {
    testWidgets('an ending rule that ended the call says why', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 4)
        ..['endReason'] = 'AUTO_TERMINATED'
        ..['metadata'] = {'sessionName': 'S-1', 'terminationOutcome': 'CLIENT'});
      await h.pump(tester);

      expect(find.byKey(const Key('simulation-feedback-auto-termination')), findsOneWidget);
      expect(find.text('Why the call ended'), findsOneWidget);
      expect(find.textContaining("wasn't helping them"), findsOneWidget);
    });

    testWidgets('a call that ended normally shows nothing extra', (tester) async {
      h.stubSummary(summaryJson(note: _note, hasFeedback: true, rating: 4));
      await h.pump(tester);
      expect(find.byKey(const Key('simulation-feedback-auto-termination')), findsNothing);
    });
  });
  // Every link to a session summary (history, notifications, course
  // progress, case and pathway pages) lands here: a Lab call goes on to the
  // Lab results screen.
  testWidgets('a Lab roleplay session opens the Lab results instead', (tester) async {
    h.stubSummary({...summaryJson(), 'isLabRoleplay': true});
    await h.pump(tester, fromLogs: true);
    expect(find.text('LAB_RESULTS:session-1'), findsOneWidget);
    expect(find.byKey(const Key('simulation-feedback-assessment-submitted')), findsNothing);
  });
}
