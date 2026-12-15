import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/localization/translate_ref.dart';
import '../../../../core/theme/app_colors.dart';
import '../../data/annotation_models.dart';
import '../../data/course_models.dart';
import '../../data/courses_repository.dart';
import '../../data/start_item_payload.dart';
import '../course_button.dart';
import '../course_styles.dart';

/// A swatch's tint (unit/chip fill), border and text colors. Hex values
/// mirror ally-web's `artifact-marker/artifactSwatches.ts` 1:1, so a
/// label's color reads the same on both platforms.
class _Swatch {
  const _Swatch({required this.tint, required this.border, required this.text});

  final Color tint;
  final Color border;
  final Color text;
}

const _swatches = <String, _Swatch>{
  'amber': _Swatch(tint: Color(0xFFFEF3C7), border: Color(0xFFD97706), text: Color(0xFF78350F)),
  'teal': _Swatch(tint: Color(0xFFCCFBF1), border: Color(0xFF0D9488), text: Color(0xFF134E4A)),
  'violet': _Swatch(tint: Color(0xFFEDE9FE), border: Color(0xFF7C3AED), text: Color(0xFF4C1D95)),
  'rose': _Swatch(tint: Color(0xFFFFE4E6), border: Color(0xFFE11D48), text: Color(0xFF881337)),
  'blue': _Swatch(tint: Color(0xFFDBEAFE), border: Color(0xFF2563EB), text: Color(0xFF1E3A8A)),
  'green': _Swatch(tint: Color(0xFFDCFCE7), border: Color(0xFF16A34A), text: Color(0xFF14532D)),
  'orange': _Swatch(tint: Color(0xFFFFEDD5), border: Color(0xFFEA580C), text: Color(0xFF7C2D12)),
  'slate': _Swatch(tint: Color(0xFFE2E8F0), border: Color(0xFF475569), text: Color(0xFF1E293B)),
};

/// ally-web's `ARTIFACT_VERDICT_TOKENS` — a unit's background once graded,
/// worst-verdict-first so any miss reads as an error at a glance.
const _verdictFound = _Swatch(tint: Color(0xFFDCFCE7), border: Color(0xFF16A34A), text: Color(0xFF14532D));
const _verdictMissed = _Swatch(tint: Color(0xFFFEF3C7), border: Color(0xFFD97706), text: Color(0xFF78350F));
const _verdictNotHere = _Swatch(tint: Color(0xFFFEE2E2), border: Color(0xFFDC2626), text: Color(0xFF7F1D1D));

_Swatch _swatchFor(String color) => _swatches[color] ?? _swatches['slate']!;

/// Marking exercise: tap a label to "arm" it, then tap each unit it applies
/// to (arming first costs one tap instead of selecting a unit then a label
/// from a menu, matching ally-web's `AnnotationItemPlayer.tsx`). Local state
/// only until Submit grades the whole set in one round trip — no
/// PENDING_GRADING, no regrade, unlike quiz.
///
/// The answer key is never shown ahead of time (the server never sends a
/// target count, so counting marks can't reveal it either). Once graded,
/// [AnnotationAttemptResult.revealed] decides whether misses and the
/// author's notes are shown; until then only the learner's own marks come
/// back scored. Retry resets local state only — same artifact, no re-POST —
/// and is offered only while something is still worth discovering: not
/// once the key is revealed (nothing left to find) or attempts run out.
///
/// New Flutter support for a type ally-be and ally-web already carry
/// end-to-end; there is no RN source to port from.
class AnnotationArtifactPlayer extends ConsumerStatefulWidget {
  const AnnotationArtifactPlayer({
    super.key,
    required this.payload,
    required this.itemId,
    required this.alreadyCompleted,
    required this.onCompleted,
    required this.onRequestNext,
  });

  final StartItemPayload payload;
  final String itemId;
  final bool alreadyCompleted;
  final void Function(TrackItemCompletionResult result) onCompleted;
  final VoidCallback onRequestNext;

  @override
  ConsumerState<AnnotationArtifactPlayer> createState() => _AnnotationArtifactPlayerState();
}

class _AnnotationArtifactPlayerState extends ConsumerState<AnnotationArtifactPlayer> {
  late final SanitizedAnnotation _annotation = widget.payload.annotation!;
  List<AnnotationMark> _marks = [];
  String? _armedLabelId;
  late AnnotationAttemptResult? _result = widget.payload.annotationLastResult;
  bool _isSubmitting = false;
  bool _submitFailed = false;

  bool get _locked => _result != null || widget.alreadyCompleted;
  bool get _revealed => _result?.revealed ?? false;
  int get _attemptsUsed => _result?.attemptsUsed ?? widget.payload.attemptsUsed ?? 0;
  int? get _maxAttempts => widget.payload.maxAttempts ?? _annotation.maxAttempts;

  bool get _canRetry {
    final result = _result;
    if (result == null || result.passed || _revealed) return false;
    final max = _maxAttempts;
    return max == null || _attemptsUsed < max;
  }

  List<AnnotationResultEntry> _entriesForUnit(String unitId) =>
      (_result?.entries ?? const <AnnotationResultEntry>[]).where((e) => e.unitId == unitId).toList();

  void _armLabel(String labelId) {
    if (_locked) return;
    setState(() => _armedLabelId = _armedLabelId == labelId ? null : labelId);
  }

  void _toggleUnit(String unitId) {
    if (_locked) return;
    final labelId = _armedLabelId;
    if (labelId == null) return;
    setState(() {
      final index = _marks.indexWhere((m) => m.unitId == unitId && m.labelId == labelId);
      if (index >= 0) {
        _marks.removeAt(index);
      } else {
        _marks.add(AnnotationMark(unitId: unitId, labelId: labelId));
      }
    });
  }

  Future<void> _handleSubmit() async {
    if (_isSubmitting || _marks.isEmpty || _locked) return;
    setState(() {
      _isSubmitting = true;
      _submitFailed = false;
    });
    try {
      final result = await ref
          .read(coursesRepositoryProvider)
          .submitAnnotationAttempt(itemId: widget.itemId, marks: _marks);
      if (!mounted) return;
      setState(() => _result = result);
      if (result.itemCompleted) {
        widget.onCompleted(annotationCompletionOf(result));
      }
    } catch (_) {
      if (mounted) setState(() => _submitFailed = true);
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  void _handleRetry() {
    setState(() {
      _result = null;
      _marks = [];
      _armedLabelId = null;
      _submitFailed = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final result = _result;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (_annotation.intro != null) ...[
          Text(_annotation.intro!, style: CourseText.serif(CourseType.bodyMedium, AppColors.mediumEmphasis)),
          const SizedBox(height: 12),
        ],
        if (result == null) ..._buildMarkingHeader(),
        _buildLabelPalette(),
        const SizedBox(height: 12),
        _buildUnitList(),
        const SizedBox(height: 16),
        if (result == null) _buildSubmitArea() else _buildResults(result),
      ],
    );
  }

  List<Widget> _buildMarkingHeader() {
    final max = _maxAttempts;
    return [
      Text(
        ref.t('courses.annotation.instructions'),
        style: CourseText.serif(CourseType.bodyMedium, AppColors.highEmphasis, weight: FontWeight.w500),
      ),
      if (_annotation.falsePositivePenalty > 0) ...[
        const SizedBox(height: 4),
        Text(
          ref.t('courses.annotation.instructionsPenalty'),
          style: CourseText.serif(CourseType.bodySmall, AppColors.mediumEmphasis),
        ),
      ],
      const SizedBox(height: 4),
      Text(
        max == null
            ? ref.t('courses.annotation.unlimitedAttempts')
            : ref.t('courses.annotation.attemptsUsed', {'used': _attemptsUsed, 'max': max}),
        style: CourseText.roboto(CourseType.bodyTiny, AppColors.lowEmphasis),
      ),
      const SizedBox(height: 12),
    ];
  }

  Widget _buildLabelPalette() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          ref.t('courses.annotation.labelsHeading'),
          style: CourseText.roboto(CourseType.bodyTiny, AppColors.mediumEmphasis, weight: FontWeight.w500),
        ),
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [for (final label in _annotation.labels) _buildLabelChip(label)],
        ),
      ],
    );
  }

  Widget _buildLabelChip(AnnotationLabel label) {
    final armed = _armedLabelId == label.id;
    final swatch = _swatchFor(label.color);
    final enabled = !_locked;
    return Semantics(
      key: Key('annotation-label-${label.id}'),
      button: true,
      enabled: enabled,
      selected: armed,
      label: label.text,
      excludeSemantics: true,
      child: InkWell(
        key: Key('annotation-label-tap-${label.id}'),
        borderRadius: BorderRadius.circular(999),
        onTap: enabled ? () => _armLabel(label.id) : null,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: armed ? swatch.tint : Colors.white,
            border: Border.all(color: armed ? swatch.border : AppColors.strokePrimary, width: armed ? 1.5 : 1),
            borderRadius: BorderRadius.circular(999),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 10,
                height: 10,
                decoration: BoxDecoration(color: swatch.border, shape: BoxShape.circle),
              ),
              const SizedBox(width: 6),
              Text(
                label.text,
                style: CourseText.serif(CourseType.bodySmall, AppColors.highEmphasis, weight: FontWeight.w500),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildUnitList() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < _annotation.units.length; i++) ...[
          if (i > 0) const SizedBox(height: 8),
          _buildUnitRow(_annotation.units[i], i),
        ],
      ],
    );
  }

  Widget _buildUnitRow(AnnotationUnit unit, int index) {
    final marksOnUnit = _marks.where((m) => m.unitId == unit.id).toList();
    final entriesOnUnit = _entriesForUnit(unit.id);
    final graded = _result != null;

    // Worst-first so any error reads as an error at a glance.
    _Swatch? rowTint;
    if (graded) {
      if (entriesOnUnit.any((e) => e.verdict == 'NOT_HERE')) {
        rowTint = _verdictNotHere;
      } else if (entriesOnUnit.any((e) => e.verdict == 'MISSED')) {
        rowTint = _verdictMissed;
      } else if (entriesOnUnit.any((e) => e.verdict == 'FOUND')) {
        rowTint = _verdictFound;
      }
    } else if (marksOnUnit.isNotEmpty) {
      final label = _annotation.labels.firstWhere(
        (l) => l.id == marksOnUnit.first.labelId,
        orElse: () => _annotation.labels.first,
      );
      rowTint = _swatchFor(label.color);
    }

    final prefix = unit.speaker ?? '${index + 1}';

    return Semantics(
      key: Key('annotation-unit-semantics-${unit.id}'),
      button: !_locked && _armedLabelId != null,
      excludeSemantics: true,
      child: InkWell(
        key: Key('annotation-unit-${unit.id}'),
        borderRadius: BorderRadius.circular(10),
        onTap: !_locked && _armedLabelId != null ? () => _toggleUnit(unit.id) : null,
        child: Container(
          width: double.infinity,
          constraints: const BoxConstraints(minHeight: 44),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: rowTint?.tint ?? Colors.white,
            border: Border.all(color: rowTint?.border ?? AppColors.strokePrimary),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 56,
                    child: Text(
                      prefix,
                      style: CourseText.roboto(CourseType.bodyTiny, AppColors.mediumEmphasis, weight: FontWeight.w500),
                    ),
                  ),
                  Expanded(
                    child: Text(unit.text, style: CourseText.serif(CourseType.bodyMedium, AppColors.highEmphasis)),
                  ),
                ],
              ),
              if (!graded && marksOnUnit.isNotEmpty) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [for (final mark in marksOnUnit) _buildMarkChip(unit, mark)],
                ),
              ],
              if (graded && entriesOnUnit.isNotEmpty) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [for (final entry in entriesOnUnit) _buildVerdictChip(entry)],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMarkChip(AnnotationUnit unit, AnnotationMark mark) {
    final label = _annotation.labels.firstWhere(
      (l) => l.id == mark.labelId,
      orElse: () => AnnotationLabel(id: mark.labelId, text: mark.labelId, color: 'slate'),
    );
    final swatch = _swatchFor(label.color);
    return Semantics(
      button: true,
      label: label.text,
      excludeSemantics: true,
      child: GestureDetector(
        key: Key('annotation-mark-chip-${unit.id}-${mark.labelId}'),
        onTap: _locked ? null : () => _toggleUnit(unit.id),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(color: swatch.tint, borderRadius: BorderRadius.circular(6)),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(label.text, style: CourseText.roboto(CourseType.bodyTiny, swatch.text, weight: FontWeight.w500)),
              const SizedBox(width: 4),
              Icon(Icons.close, size: 12, color: swatch.text),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildVerdictChip(AnnotationResultEntry entry) {
    final label = _annotation.labels.firstWhere(
      (l) => l.id == entry.labelId,
      orElse: () => AnnotationLabel(id: entry.labelId, text: entry.labelId, color: 'slate'),
    );
    final swatch = switch (entry.verdict) {
      'FOUND' => _verdictFound,
      'MISSED' => _verdictMissed,
      _ => _verdictNotHere,
    };
    final verdictText = switch (entry.verdict) {
      'FOUND' => ref.t('courses.annotation.verdictFound'),
      'MISSED' => ref.t('courses.annotation.verdictMissed'),
      _ => ref.t('courses.annotation.verdictNotHere'),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: swatch.tint, borderRadius: BorderRadius.circular(6)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            '${label.text} · $verdictText',
            style: CourseText.roboto(CourseType.bodyTiny, swatch.text, weight: FontWeight.w500),
          ),
          if (entry.note != null && entry.note!.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(entry.note!, style: CourseText.roboto(CourseType.bodyTiny, swatch.text)),
            ),
        ],
      ),
    );
  }

  Widget _buildSubmitArea() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_submitFailed) ...[
          Semantics(
            liveRegion: true,
            child: Text(
              ref.t('courses.annotation.submitFailed'),
              textAlign: TextAlign.center,
              style: CourseText.serif(CourseType.bodyMedium, AppColors.mediumEmphasis),
            ),
          ),
          const SizedBox(height: 8),
        ],
        Text(
          ref.t('courses.annotation.markedCount', {'count': _marks.length}),
          style: CourseText.roboto(CourseType.bodyTiny, AppColors.lowEmphasis),
        ),
        const SizedBox(height: 8),
        CourseButton(
          key: const Key('annotation-submit'),
          label: ref.t('courses.annotation.submit'),
          isDisabled: _marks.isEmpty || widget.alreadyCompleted,
          isLoading: _isSubmitting,
          onPressed: _handleSubmit,
        ),
      ],
    );
  }

  Widget _buildResults(AnnotationAttemptResult result) {
    return Container(
      key: const Key('annotation-results'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.strokePrimary, width: 1.5),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                '${result.scorePct}%',
                style: CourseText.serifMedium(CourseType.bodyLarge, AppColors.highEmphasis, weight: FontWeight.w500),
              ),
              const SizedBox(width: 10),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                decoration: BoxDecoration(
                  color: result.passed ? AppColors.green50 : AppColors.red50,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  result.passed ? ref.t('courses.annotation.passed') : ref.t('courses.annotation.notPassed'),
                  style: CourseText.serifMedium(
                    CourseType.bodySmall,
                    result.passed ? AppColors.green800 : AppColors.red600,
                    weight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            [
              ref.t('courses.annotation.tallyFound', {'count': result.found}),
              if (result.revealed) ref.t('courses.annotation.tallyMissed', {'count': result.missed ?? 0}),
              if (result.notHere > 0) ref.t('courses.annotation.tallyNotHere', {'count': result.notHere}),
            ].join(' · '),
            style: CourseText.roboto(CourseType.bodySmall, AppColors.mediumEmphasis),
          ),
          if (!result.revealed) ...[
            const SizedBox(height: 4),
            Text(
              ref.t('courses.annotation.keyHidden'),
              style: CourseText.roboto(CourseType.bodyTiny, AppColors.lowEmphasis),
            ),
          ],
          if (_maxAttempts != null) ...[
            const SizedBox(height: 4),
            Text(
              ref.t('courses.annotation.attemptsUsed', {'used': result.attemptsUsed, 'max': _maxAttempts}),
              style: CourseText.roboto(CourseType.bodyTiny, AppColors.lowEmphasis),
            ),
          ],
          const SizedBox(height: 16),
          if (!_canRetry && result.passed)
            CourseButton(
              key: const Key('annotation-continue'),
              label: ref.t('courses.annotation.continue'),
              onPressed: widget.onRequestNext,
            )
          else if (_canRetry)
            CourseButton(
              key: const Key('annotation-retry'),
              label: ref.t('courses.annotation.retry'),
              variant: CourseButtonVariant.secondary,
              onPressed: _handleRetry,
            ),
        ],
      ),
    );
  }
}
