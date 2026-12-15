import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/translate_ref.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_fonts.dart';
import '../data/auth_repository.dart';

/// Asks which organisation to sign in to when the email has an Ally account
/// in more than one (ally-be docs/multi-org-login.md). Same picker as the
/// helpline's `OrgPickerHost`.
///
/// Call via [show]: the chosen organisation, or null when the person
/// cancels (they stay on the sign-in screen, signed out).
class OrgPickerSheet extends ConsumerWidget {
  const OrgPickerSheet({super.key, required this.organisations});

  final List<OrgChoice> organisations;

  static Future<OrgChoice?> show(BuildContext context, List<OrgChoice> organisations) {
    return showModalBottomSheet<OrgChoice>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => OrgPickerSheet(organisations: organisations),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.8),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                ref.t('auth.orgPicker.title'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontFamily: AppFonts.ibmPlexSerifMedium, fontSize: 22, color: AppColors.onSurface),
              ),
              const SizedBox(height: 8),
              Text(
                ref.t('auth.orgPicker.subtitle'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontFamily: AppFonts.robotoRegular, fontSize: 14, color: AppColors.onSurfaceVariant),
              ),
              const SizedBox(height: 20),
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: organisations.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, i) {
                    final org = organisations[i];
                    return Material(
                      color: AppColors.surface,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: const BorderSide(color: AppColors.surfaceContainerHighest),
                      ),
                      child: InkWell(
                        key: Key('org-picker-${org.tenantId}'),
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => Navigator.of(context).pop(org),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  org.name,
                                  style: const TextStyle(
                                    fontFamily: AppFonts.robotoRegular,
                                    fontSize: 16,
                                    color: AppColors.onSurface,
                                  ),
                                ),
                              ),
                              const Icon(Icons.chevron_right, color: AppColors.onSurfaceVariant),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: Text(
                  ref.t('auth.orgPicker.cancel'),
                  style: const TextStyle(fontFamily: AppFonts.robotoRegular, fontSize: 14, color: AppColors.onSurfaceVariant),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
