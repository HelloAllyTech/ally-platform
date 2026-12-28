import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/translate_ref.dart';
import '../../../core/theme/app_colors.dart';
import '../../courses/presentation/course_button.dart';
import '../../courses/presentation/course_styles.dart';
import '../data/learner_tours.dart';

/// A short first-time tour (OPP-0508): a few cards with Back / Next, Skip
/// and Got it, over a dimmed screen. Draws nothing unless this learner has
/// not seen [tourKey] yet (pass null while the screen is not ready). Skip,
/// tapping outside and the back button all count as seen, like Got it.
class LearnerTourOverlay extends ConsumerStatefulWidget {
  const LearnerTourOverlay({super.key, required this.tourKey});

  final String? tourKey;

  @override
  ConsumerState<LearnerTourOverlay> createState() => _LearnerTourOverlayState();
}

class _LearnerTourOverlayState extends ConsumerState<LearnerTourOverlay> {
  int _index = 0;

  @override
  void didUpdateWidget(LearnerTourOverlay oldWidget) {
    super.didUpdateWidget(oldWidget);
    // A different tour (the next item is another kind) starts at card one.
    if (oldWidget.tourKey != widget.tourKey) _index = 0;
  }

  @override
  Widget build(BuildContext context) {
    final tourKey = widget.tourKey;
    if (tourKey == null || !ref.watch(learnerTourOpenProvider(tourKey))) return const SizedBox.shrink();
    final steps = tourStepKeys(tourKey)!;
    final index = _index.clamp(0, steps.length - 1);
    final step = steps[index];
    final isFirst = index == 0;
    final isLast = index == steps.length - 1;
    void close() => ref.read(learnerToursProvider.notifier).markSeen(tourKey);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) close();
      },
      child: GestureDetector(
        key: const Key('learner-tour-scrim'),
        behavior: HitTestBehavior.opaque,
        onTap: close,
        child: Container(
          color: AppColors.blackTransparent50,
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: GestureDetector(
            // Taps on the card stay on the card.
            onTap: () {},
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 360),
              child: Container(
                key: const Key('learner-tour'),
                width: double.infinity,
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      ref.t('$step.title'),
                      style: CourseText.serifMedium(CourseType.bodyLarge, AppColors.highEmphasis, weight: FontWeight.w500),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      ref.t('$step.body'),
                      style: CourseText.roboto(CourseType.bodyMedium, AppColors.mediumEmphasis),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      ref.t('learnerTour.stepOf', {'current': index + 1, 'total': steps.length}),
                      style: CourseText.roboto(CourseType.bodySmall, AppColors.mediumEmphasis),
                    ),
                    const SizedBox(height: 20),
                    Row(
                      children: [
                        Expanded(
                          child: CourseButton(
                            key: Key(isFirst ? 'learner-tour-skip' : 'learner-tour-back'),
                            variant: CourseButtonVariant.secondary,
                            label: ref.t(isFirst ? 'learnerTour.skip' : 'learnerTour.back'),
                            onPressed: isFirst ? close : () => setState(() => _index = index - 1),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: CourseButton(
                            key: const Key('learner-tour-next'),
                            label: ref.t(isLast ? 'learnerTour.done' : 'learnerTour.next'),
                            onPressed: isLast ? close : () => setState(() => _index = index + 1),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
