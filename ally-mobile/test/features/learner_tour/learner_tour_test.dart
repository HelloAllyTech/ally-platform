import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:ally_mobile_flutter/features/account/data/user_profile.dart';
import 'package:ally_mobile_flutter/features/learner_tour/data/learner_tours.dart';
import 'package:ally_mobile_flutter/features/learner_tour/presentation/learner_tour_overlay.dart';

import '../../support/fake_translations.dart';

UserProfile _user({String? role, List<String> roles = const []}) => UserProfile(
      id: 1,
      email: 'a@b.c',
      name: 'A',
      phone: '',
      profileImageUrl: null,
      profileCompleted: true,
      role: role,
      roles: roles,
    );

class _FakeRepo implements LearnerTourRepository {
  final List<String> marked = [];

  @override
  Future<Set<String>> seen() async => {};

  @override
  Future<Set<String>> markSeen(String tourKey) async {
    marked.add(tourKey);
    return {tourKey};
  }

  @override
  Future<void> reset() async {}
}

class _Seen extends LearnerToursController {
  _Seen(this.initial);

  final Set<String>? initial;

  @override
  Future<Set<String>?> build() async => initial;
}

Object? _lookup(Map<String, dynamic> bundle, String path) =>
    path.split('.').fold<Object?>(bundle, (node, part) => node is Map ? node[part] : null);

/// OPP-0508: first-time tours for learners.
void main() {
  test('are for learners only, not anyone who also runs or reviews', () {
    expect(isLearnerOnly(_user(roles: ['LEARNER'])), isTrue);
    expect(isLearnerOnly(_user(roles: ['LEARNER', 'COUNSELOR'])), isTrue);
    expect(isLearnerOnly(_user(role: 'LEARNER')), isTrue);
    expect(isLearnerOnly(_user(roles: ['LEARNER', 'ADMIN'])), isFalse);
    expect(isLearnerOnly(_user(roles: ['LEARNER', 'PLATFORM_ADMIN'])), isFalse);
    expect(isLearnerOnly(_user(roles: ['LEARNER', 'SIMULATION_REVIEWER'])), isFalse);
    expect(isLearnerOnly(_user(roles: ['COUNSELOR'])), isFalse);
    expect(isLearnerOnly(null), isFalse);
  });

  test('reads roles from /users/me, and an older response without them', () {
    final user = UserProfile.fromJson({
      'id': 1,
      'email': 'a@b.c',
      'role': 'COUNSELOR',
      'roles': ['LEARNER', 'COUNSELOR'],
    });
    expect(user.roles, ['LEARNER', 'COUNSELOR']);
    expect(UserProfile.fromJson({'id': 1, 'email': 'a@b.c'}).roles, isEmpty);
  });

  test('has a tour for every kind of course item, and no other', () {
    expect(tourStepKeys(welcomeTour), hasLength(4));
    for (final type in tourItemTypes) {
      expect(tourStepKeys(itemTourKey(type)), hasLength(2));
    }
    expect(tourStepKeys('item:NOPE'), isNull);
    expect(tourStepKeys('nope'), isNull);
  });

  test("has every card's words, in every language", () {
    final keys = [welcomeTour, ...tourItemTypes.map(itemTourKey)].expand((k) => tourStepKeys(k)!);
    for (final lang in ['en', 'hi', 'mr', 'ta', 'kn']) {
      final bundle = jsonDecode(File('assets/locales/$lang.json').readAsStringSync()) as Map<String, dynamic>;
      for (final key in keys) {
        expect(_lookup(bundle, '$key.title'), isA<String>(), reason: '$lang $key.title');
        expect(_lookup(bundle, '$key.body'), isA<String>(), reason: '$lang $key.body');
      }
      for (final word in ['next', 'back', 'skip', 'done', 'stepOf', 'replay']) {
        expect(_lookup(bundle, 'learnerTour.$word'), isA<String>(), reason: '$lang $word');
      }
    }
  });

  Future<_FakeRepo> pump(WidgetTester tester, String? tourKey, {Set<String>? seen = const {}}) async {
    final repo = _FakeRepo();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          fixedTranslationsOverride(),
          learnerTourRepositoryProvider.overrideWithValue(repo),
          learnerToursProvider.overrideWith(() => _Seen(seen)),
        ],
        child: MaterialApp(home: Scaffold(body: LearnerTourOverlay(tourKey: tourKey))),
      ),
    );
    await tester.pumpAndSettle();
    return repo;
  }

  testWidgets('walks forward and back; Got it marks it seen and it closes', (tester) async {
    final repo = await pump(tester, itemTourKey('QUIZ'));
    expect(find.text('A quick check'), findsOneWidget);
    expect(find.text('1 of 2'), findsOneWidget);

    await tester.tap(find.byKey(const Key('learner-tour-next')));
    await tester.pumpAndSettle();
    expect(find.text('Your answers'), findsOneWidget);
    expect(find.text('Got it'), findsOneWidget);

    await tester.tap(find.byKey(const Key('learner-tour-back')));
    await tester.pumpAndSettle();
    expect(find.text('A quick check'), findsOneWidget);
    expect(repo.marked, isEmpty);

    await tester.tap(find.byKey(const Key('learner-tour-next')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('learner-tour-next')));
    await tester.pumpAndSettle();
    expect(repo.marked, ['item:QUIZ']);
    expect(find.byKey(const Key('learner-tour')), findsNothing);
  });

  testWidgets('Skip counts as seen', (tester) async {
    final repo = await pump(tester, welcomeTour);
    expect(find.text('Welcome to Ally'), findsOneWidget);
    await tester.tap(find.byKey(const Key('learner-tour-skip')));
    await tester.pumpAndSettle();
    expect(repo.marked, ['welcome']);
    expect(find.byKey(const Key('learner-tour')), findsNothing);
  });

  testWidgets('shows nothing once seen, before ready, for non-learners, or an unknown kind', (tester) async {
    await pump(tester, welcomeTour, seen: {'welcome'});
    expect(find.byKey(const Key('learner-tour')), findsNothing);
    await pump(tester, null);
    expect(find.byKey(const Key('learner-tour')), findsNothing);
    await pump(tester, welcomeTour, seen: null);
    expect(find.byKey(const Key('learner-tour')), findsNothing);
    await pump(tester, 'item:NOPE');
    expect(find.byKey(const Key('learner-tour')), findsNothing);
  });
}
