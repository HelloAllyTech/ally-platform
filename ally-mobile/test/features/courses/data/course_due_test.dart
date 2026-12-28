import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import 'package:ally_mobile_flutter/features/courses/data/course_due.dart';
import 'package:ally_mobile_flutter/features/courses/data/course_models.dart';

/// OPP-0916: a course's due date, as the learner sees it.
void main() {
  final now = DateTime(2027, 1, 10, 23, 30); // 10 Jan, late evening

  /// What the reminders drawer saves: the end of that day, local time.
  String endOf(int y, int m, int d) => DateTime(y, m, d, 23, 59, 59).toUtc().toIso8601String();

  CourseDueKind? kindOf(String? due, {bool done = false}) =>
      courseDueState(due, isComplete: done, now: now)?.kind;

  test('nothing without a date, once the course is done, or for a non-date', () {
    expect(kindOf(null), isNull);
    expect(kindOf(endOf(2027, 1, 15), done: true), isNull);
    expect(kindOf('soon'), isNull);
    
  });

  test('counts calendar days, not hours', () {
    expect(kindOf(endOf(2027, 1, 10)), CourseDueKind.today);
    expect(kindOf(endOf(2027, 1, 11)), CourseDueKind.tomorrow);
    expect(courseDueState(endOf(2027, 1, 13), isComplete: false, now: now)?.days, 3);
    expect(kindOf(endOf(2027, 1, 17)), CourseDueKind.soon);
    expect(kindOf(endOf(2027, 1, 18)), CourseDueKind.later);
    expect(kindOf(endOf(2027, 1, 9)), CourseDueKind.overdue);
  });

  test('the course list and detail read dueAt, and an older backend without it is fine', () {
    final listed = TrackListItem.fromJson({
      'id': 't',
      'title': 'T',
      'dueAt': '2027-01-15T18:29:59.000Z',
      'completedAt': null,
    });
    expect(listed.dueAt, '2027-01-15T18:29:59.000Z');
    expect(TrackListItem.fromJson({'id': 't', 'title': 'T'}).dueAt, isNull);
    expect(
      TrackDetail.fromJson({'id': 't', 'title': 'T', 'dueAt': '2027-01-15T18:29:59.000Z'}).dueAt,
      '2027-01-15T18:29:59.000Z',
    );
  });

  test('every bundled language has the due strings', () {
    for (final lang in ['en', 'hi', 'mr', 'ta', 'kn']) {
      final tree = jsonDecode(File('assets/locales/$lang.json').readAsStringSync()) as Map;
      final due = (tree['courses'] as Map)['due'] as Map;
      for (final key in ['on', 'today', 'tomorrow', 'inDays_one', 'inDays_other', 'overdue']) {
        expect((due[key] as String?)?.isNotEmpty, isTrue, reason: '$lang courses.due.$key');
      }
    }
  });
}
