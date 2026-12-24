import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/core/widgets/ask_ai_chat/ask_ai_chat.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_roleplay_models.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_roleplay_repository.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/presentation/lab_result_screen.dart';
import 'package:ally_mobile_flutter/features/simulations/data/learner_debrief_repository.dart';

import '../../support/pump_router_app.dart';

class _MockLabRepository extends Mock implements LabRoleplayRepository {}

class _MockLearnerDebriefRepository extends Mock implements LearnerDebriefRepository {}

class _MockAskAiChatApi extends Mock implements AskAiChatApi {}

/// The Lab results screen: the score and the levels first, then the debrief
/// engine's own debrief under them, unless the roleplay's debrief is off.
void main() {
  late _MockLabRepository lab;
  late _MockLearnerDebriefRepository debrief;
  late _MockAskAiChatApi chat;

  Map<String, dynamic> ready({bool? debriefOn}) => {
        'scenarioSessionId': 'ss-1',
        'title': 'Exam stress',
        'status': 'ready',
        'score': 75,
        'safety': {'asked': true, 'line': 'You asked Priya directly about their safety.'},
        'skills': [
          {'skill': 'MS-02', 'name': 'Reflecting', 'level': 3, 'levelName': 'All basic skills'},
        ],
        'debrief': ?debriefOn,
      };

  setUpAll(() => registerFallbackValue(DebriefLearnerEvent.waited));

  setUp(() {
    lab = _MockLabRepository();
    debrief = _MockLearnerDebriefRepository();
    chat = _MockAskAiChatApi();
    when(() => debrief.getDebrief(any()))
        .thenAnswer((_) async => const LearnerDebriefView(state: LearnerDebriefState.tooShort));
    when(() => debrief.markRead(any())).thenAnswer((_) async {});
    when(() => debrief.markOpened(any())).thenAnswer((_) async {});
    when(() => debrief.recordEvent(any(), any())).thenAnswer((_) async {});
    when(() => chat.getHistory(any())).thenAnswer((_) async => <AskAiChatMessage>[]);
  });

  Future<void> pump(WidgetTester tester) async {
    // Tablet width: under the test font (every glyph a wide square) the debrief
    // header's "Written by Ally (AI)" pill alone overflows a phone, wherever the
    // debrief is shown; on a device it fits.
    tester.view.physicalSize = const Size(800 * 3, 1000 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await pumpRouterApp(
      tester,
      initialLocation: '/results',
      routes: [
        GoRoute(path: '/results', builder: (context, state) => const LabResultScreen(scenarioSessionId: 'ss-1')),
      ],
      overrides: [
        labRoleplayRepositoryProvider.overrideWithValue(lab),
        learnerDebriefRepositoryProvider.overrideWithValue(debrief),
        askAiChatApiProvider.overrideWithValue(chat),
      ],
    );
  }

  testWidgets('the debrief for this session comes after the levels', (tester) async {
    when(() => lab.getResult('ss-1')).thenAnswer((_) async => LabResult.fromJson(ready(debriefOn: true)));
    await pump(tester);
    expect(find.text('Reflecting'), findsOneWidget);
    // Built under the levels (the list builds ahead of what is on screen).
    final section = find.byKey(const Key('lab-debrief'), skipOffstage: false);
    expect(section, findsOneWidget);
    verify(() => debrief.getDebrief('ss-1')).called(greaterThanOrEqualTo(1));
    expect(
      tester.getTopLeft(section).dy,
      greaterThan(tester.getTopLeft(find.text('Reflecting')).dy),
    );
  });

  testWidgets('no debrief section when the roleplay\'s debrief is off', (tester) async {
    when(() => lab.getResult('ss-1')).thenAnswer((_) async => LabResult.fromJson(ready(debriefOn: false)));
    await pump(tester);
    expect(find.text('Reflecting'), findsOneWidget);
    expect(find.byKey(const Key('lab-debrief')), findsNothing);
    verifyNever(() => debrief.getDebrief(any()));
  });
  testWidgets('a withheld assessment shows only that it was submitted', (tester) async {
    when(() => lab.getResult('ss-1')).thenAnswer((_) async => LabResult.fromJson({
          ...ready(debriefOn: true),
          'resultsHidden': true,
          'score': null,
          'skills': [],
          'coachNotes': [],
        }));
    await pump(tester);
    expect(find.byKey(const Key('lab-result-assessment-submitted')), findsOneWidget);
    expect(find.text('Reflecting'), findsNothing);
    expect(find.byKey(const Key('lab-debrief'), skipOffstage: false), findsNothing);
    verifyNever(() => debrief.getDebrief(any()));
  });
}
