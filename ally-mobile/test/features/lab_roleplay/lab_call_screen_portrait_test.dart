import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';

import 'package:ally_mobile_flutter/core/realtime/livekit_room_service.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_roleplay_models.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_roleplay_repository.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/presentation/lab_call_screen.dart';
import 'package:ally_mobile_flutter/features/lab_roleplay/presentation/lab_portrait.dart';

import '../../support/pump_app.dart';
import '../roleplay/presentation/roleplay_test_mocks.dart';

LabRoleplayBrief _brief({required bool portrait}) => LabRoleplayBrief(
      scenarioId: 7,
      title: 'Priya, after the move',
      summary: 'A student far from home.',
      setting: 'phone',
      playState: LabPlayState.available,
      hasPortrait: portrait,
    );

final _bytes = Uint8List.fromList(const [1, 2, 3]);

void main() {
  testWidgets('the join screen shows the fetched portrait when the roleplay has one',
      (tester) async {
    var fetched = 0;
    await pumpApp(
      tester,
      const LabCallScreen(scenarioId: 7),
      overrides: [
        liveKitRoomServiceProvider.overrideWithValue(MockLiveKitRoomService()),
        labRoleplayBriefProvider((scenarioId: 7, container: const LabContainer())).overrideWith((ref) async => _brief(portrait: true)),
        labRoleplayPortraitProvider((scenarioId: 7, container: const LabContainer())).overrideWith((ref) async {
          fetched++;
          return _bytes;
        }),
      ],
    );
    await tester.pump();
    await tester.pump();

    final portrait = tester.widget<LabPortrait>(find.byType(LabPortrait));
    expect(portrait.bytes, _bytes);
    expect(portrait.title, 'Priya, after the move');
    expect(fetched, 1);
  });

  testWidgets('without a portrait it shows initials and fetches nothing', (tester) async {
    var fetched = 0;
    await pumpApp(
      tester,
      const LabCallScreen(scenarioId: 7),
      overrides: [
        liveKitRoomServiceProvider.overrideWithValue(MockLiveKitRoomService()),
        labRoleplayBriefProvider((scenarioId: 7, container: const LabContainer())).overrideWith((ref) async => _brief(portrait: false)),
        labRoleplayPortraitProvider((scenarioId: 7, container: const LabContainer())).overrideWith((ref) async {
          fetched++;
          return _bytes;
        }),
      ],
    );
    await tester.pump();
    await tester.pump();

    expect(tester.widget<LabPortrait>(find.byType(LabPortrait)).bytes, isNull);
    expect(find.text('P'), findsOneWidget);
    expect(fetched, 0);
  });
}
