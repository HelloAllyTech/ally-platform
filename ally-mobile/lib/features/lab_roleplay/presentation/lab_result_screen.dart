import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/translate_ref.dart';
import '../../../core/theme/app_colors.dart';
import '../../simulations/data/simulations_repository.dart';
import '../data/lab_roleplay_models.dart';
import '../data/lab_roleplay_repository.dart';
import 'lab_debrief_section.dart';
import 'lab_strings.dart';

/// How often, and how long, the results are asked for while the call's
/// report is still on its way (the worker sends it once the room closes).
const labResultPollEvery = Duration(seconds: 3);
const labResultPollFor = Duration(seconds: 90);

/// A Lab roleplay call's results: the score (average level × 25; capped at 49
/// when the safety step was missed, with why), each focus skill's level with
/// the counselor's own words as evidence, the safety line, the debrief
/// (unless the roleplay's debrief is off), and the conversation with the
/// coach's notes.
class LabResultScreen extends ConsumerStatefulWidget {
  const LabResultScreen({super.key, required this.scenarioSessionId});

  final String scenarioSessionId;

  @override
  ConsumerState<LabResultScreen> createState() => _LabResultScreenState();
}

class _LabResultScreenState extends ConsumerState<LabResultScreen> {
  LabResult? _result;
  bool _failed = false;
  bool _gaveUp = false;
  Timer? _poll;
  final Stopwatch _since = Stopwatch()..start();

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    _poll?.cancel();
    try {
      final result = await ref.read(labRoleplayRepositoryProvider).getResult(widget.scenarioSessionId);
      if (!mounted) return;
      setState(() {
        _result = result;
        _failed = false;
      });
      if (result.status == LabResultStatus.pending) {
        if (_since.elapsed < labResultPollFor) {
          _poll = Timer(labResultPollEvery, () => unawaited(_load()));
        } else {
          setState(() => _gaveUp = true);
        }
      } else {
        // The score now drives the Simulations list's completion badge.
        ref.invalidate(scenariosProvider);
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final result = _result;
    return Scaffold(
      appBar: AppBar(title: const Text(LabStrings.results)),
      body: SafeArea(child: _body(result)),
    );
  }

  Widget _body(LabResult? result) {
    if (result == null || result.status == LabResultStatus.pending) {
      final waitingTooLong = _gaveUp || _failed;
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (!waitingTooLong) const CircularProgressIndicator(),
              const SizedBox(height: 16),
              Text(waitingTooLong ? LabStrings.stillPreparing : LabStrings.preparing, textAlign: TextAlign.center),
              if (waitingTooLong) ...[
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () {
                    setState(() {
                      _gaveUp = false;
                      _failed = false;
                    });
                    _since
                      ..reset()
                      ..start();
                    unawaited(_load());
                  },
                  child: const Text(LabStrings.refresh),
                ),
              ],
            ],
          ),
        ),
      );
    }
    if (result.status == LabResultStatus.abandoned) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(LabStrings.notJoined, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              TextButton(onPressed: () => context.pop(), child: const Text(LabStrings.done)),
            ],
          ),
        ),
      );
    }
    // An assessment whose results are withheld from the learner: no score,
    // levels or coach notes, just that it was submitted (the Simulation
    // feedback screen's copy).
    if (result.resultsHidden) {
      return Center(
        key: const Key('lab-result-assessment-submitted'),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.check_circle, color: AppColors.success, size: 48),
              const SizedBox(height: 16),
              Text(
                ref.t('postSim.assessment.submittedTitle'),
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 8),
              Text(ref.t('postSim.assessment.submittedBody'), textAlign: TextAlign.center),
              const SizedBox(height: 24),
              FilledButton(onPressed: () => context.pop(), child: Text(ref.t('postSim.assessment.continue'))),
            ],
          ),
        ),
      );
    }
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(result.title, style: theme.textTheme.titleLarge),
        const SizedBox(height: 16),
        Text(LabStrings.score, style: theme.textTheme.labelLarge),
        Text(
          result.score == null ? '—' : result.score!.round().toString(),
          style: theme.textTheme.displaySmall?.copyWith(
            color: result.capped ? AppColors.error : null,
          ),
        ),
        if (result.capReason != null) ...[
          const SizedBox(height: 8),
          Text(result.capReason!, style: const TextStyle(color: AppColors.error)),
        ],
        const SizedBox(height: 20),
        Text(LabStrings.safety, style: theme.textTheme.titleMedium),
        const SizedBox(height: 4),
        Row(
          children: [
            Icon(
              result.safetyAsked ? Icons.check_circle : Icons.error_outline,
              color: result.safetyAsked ? AppColors.success : AppColors.error,
              size: 20,
            ),
            const SizedBox(width: 8),
            Expanded(child: Text(result.safetyLine ?? '—')),
          ],
        ),
        if (result.skills.isNotEmpty) ...[
          const SizedBox(height: 24),
          Text(LabStrings.levels, style: theme.textTheme.titleMedium),
          for (final skill in result.skills) _SkillCard(skill: skill),
        ],
        // The debrief comes after the score and the levels, and fills in when
        // it is ready. None when the roleplay's debrief is off.
        if (result.debrief) ...[
          const SizedBox(height: 24),
          LabDebriefSection(scenarioSessionId: widget.scenarioSessionId, bleed: 20),
        ],
        if (result.transcript.isNotEmpty) ...[
          const SizedBox(height: 24),
          Text(LabStrings.transcript, style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          ..._conversation(result, theme),
        ],
        const SizedBox(height: 24),
        FilledButton(onPressed: () => context.pop(), child: const Text(LabStrings.done)),
      ],
    );
  }

  /// The conversation with each coach note placed after the turn it was about.
  List<Widget> _conversation(LabResult result, ThemeData theme) {
    final widgets = <Widget>[];
    final notes = [...result.coachNotes]..sort((a, b) => a.t.compareTo(b.t));
    var next = 0;
    for (final line in result.transcript) {
      while (next < notes.length && notes[next].t <= line.t) {
        widgets.add(_coachNote(notes[next++], theme));
      }
      widgets.add(Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(line.isYou ? LabStrings.you : LabStrings.character, style: theme.textTheme.labelSmall),
            Text(line.text),
          ],
        ),
      ));
    }
    while (next < notes.length) {
      widgets.add(_coachNote(notes[next++], theme));
    }
    return widgets;
  }

  Widget _coachNote(LabCoachNote note, ThemeData theme) => Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: AppColors.warningContainer,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text('${LabStrings.coach}: ${note.text}'),
      );
}

class _SkillCard extends StatelessWidget {
  const _SkillCard({required this.skill});

  final LabSkillResult skill;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(top: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(skill.name, style: theme.textTheme.titleSmall),
            Text(LabStrings.level(skill.level, skill.levelName), style: theme.textTheme.bodySmall),
            if (skill.shown.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(LabStrings.shown, style: theme.textTheme.labelMedium),
              for (final item in skill.shown) Text('• $item'),
            ],
            if (skill.missing.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(LabStrings.missing, style: theme.textTheme.labelMedium),
              for (final item in skill.missing) Text('• $item'),
            ],
            if (skill.unhelpful.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(LabStrings.unhelpful, style: theme.textTheme.labelMedium),
              for (final item in skill.unhelpful)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('• ${item.behaviour}'),
                      if (item.quote != null)
                        Text('“${item.quote}”', style: const TextStyle(fontStyle: FontStyle.italic)),
                      if (item.note != null) Text(item.note!, style: theme.textTheme.bodySmall),
                    ],
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
