/// Where a learner stands against their organisation's due date for a course
/// (OPP-0916), from OPP-1055's due date (`dueAt`). Counted in calendar days:
/// due on the 15th means the whole of the 15th.
enum CourseDueKind { overdue, today, tomorrow, soon, later }

/// Within this many days the line counts down instead of naming the day.
const int kCourseDueSoonDays = 7;

class CourseDueState {
  const CourseDueState(this.kind, this.date, [this.days = 0]);

  final CourseDueKind kind;
  final DateTime date;

  /// Days left; only meaningful for [CourseDueKind.soon].
  final int days;
}

/// The day a due date falls on for this learner. The organisation saves the
/// end of the chosen day in its own time zone, so the learner's local day of
/// that moment is the day they were given.
DateTime? _dayOf(String value) {
  final moment = DateTime.tryParse(value)?.toLocal();
  if (moment == null) return null;
  return DateTime(moment.year, moment.month, moment.day);
}

/// Null when there is nothing to show: no due date, or the course is finished.
CourseDueState? courseDueState(String? dueAt, {required bool isComplete, DateTime? now}) {
  if (dueAt == null || isComplete) return null;
  final date = _dayOf(dueAt);
  if (date == null) return null;
  final clock = now ?? DateTime.now();
  final today = DateTime(clock.year, clock.month, clock.day);
  // Calendar days, via UTC so a daylight-saving change can't shave an hour off.
  final days = DateTime.utc(date.year, date.month, date.day)
      .difference(DateTime.utc(today.year, today.month, today.day))
      .inDays;
  if (days < 0) return CourseDueState(CourseDueKind.overdue, date);
  if (days == 0) return CourseDueState(CourseDueKind.today, date);
  if (days == 1) return CourseDueState(CourseDueKind.tomorrow, date);
  if (days <= kCourseDueSoonDays) return CourseDueState(CourseDueKind.soon, date, days);
  return CourseDueState(CourseDueKind.later, date);
}
