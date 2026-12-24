import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mocktail/mocktail.dart';
import 'package:permission_handler_platform_interface/permission_handler_platform_interface.dart';

import 'package:ally_mobile_flutter/features/simulations/data/simulation_models.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulations_repository.dart';
import 'package:ally_mobile_flutter/features/simulations/presentation/start_simulation/start_simulation_controller.dart';

import '../../../support/fake_permission_platform.dart';
import '../../../support/pump_router_app.dart';

class _MockRepository extends Mock implements SimulationsRepository {}

class _Starter extends ConsumerStatefulWidget {
  const _Starter(this.params);

  final StartSimulationParams params;

  @override
  ConsumerState<_Starter> createState() => _StarterState();
}

class _StarterState extends ConsumerState<_Starter> {
  late final controller = StartSimulationController(ref, launch: (_, _, _) {});

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: TextButton(
          onPressed: () => controller.start(context, widget.params),
          child: const Text('START'),
        ),
      );
}

Scenario _scenario({bool lab = true}) => Scenario.fromJson({
      'id': 7,
      'title': 'Exam stress',
      if (lab) 'engine': 'ROLEPLAY_LAB',
    });

/// A Lab roleplay started from a case, a pathway or a course item opens the
/// Lab call screen with the item's id, never a Simulation session, whether
/// or not the caller already has the scenario.
void main() {
  late _MockRepository repository;
  late String? landedAt;

  setUp(() {
    PermissionHandlerPlatform.instance = FakePermissionHandlerPlatform({
      Permission.microphone: PermissionStatus.permanentlyDenied,
    });
    repository = _MockRepository();
    landedAt = null;
  });

  Future<void> pump(WidgetTester tester, StartSimulationParams params) async {
    await pumpRouterApp(
      tester,
      initialLocation: '/',
      routes: [
        GoRoute(path: '/', builder: (_, _) => _Starter(params)),
        GoRoute(
          path: '/lab-roleplay/:scenarioId',
          builder: (_, state) {
            landedAt = state.uri.toString();
            return const Text('LAB CALL');
          },
        ),
      ],
      overrides: [simulationsRepositoryProvider.overrideWithValue(repository)],
    );
    await tester.tap(find.text('START'));
    await tester.pumpAndSettle();
  }

  void expectNoSession() => verifyNever(
        () => repository.startScenarioSession(
          scenarioId: any(named: 'scenarioId'),
          scenarioPathSessionItemId: any(named: 'scenarioPathSessionItemId'),
          caseSessionItemId: any(named: 'caseSessionItemId'),
          trackItemProgressId: any(named: 'trackItemProgressId'),
          languageId: any(named: 'languageId'),
        ),
      );

  testWidgets('a case start looks the engine up and opens the Lab call with the case item', (tester) async {
    when(() => repository.getScenarioById(7)).thenAnswer((_) async => _scenario());

    await pump(tester, const StartSimulationParams(scenarioId: 7, caseSessionItemId: 'csi-1', caseId: '3'));

    expect(find.text('LAB CALL'), findsOneWidget);
    expect(landedAt, '/lab-roleplay/7?caseSessionItemId=csi-1');
    expectNoSession();
  });

  testWidgets('a pathway start carries the pathway item', (tester) async {
    when(() => repository.getScenarioById(7)).thenAnswer((_) async => _scenario());

    await pump(tester, const StartSimulationParams(scenarioId: 7, scenarioPathSessionItemId: 'spi-1', pathId: '4'));

    expect(landedAt, '/lab-roleplay/7?scenarioPathSessionItemId=spi-1');
    expectNoSession();
  });

  testWidgets('a known Lab scenario skips the lookup and carries the course item', (tester) async {
    await pump(tester, StartSimulationParams(scenarioId: 7, trackItemProgressId: 'tip-1', scenario: _scenario()));

    expect(landedAt, '/lab-roleplay/7?trackItemProgressId=tip-1');
    verifyNever(() => repository.getScenarioById(any()));
    expectNoSession();
  });

  testWidgets('a Simulation goes on to the normal start (the mic check)', (tester) async {
    when(() => repository.getScenarioById(7)).thenAnswer((_) async => _scenario(lab: false));

    await pump(tester, const StartSimulationParams(scenarioId: 7, caseSessionItemId: 'csi-1'));

    expect(find.text('LAB CALL'), findsNothing);
    expect(find.byType(CupertinoAlertDialog), findsOneWidget);
  });

  testWidgets('a failed lookup goes on to the normal start too', (tester) async {
    when(() => repository.getScenarioById(7)).thenThrow(Exception('offline'));

    await pump(tester, const StartSimulationParams(scenarioId: 7, caseSessionItemId: 'csi-1'));

    expect(find.text('LAB CALL'), findsNothing);
    expect(find.byType(CupertinoAlertDialog), findsOneWidget);
  });
}
