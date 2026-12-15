import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_fonts.dart';
import 'lab_strings.dart';

/// The character's portrait on the Lab join and call screens: the roleplay's
/// studio picture in a circle, or its initials while the picture loads or
/// when it has none. A ring shows while the character is speaking.
class LabPortrait extends StatelessWidget {
  const LabPortrait({
    super.key,
    required this.title,
    this.bytes,
    this.size = 96,
    this.speaking = false,
  });

  /// The roleplay's title ("Priya, after the move"); the character's name is
  /// the part before the first comma.
  final String title;
  final Uint8List? bytes;
  final double size;
  final bool speaking;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final ring = (size * 0.05).clamp(2.0, 4.0);
    final picture = bytes;
    final name = labCharacterName(title);
    return Semantics(
      label: LabStrings.portraitOf(name),
      image: true,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        width: size + ring * 2,
        height: size + ring * 2,
        padding: EdgeInsets.all(ring),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: speaking ? AppColors.primary : Colors.transparent,
        ),
        child: ExcludeSemantics(
          child: ClipOval(
            child: picture != null
                ? Image.memory(
                    picture,
                    width: size,
                    height: size,
                    fit: BoxFit.cover,
                    gaplessPlayback: true,
                    errorBuilder: (_, _, _) => _initials(scheme, name),
                  )
                : _initials(scheme, name),
          ),
        ),
      ),
    );
  }

  Widget _initials(ColorScheme scheme, String name) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        color: scheme.primaryContainer,
        child: Text(
          labInitials(name),
          style: TextStyle(
            fontSize: size * 0.36,
            fontFamily: AppFonts.replayProBold,
            fontWeight: FontWeight.w700,
            color: scheme.onPrimaryContainer,
          ),
        ),
      );
}

/// The character's name: the title up to its first comma
/// ("Priya, after the move" → "Priya"), as the web call screen shows it.
String labCharacterName(String title) {
  final name = title.split(',').first.trim();
  return name.isEmpty ? title.trim() : name;
}

/// Up to two initials ("Priya" → "P", "Asha Rao" → "AR"); `?` for no name.
String labInitials(String name) {
  final words = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).take(2);
  if (words.isEmpty) return '?';
  return words.map((w) => w.characters.first.toUpperCase()).join();
}
