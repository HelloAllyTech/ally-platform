import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/cached_date_format.dart';
import '../../../core/localization/translate_ref.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_fonts.dart';
import '../data/course_due.dart';

/// "Due 15 Jan", "Due in 3 days", "Due today" or "Overdue · 15 Jan"
/// (OPP-0916). Nothing without a due date or once the course is done. Past
/// the date nothing is locked; the line only turns to the error colour.
class CourseDueLine extends ConsumerWidget {
  const CourseDueLine({
    super.key,
    required this.dueAt,
    required this.isComplete,
    this.alignment = MainAxisAlignment.start,
  });

  final String? dueAt;
  final bool isComplete;
  final MainAxisAlignment alignment;

  /// The line, or null when there is nothing to show, so a caller's slot
  /// (and its spacing) stays empty.
  static Widget? maybe(
    String? dueAt, {
    required bool isComplete,
    MainAxisAlignment alignment = MainAxisAlignment.start,
  }) => courseDueState(dueAt, isComplete: isComplete) == null
      ? null
      : CourseDueLine(dueAt: dueAt, isComplete: isComplete, alignment: alignment);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = courseDueState(dueAt, isComplete: isComplete);
    if (state == null) return const SizedBox.shrink();

    final sameYear = state.date.year == DateTime.now().year;
    final day = cachedDateFormat(sameYear ? 'd MMM' : 'd MMM y').format(state.date);
    final text = switch (state.kind) {
      CourseDueKind.overdue => ref.t('courses.due.overdue', {'date': day}),
      CourseDueKind.today => ref.t('courses.due.today'),
      CourseDueKind.tomorrow => ref.t('courses.due.tomorrow'),
      CourseDueKind.soon => ref.t('courses.due.inDays', {'count': state.days}),
      CourseDueKind.later => ref.t('courses.due.on', {'date': day}),
    };
    final urgent = state.kind == CourseDueKind.overdue || state.kind == CourseDueKind.today;
    final color = urgent ? AppColors.error : AppColors.mediumEmphasis;

    return Row(
      key: const Key('course-due-line'),
      mainAxisAlignment: alignment,
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.event_outlined, size: 14, color: color),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontFamily: AppFonts.robotoRegular,
              fontSize: 12,
              height: 16 / 12,
              letterSpacing: 0.2,
              color: color,
            ),
          ),
        ),
      ],
    );
  }
}
