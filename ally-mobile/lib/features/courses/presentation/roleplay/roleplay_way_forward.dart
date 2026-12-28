import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/localization/translate_ref.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/app_button.dart';
import '../../../simulations/data/learner_debrief_repository.dart';
import '../../data/course_models.dart';
import '../../data/courses_repository.dart';

/// Which half of the panel to draw: the "work on this" points (above the
/// Start button) or the attempts and "Mark incomplete" (below it, so
/// retrying comes first).
enum RoleplayWayForwardPart { points, attempts }

const _text = TextStyle(fontFamily: 'CupertinoSystemText', fontSize: 13, color: AppColors.mediumEmphasis);

/// The way forward on a practice roleplay the learner keeps missing
/// (OPP-1050), mirroring the web player:
///  - before a retry, the "Work on this" points from their last debrief and a
///    link to the full debrief;
///  - how many counted attempts they have made (an attempt counts only with
///    enough turns, so quick tries cannot skip the roleplay);
///  - after enough counted attempts, "Mark incomplete and continue", which
///    unlocks the next item and leaves this one open to pass later.
class RoleplayWayForwardPanel extends ConsumerStatefulWidget {
  const RoleplayWayForwardPanel({
    super.key,
    required this.itemId,
    required this.scenarioId,
    required this.wayForward,
    required this.hasMissedAttempt,
    required this.onMovedOn,
    required this.part,
  });

  final String itemId;
  final int? scenarioId;
  final RoleplayWayForward wayForward;
  final bool hasMissedAttempt;
  final VoidCallback onMovedOn;
  final RoleplayWayForwardPart part;

  @override
  ConsumerState<RoleplayWayForwardPanel> createState() => _RoleplayWayForwardPanelState();
}

class _RoleplayWayForwardPanelState extends ConsumerState<RoleplayWayForwardPanel> {
  bool _confirming = false;
  bool _saving = false;
  bool _failed = false;

  Future<void> _moveOn() async {
    setState(() {
      _saving = true;
      _failed = false;
    });
    try {
      await ref.read(coursesRepositoryProvider).moveOnFromRoleplay(widget.itemId);
      if (!mounted) return;
      setState(() {
        _saving = false;
        _confirming = false;
      });
      widget.onMovedOn();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _failed = true;
      });
    }
  }

  BoxDecoration get _box => BoxDecoration(
        color: AppColors.grey50,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.lightGray5),
      );

  @override
  Widget build(BuildContext context) {
    final wf = widget.wayForward;
    if (!widget.hasMissedAttempt && wf.movedOnAt == null) return const SizedBox.shrink();

    final scenarioId = widget.scenarioId;
    final showPoints = widget.part == RoleplayWayForwardPart.points;
    final points = showPoints && widget.hasMissedAttempt && scenarioId != null && scenarioId > 0
        ? ref.watch(latestDebriefPointsProvider(scenarioId)).value?.workOnThis ?? const []
        : const <({String lead, String trySaying})>[];
    final debriefSessionId = wf.lastScenarioSessionId;
    final counted = wf.countedFailedAttempts < wf.attemptsNeeded ? wf.countedFailedAttempts : wf.attemptsNeeded;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (showPoints && widget.hasMissedAttempt && (points.isNotEmpty || debriefSessionId != null))
          Container(
            key: const Key('roleplay-work-on-this'),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: _box,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  ref.t('courses.roleplay.wayForward.beforeRetry'),
                  style: _text.copyWith(
                    fontFamily: 'CupertinoSystemText',
                    fontWeight: FontWeight.w600,
                    color: AppColors.highEmphasis,
                  ),
                ),
                for (final point in points) ...[
                  const SizedBox(height: 6),
                  Text('• ${point.lead}', style: _text.copyWith(color: AppColors.highEmphasis)),
                  if (point.trySaying.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(left: 10),
                      child: Text(
                        ref.t('courses.roleplay.wayForward.trySaying', {'text': point.trySaying}),
                        style: _text,
                      ),
                    ),
                ],
                if (debriefSessionId != null) ...[
                  const SizedBox(height: 8),
                  GestureDetector(
                    key: const Key('roleplay-full-debrief'),
                    onTap: () => context.push('/simulations/feedback/${Uri.encodeComponent(debriefSessionId)}'),
                    child: Text(
                      ref.t('courses.roleplay.wayForward.fullDebrief'),
                      style: _text.copyWith(
                        fontFamily: 'CupertinoSystemText',
                        color: AppColors.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        if (showPoints)
          const SizedBox.shrink()
        else if (wf.movedOnAt != null)
          Container(
            key: const Key('roleplay-moved-on'),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: _box,
            child: Text(ref.t('courses.roleplay.wayForward.movedOn'), style: _text),
          )
        else
          Container(
            key: const Key('roleplay-attempts'),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: _box,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  ref.t('courses.roleplay.wayForward.attempts', {'count': counted, 'needed': wf.attemptsNeeded}),
                  style: _text.copyWith(color: AppColors.highEmphasis),
                ),
                const SizedBox(height: 4),
                Text(
                  ref.t('courses.roleplay.wayForward.attemptRule', {
                    'turns': wf.minTurnsToCount,
                    'needed': wf.attemptsNeeded,
                  }),
                  style: _text,
                ),
                if (wf.canMoveOn) ...[
                  const SizedBox(height: 10),
                  if (_confirming) ...[
                    Text(
                      ref.t('courses.roleplay.wayForward.confirm'),
                      key: const Key('roleplay-move-on-confirm'),
                      style: _text.copyWith(color: AppColors.highEmphasis),
                    ),
                    const SizedBox(height: 8),
                    AppButton(
                      key: const Key('roleplay-move-on-yes'),
                      label: ref.t('courses.roleplay.wayForward.confirmYes'),
                      isLoading: _saving,
                      onPressed: _saving ? null : _moveOn,
                    ),
                    const SizedBox(height: 8),
                    AppButton(
                      key: const Key('roleplay-move-on-cancel'),
                      label: ref.t('courses.roleplay.wayForward.cancel'),
                      variant: AppButtonVariant.secondary,
                      onPressed: _saving ? null : () => setState(() => _confirming = false),
                    ),
                  ] else
                    AppButton(
                      key: const Key('roleplay-move-on'),
                      label: ref.t('courses.roleplay.wayForward.moveOn'),
                      variant: AppButtonVariant.secondary,
                      onPressed: () => setState(() => _confirming = true),
                    ),
                ],
                if (_failed) ...[
                  const SizedBox(height: 8),
                  Text(
                    ref.t('courses.roleplay.wayForward.failed'),
                    style: _text.copyWith(color: AppColors.red400),
                  ),
                ],
              ],
            ),
          ),
      ],
    );
  }
}
