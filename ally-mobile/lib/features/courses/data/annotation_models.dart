import 'course_models.dart';

/// Models for the `ANNOTATED_ARTIFACT` item type: the learner is shown a
/// real artifact (a call transcript or a prose case note) pre-split into
/// numbered units, and marks units with author-defined labels. Mirrors
/// ally-be's `annotation.type.ts` sanitizer output and ally-web's
/// `types/tracks.ts` (`SanitizedAnnotation`, `AnnotationAttemptResult`).
/// No RN source: this item type never shipped in the archived React Native
/// app, so there is nothing to port from — this is new, additive mobile
/// support for a type the backend and web already carry end-to-end.

/// One pre-segmented line of the artifact. [speaker] is set only for the
/// TRANSCRIPT kind; a DOCUMENT-kind unit is a paragraph with no speaker.
class AnnotationUnit {
  AnnotationUnit({required this.id, this.speaker, required this.text});

  factory AnnotationUnit.fromJson(Map<String, dynamic> json) => AnnotationUnit(
    id: json['id'] as String,
    speaker: json['speaker'] as String?,
    text: json['text'] as String? ?? '',
  );

  final String id;
  final String? speaker;
  final String text;
}

/// An author-defined label the learner can apply to a unit, e.g. "Active
/// listening" or "Missed opportunity". [color] is one of the backend's
/// `AnnotationSwatch` values (`amber`, `teal`, `violet`, `rose`, `blue`,
/// `green`, `orange`, `slate`) — an unrecognised value reads as `slate`.
class AnnotationLabel {
  AnnotationLabel({required this.id, required this.text, this.description, required this.color});

  factory AnnotationLabel.fromJson(Map<String, dynamic> json) => AnnotationLabel(
    id: json['id'] as String,
    text: json['text'] as String? ?? '',
    description: json['description'] as String?,
    color: json['color'] as String? ?? 'slate',
  );

  final String id;
  final String text;
  final String? description;
  final String color;
}

/// One (unit, label) pair the learner has marked — RN-less equivalent of
/// ally-web's `AnnotationMarkInput`. The server collapses duplicates, so no
/// client-side dedup is needed beyond the local toggle in the player.
class AnnotationMark {
  AnnotationMark({required this.unitId, required this.labelId});

  Map<String, dynamic> toJson() => {'unitId': unitId, 'labelId': labelId};

  final String unitId;
  final String labelId;
}

/// The server's verdict on one marked (unit, label) pair. [note] (the
/// author's teaching note) is present only once the key is revealed.
class AnnotationResultEntry {
  AnnotationResultEntry({
    required this.unitId,
    required this.labelId,
    required this.verdict,
    required this.points,
    this.note,
  });

  factory AnnotationResultEntry.fromJson(Map<String, dynamic> json) => AnnotationResultEntry(
    unitId: json['unitId'] as String,
    labelId: json['labelId'] as String,
    verdict: json['verdict'] as String? ?? 'NOT_HERE',
    points: (json['points'] as num?)?.toInt() ?? 0,
    note: json['note'] as String?,
  );

  final String unitId;
  final String labelId;

  /// 'FOUND' | 'MISSED' | 'NOT_HERE'.
  final String verdict;
  final int points;
  final String? note;
}

/// Response to `POST .../annotation-attempts` — mirrors ally-be's
/// `AnnotationAttemptResult`. Flat completion fields (`itemCompleted` etc.),
/// same convention as `QuizAttemptResult`, not a nested `completion` object
/// like article/bucket-sort. Grading is always synchronous: no
/// PENDING_GRADING status and no regrade endpoint, unlike quiz.
class AnnotationAttemptResult {
  AnnotationAttemptResult({
    required this.attemptId,
    required this.attemptNumber,
    required this.scorePct,
    required this.passed,
    required this.passScore,
    required this.attemptsUsed,
    required this.maxAttempts,
    required this.revealed,
    required this.found,
    required this.notHere,
    this.missed,
    this.pointsAwarded,
    this.pointsPossible,
    required this.entries,
    required this.itemCompleted,
    required this.sectionCompleted,
    required this.trackCompleted,
  });

  factory AnnotationAttemptResult.fromJson(Map<String, dynamic> json) => AnnotationAttemptResult(
    attemptId: json['attemptId'] as String? ?? '',
    attemptNumber: (json['attemptNumber'] as num?)?.toInt() ?? 1,
    scorePct: (json['scorePct'] as num?)?.toInt() ?? 0,
    passed: json['passed'] as bool? ?? false,
    passScore: (json['passScore'] as num?)?.toInt() ?? 0,
    attemptsUsed: (json['attemptsUsed'] as num?)?.toInt() ?? 0,
    maxAttempts: (json['maxAttempts'] as num?)?.toInt(),
    revealed: json['revealed'] as bool? ?? false,
    found: (json['found'] as num?)?.toInt() ?? 0,
    notHere: (json['notHere'] as num?)?.toInt() ?? 0,
    missed: (json['missed'] as num?)?.toInt(),
    pointsAwarded: (json['pointsAwarded'] as num?)?.toInt(),
    pointsPossible: (json['pointsPossible'] as num?)?.toInt(),
    entries: (json['entries'] as List<dynamic>? ?? [])
        .map((e) => AnnotationResultEntry.fromJson(e as Map<String, dynamic>))
        .toList(),
    itemCompleted: json['itemCompleted'] as bool? ?? false,
    sectionCompleted: json['sectionCompleted'] as bool? ?? false,
    trackCompleted: json['trackCompleted'] as bool? ?? false,
  );

  final String attemptId;
  final int attemptNumber;
  final int scorePct;
  final bool passed;
  final int passScore;
  final int attemptsUsed;
  final int? maxAttempts;

  /// Whether the full key (misses + author notes) was included in
  /// [entries] — withheld unless the author set reveal-after-each-attempt,
  /// the learner passed, or they've exhausted their attempts.
  final bool revealed;
  final int found;
  final int notHere;

  /// Present only when [revealed].
  final int? missed;
  final int? pointsAwarded;
  final int? pointsPossible;

  /// Scored (unit, label) pairs. Before [revealed], only the learner's own
  /// marks appear here — never an unmarked miss.
  final List<AnnotationResultEntry> entries;
  final bool itemCompleted;
  final bool sectionCompleted;
  final bool trackCompleted;
}

/// Everything the player needs for one `ANNOTATED_ARTIFACT` item, parsed
/// from `StartItemPayload`'s `annotation` object — kept as one bundle
/// (rather than loose fields) since the player replaces it wholesale on a
/// fresh `startTrackItem` call the way `BucketSortPlayer`'s `_BucketSortData`
/// does.
class SanitizedAnnotation {
  SanitizedAnnotation({
    required this.kind,
    this.intro,
    required this.units,
    required this.labels,
    required this.passScore,
    required this.maxAttempts,
    required this.falsePositivePenalty,
    required this.revealKey,
  });

  factory SanitizedAnnotation.fromJson(Map<String, dynamic> json) {
    final settings = json['settings'] as Map<String, dynamic>? ?? const {};
    return SanitizedAnnotation(
      kind: json['kind'] as String? ?? 'DOCUMENT',
      intro: json['intro'] as String?,
      units: (json['units'] as List<dynamic>? ?? [])
          .map((e) => AnnotationUnit.fromJson(e as Map<String, dynamic>))
          .toList(),
      labels: (json['labels'] as List<dynamic>? ?? [])
          .map((e) => AnnotationLabel.fromJson(e as Map<String, dynamic>))
          .toList(),
      passScore: (settings['passScore'] as num?)?.toInt() ?? 0,
      maxAttempts: (settings['maxAttempts'] as num?)?.toInt(),
      falsePositivePenalty: (settings['falsePositivePenalty'] as num?)?.toInt() ?? 0,
      revealKey: settings['revealKey'] as String? ?? 'after_pass_or_last_attempt',
    );
  }

  /// 'TRANSCRIPT' (speaker turns) or 'DOCUMENT' (prose split on blank lines).
  final String kind;
  final String? intro;
  final List<AnnotationUnit> units;
  final List<AnnotationLabel> labels;
  final int passScore;
  final int? maxAttempts;

  /// Points deducted per mark on a line the key doesn't target. Shown to
  /// the learner up front so a 0 reads as "no penalty" rather than omitted.
  final int falsePositivePenalty;

  /// 'after_each_attempt' or 'after_pass_or_last_attempt' — never read
  /// directly by the player; [AnnotationAttemptResult.revealed] already
  /// applies it server-side.
  final String revealKey;
}

/// RN-less equivalent of `TrackItemCompletionResult` reuse: annotation
/// completion rides the flat fields on [AnnotationAttemptResult] itself, so
/// no separate wrapper is needed — this helper just builds one for
/// [CoursesRepository]'s callers to hand to `onCompleted`.
TrackItemCompletionResult annotationCompletionOf(AnnotationAttemptResult result) =>
    TrackItemCompletionResult(
      completed: result.itemCompleted,
      sectionCompleted: result.sectionCompleted,
      trackCompleted: result.trackCompleted,
    );
