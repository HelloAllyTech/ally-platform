import 'package:flutter/material.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/core/permissions/permissions_repository.dart';
import 'package:ally_mobile_flutter/core/permissions/user_permissions.dart';
import 'package:ally_mobile_flutter/core/routing/app_router.dart';
import 'package:ally_mobile_flutter/core/widgets/ask_ai_chat/ask_ai_chat.dart';
import 'package:ally_mobile_flutter/features/courses/data/course_models.dart';
import 'package:ally_mobile_flutter/features/courses/data/courses_repository.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/course_item_player_screen.dart' show CourseItemPlayerArgs;
import 'package:ally_mobile_flutter/features/reactions/data/reactions_repository.dart';
import 'package:ally_mobile_flutter/features/reviews/data/review_models.dart';
import 'package:ally_mobile_flutter/features/reviews/data/reviews_repository.dart';
import 'package:ally_mobile_flutter/features/simulations/data/learner_debrief_repository.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulation_models.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulation_transcript_repository.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulations_repository.dart';
import 'package:ally_mobile_flutter/features/simulations/presentation/simulation_feedback_screen.dart';

import '../../../support/pump_router_app.dart';
import '../../../support/phone_viewport.dart';

/// Shared setup for the `SimulationFeedbackScreen` widget tests.

class MockSimulationsRepository extends Mock implements SimulationsRepository {}

class MockSimulationTranscriptRepository extends Mock implements SimulationTranscriptRepository {}

class MockReviewsRepository extends Mock implements ReviewsRepository {}

class MockReactionsRepository extends Mock implements ReactionsRepository {}

class MockAskAiChatApi extends Mock implements AskAiChatApi {}

class MockLearnerDebriefRepository extends Mock implements LearnerDebriefRepository {}

class MockCoursesRepository extends Mock implements CoursesRepository {}

const allPermissions = [
  UserPermissions.viewSessionScenarioMessages,
  UserPermissions.viewSimulationReview,
];

/// A `GET /learn/scenario-session/:id` body. [note] lands Ally's
/// supervisor note (and so stops the poll loop).
Map<String, dynamic> summaryJson({
  String? note,
  String? errorMessage,
  bool hasFeedback = false,
  int? rating,
  String? reviewId,
  String? reviewStatus,
  num? callDuration,
  String? experienceMode,
  Map<String, bool>? feedbackTabs,
  String clientName = 'Asha',
  String? endedAt = '2026-01-01T10:05:00.000Z',
}) => {
  'id': 'session-1',
  'startedAt': '2026-01-01T10:00:00.000Z',
  'endedAt': endedAt,
  'createdAt': '2026-01-01T10:00:00.000Z',
  'hasFeedback': hasFeedback,
  if (rating != null) 'sessionFeedback': {'rating': rating, 'tags': <String>[], 'feedback': ''},
  'reviewId': reviewId,
  'reviewStatus': reviewStatus,
  'scenario': {
    'title': 'Supporting a grieving parent',
    'metadata': {
      'name': clientName,
      'experienceMode': ?experienceMode,
      'feedbackTabs': ?feedbackTabs,
    },
  },
  'details': {
    'callDuration': callDuration ?? 300,
    'summary': {
      if (note != null) 'feedback': {'supervisorNote': note},
      'errorMessage': ?errorMessage,
    },
  },
};

class FeedbackHarness {
  FeedbackHarness() {
    when(
      () => transcript.getMessages(
        scenarioSessionId: any(named: 'scenarioSessionId'),
        offset: any(named: 'offset'),
        languageCode: any(named: 'languageCode'),
      ),
    ).thenAnswer((_) async => (messages: <SimulationTranscriptMessage>[], count: 0));
    when(() => transcript.getRecordingUrl(any())).thenAnswer((_) async => null);
    when(() => reviews.getThreads(any(), limit: any(named: 'limit')))
        .thenAnswer((_) async => (threads: const <ReviewThread>[], count: 0));
    when(() => reactions.getReactionsCount(any())).thenAnswer((_) async => <String, int>{});
    when(() => chatApi.getHistory(any())).thenAnswer((_) async => <AskAiChatMessage>[]);
    // Most organisations aren't on the Debrief agent: today's debrief shows.
    when(() => learnerDebrief.getDebrief(any()))
        .thenAnswer((_) async => const LearnerDebriefView(state: LearnerDebriefState.notAvailable));
    // Roleplay Logs asks for the supervisor's view; most orgs aren't on it.
    when(() => learnerDebrief.getSupervisorDebrief(any()))
        .thenAnswer((_) async => const LearnerDebriefView(state: LearnerDebriefState.notAvailable));
    when(() => courses.getLearnTrackDetail(any())).thenAnswer(
      (invocation) async => TrackDetail.fromJson({
        'id': invocation.positionalArguments.first as String,
        'title': 'Listening skills',
      }),
    );
    when(() => learnerDebrief.markRead(any())).thenAnswer((_) async {});
    when(() => learnerDebrief.markOpened(any())).thenAnswer((_) async {});
    when(() => learnerDebrief.recordEvent(any(), any())).thenAnswer((_) async {});
    when(() => simulations.getEventChecklist(any())).thenAnswer((_) async => <EventChecklistItem>[]);
    when(
      () => simulations.addSimulationFeedback(
        scenarioSessionId: any(named: 'scenarioSessionId'),
        rating: any(named: 'rating'),
        comment: any(named: 'comment'),
        tags: any(named: 'tags'),
      ),
    ).thenAnswer((_) async {});
  }

  final simulations = MockSimulationsRepository();
  final transcript = MockSimulationTranscriptRepository();
  final reviews = MockReviewsRepository();
  final reactions = MockReactionsRepository();
  final chatApi = MockAskAiChatApi();
  final learnerDebrief = MockLearnerDebriefRepository();
  final courses = MockCoursesRepository();

  /// `GET /scenario-session-reviews/:id` (the share switch reads it).
  void stubReview({String status = 'IN_REVIEW', String createdAt = '2026-01-01T10:10:00.000Z'}) {
    when(() => reviews.getReview(any())).thenAnswer(
      (invocation) async => ReviewItem.fromJson({
        'id': invocation.positionalArguments.first as String,
        'createdAt': createdAt,
        'note': 'my note',
        'createdBy': {'id': 1, 'name': 'Learner'},
        'reviewStatus': status,
      }),
    );
  }

  void stubSummary(Map<String, dynamic> json) {
    when(() => simulations.getSimulationDetails('session-1'))
        .thenAnswer((_) async => SimulationSummary.fromJson(json));
  }

  Future<GoRouter> pump(
    WidgetTester tester, {
    bool fromLogs = false,
    bool ownSession = false,
    String? pathId,
    String? caseId,
    String? trackId,
    String? trackItemId,
    List<String> permissions = allPermissions,
    List<Override> overrides = const [],
  }) {
    usePhoneViewport(tester);
    return pumpRouterApp(
      tester,
      initialLocation: '/feedback',
      routes: [
        GoRoute(
          path: '/feedback',
          builder: (context, state) => SimulationFeedbackScreen(
            scenarioSessionId: 'session-1',
            fromLogs: fromLogs,
            ownSession: ownSession,
            pathId: pathId,
            caseId: caseId,
            trackId: trackId,
            trackItemId: trackItemId,
          ),
        ),
        GoRoute(
          path: '/courses/item/:itemId',
          builder: (context, state) {
            final extra = state.extra;
            final trackId = extra is CourseItemPlayerArgs
                ? extra.trackId
                : (extra as ({String trackId, TrackDetailItem item})).trackId;
            return Text('COURSE_ITEM:$trackId:${state.pathParameters['itemId']}');
          },
        ),
        GoRoute(
          path: '/courses/:trackId',
          builder: (context, state) => Text('COURSE:${state.pathParameters['trackId']}'),
        ),
        GoRoute(
          path: '/simulation-paths/:pathId',
          builder: (context, state) => Text('PATH_DETAILS:${state.pathParameters['pathId']}'),
        ),
        GoRoute(
          path: '/cases/:caseId',
          builder: (context, state) => Text('CASE_DETAILS:${state.pathParameters['caseId']}'),
        ),
        GoRoute(path: '/home', builder: (context, state) => const Text('HOME')),
        GoRoute(path: '/simulations', builder: (context, state) => const Text('SIMULATIONS_LIST')),
        GoRoute(
          path: '/simulations/:scenarioId',
          builder: (context, state) => Text(
            'SIMULATION_DETAILS:${state.pathParameters['scenarioId']}'
            '${state.uri.queryParameters['trackId'] == null ? '' : ':track=${state.uri.queryParameters['trackId']}'}',
          ),
        ),
        GoRoute(
          path: '/lab-roleplay/:scenarioId',
          builder: (context, state) => Text('LAB_ROLEPLAY:${state.pathParameters['scenarioId']}'),
        ),
        GoRoute(
          path: '/lab-roleplay-results/:sessionId',
          builder: (context, state) => Text('LAB_RESULTS:${state.pathParameters['sessionId']}'),
        ),
        GoRoute(
          path: '/reviews/:reviewId',
          builder: (context, state) => Text('REVIEW_DETAILS:${state.pathParameters['reviewId']}:${state.extra}'),
        ),
        GoRoute(
          path: '/share-for-review/:scenarioSessionId',
          builder: (context, state) {
            final extra = state.extra! as ShareSimulationForReviewArgs;
            final args = extra.args;
            return Text(
              'SHARE:${args.reviewId}:${args.contextDuration}:${args.contextTitle}'
              ':${extra.coverImageUrl}:${extra.description}',
            );
          },
        ),
      ],
      overrides: [
        simulationsRepositoryProvider.overrideWithValue(simulations),
        simulationTranscriptRepositoryProvider.overrideWithValue(transcript),
        reviewsRepositoryProvider.overrideWithValue(reviews),
        reactionsRepositoryProvider.overrideWithValue(reactions),
        askAiChatApiProvider.overrideWithValue(chatApi),
        learnerDebriefRepositoryProvider.overrideWithValue(learnerDebrief),
        coursesRepositoryProvider.overrideWithValue(courses),
        userPermissionsProvider.overrideWith((ref) async => permissions),
        ...overrides,
      ],
    );
  }
}

void registerFeedbackFallbacks() {
  registerFallbackValue(<String>[]);
  registerFallbackValue(DebriefLearnerEvent.waited);
}
