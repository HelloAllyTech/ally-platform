import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/widgets/ask_ai_chat/ask_ai_chat.dart';
import '../../simulations/presentation/widgets/feedback/debrief_tab.dart';

/// The debrief on a Lab roleplay's results screen, under the score and the
/// skills report: the debrief engine's own view of the session, in its own
/// states and cards ([DebriefTab]) — working while it is written (a minute or
/// two), then the debrief, with Ask Ally and the support lines as after any
/// roleplay. Its cards scroll inside a box most of the screen tall, so they
/// keep their own scroll and the docked Ask Ally composer.
class LabDebriefSection extends ConsumerStatefulWidget {
  const LabDebriefSection({super.key, required this.scenarioSessionId, this.bleed = 0});

  final String scenarioSessionId;

  /// The horizontal padding of the list it sits in: the debrief spans it, so
  /// its cards are as wide as after any other roleplay.
  final double bleed;

  @override
  ConsumerState<LabDebriefSection> createState() => _LabDebriefSectionState();
}

class _LabDebriefSectionState extends ConsumerState<LabDebriefSection> {
  late final AskAiChatController _chat = AskAiChatController.lazy(
    api: () => ref.read(askAiChatApiProvider),
    sessionId: widget.scenarioSessionId,
  );

  @override
  void dispose() {
    _chat.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.sizeOf(context).height * 0.8;
    return LayoutBuilder(
      builder: (context, constraints) => SizedBox(
        key: const Key('lab-debrief'),
        height: height,
        child: OverflowBox(
          minWidth: constraints.maxWidth + 2 * widget.bleed,
          maxWidth: constraints.maxWidth + 2 * widget.bleed,
          child: _debrief(),
        ),
      ),
    );
  }

  Widget _debrief() {
    return DebriefTab(
      chat: _chat,
      sessionId: widget.scenarioSessionId,
      // A Lab call has no simulation summary (and no older note): once the
      // debrief engine says none is coming, one calm line says so.
      summary: null,
      retryLimitReached: true,
    );
  }
}
