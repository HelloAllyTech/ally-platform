import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/features/courses/data/courses_repository.dart';
import 'package:ally_mobile_flutter/features/courses/data/start_item_payload.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/article/article_player.dart';
import 'package:ally_mobile_flutter/features/courses/presentation/course_button.dart';

import '../../../../support/pump_router_app.dart';

class MockCoursesRepository extends Mock implements CoursesRepository {}

// Far taller than the test screen, so the end is never in view without scrolling.
final _longHtml = List.generate(60, (i) => '<p>Paragraph $i about listening.</p>').join();

StartItemPayload _payload() => StartItemPayload(trackItemProgressId: 'p1', type: 'ARTICLE', html: _longHtml);

void main() {
  Future<void> pump(WidgetTester tester, {required bool hasDiscussion}) async {
    await pumpRouterApp(
      tester,
      initialLocation: '/a',
      routes: [
        GoRoute(
          path: '/a',
          builder: (context, state) => Scaffold(
            body: ArticlePlayer(
              payload: _payload(),
              itemId: 'item1',
              alreadyCompleted: false,
              onCompleted: (_) {},
              hasDiscussion: hasDiscussion,
            ),
          ),
        ),
      ],
      overrides: [coursesRepositoryProvider.overrideWithValue(MockCoursesRepository())],
    );
    // Past the no-scroll fallback, which must not be what enables the button.
    await tester.pump(const Duration(seconds: 4));
  }

  bool markReadDisabled(WidgetTester tester) =>
      tester.widget<CourseButton>(find.byKey(const Key('article-mark-read'))).isDisabled;

  testWidgets('a plain article keeps Mark as read off until it is scrolled to the end', (tester) async {
    await pump(tester, hasDiscussion: false);
    expect(markReadDisabled(tester), isTrue);
  });

  testWidgets('an article with a discussion can be marked read without scrolling (OPP-1047)', (tester) async {
    await pump(tester, hasDiscussion: true);
    expect(markReadDisabled(tester), isFalse);
  });
}
