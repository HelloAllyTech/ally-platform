import 'dart:typed_data';

import 'package:ally_mobile_flutter/features/lab_roleplay/presentation/lab_portrait.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

// A 1×1 transparent PNG.
final _png = Uint8List.fromList(const [
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44,
  0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F,
  0x15, 0xC4, 0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00,
  0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
]);

Widget _host(Widget child) => MaterialApp(home: Scaffold(body: Center(child: child)));

Color? _ringColor(WidgetTester tester) {
  final container = tester.widget<AnimatedContainer>(find.byType(AnimatedContainer));
  return (container.decoration as BoxDecoration?)?.color;
}

void main() {
  group('names and initials', () {
    test('the character is the title up to its first comma', () {
      expect(labCharacterName('Priya, after the move'), 'Priya');
      expect(labCharacterName('Asha Rao'), 'Asha Rao');
      expect(labCharacterName(', odd'), ', odd');
    });

    test('up to two initials, ? for no name', () {
      expect(labInitials('Priya'), 'P');
      expect(labInitials('asha rao'), 'AR');
      expect(labInitials('Anna Maria Rao'), 'AM');
      expect(labInitials('  '), '?');
    });
  });

  testWidgets('shows the initials when there is no picture, named for screen readers',
      (tester) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(_host(const LabPortrait(title: 'Priya, after the move')));

    expect(find.text('P'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
    expect(find.bySemanticsLabel("Priya's portrait"), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('shows the picture when it has one', (tester) async {
    await tester.pumpWidget(_host(LabPortrait(title: 'Priya', bytes: _png)));

    expect(find.byType(Image), findsOneWidget);
    expect(find.text('P'), findsNothing);
  });

  testWidgets('rings while the character speaks', (tester) async {
    await tester.pumpWidget(_host(const LabPortrait(title: 'Priya')));
    expect(_ringColor(tester), Colors.transparent);

    await tester.pumpWidget(_host(const LabPortrait(title: 'Priya', speaking: true)));
    await tester.pumpAndSettle();
    expect(_ringColor(tester), isNot(Colors.transparent));
  });
}
