/// Mirrors ally-mobile (React Native)'s `src/types/courses.ts` — Track 2.0
/// learner types. Only the fields the ported screens actually use are
/// modeled; the RN type file has more (discussion flags) that later
/// screens will need as they're ported.
enum TrackItemType {
  roleplay,
  caseItem,
  quiz,
  article,
  video,
  journal,
  game,
  branchingScenario,
  bucketSort,
  annotatedArtifact,
  unknown,
}

TrackItemType trackItemTypeFromString(String? value) {
  switch (value) {
    case 'ROLEPLAY':
      return TrackItemType.roleplay;
    case 'CASE':
      return TrackItemType.caseItem;
    case 'QUIZ':
      return TrackItemType.quiz;
    case 'ARTICLE':
      return TrackItemType.article;
    case 'VIDEO':
      return TrackItemType.video;
    case 'JOURNAL':
      return TrackItemType.journal;
    case 'GAME':
      return TrackItemType.game;
    case 'BRANCHING_SCENARIO':
      return TrackItemType.branchingScenario;
    case 'BUCKET_SORT':
      return TrackItemType.bucketSort;
    case 'ANNOTATED_ARTIFACT':
      return TrackItemType.annotatedArtifact;
    default:
      return TrackItemType.unknown;
  }
}

enum TrackItemStatus { locked, unlocked, completed, unknown }

TrackItemStatus trackItemStatusFromString(String? value) {
  switch (value) {
    case 'LOCKED':
      return TrackItemStatus.locked;
    case 'UNLOCKED':
      return TrackItemStatus.unlocked;
    case 'COMPLETED':
      return TrackItemStatus.completed;
    default:
      return TrackItemStatus.unknown;
  }
}

/// Mirrors ally-mobile (React Native)'s `TrackItemCompletionResult` — the
/// shape every completion-triggering endpoint returns (article read, video
/// progress, journal submit, a game's initial payload, a quiz attempt).
/// `unlockedItemIds` isn't modeled: this scoped port's `CourseItemPlayerScreen`
/// has no track-wide navigation/unlock-gating of its own to feed it (see the
/// full-app audit's "CourseItemPlayerScreen track-level navigation" item).
class TrackItemCompletionResult {
  TrackItemCompletionResult({
    required this.completed,
    required this.sectionCompleted,
    required this.trackCompleted,
  });

  factory TrackItemCompletionResult.fromJson(Map<String, dynamic> json) =>
      TrackItemCompletionResult(
        completed: json['completed'] as bool? ?? false,
        sectionCompleted: json['sectionCompleted'] as bool? ?? false,
        trackCompleted: json['trackCompleted'] as bool? ?? false,
      );

  final bool completed;
  final bool sectionCompleted;
  final bool trackCompleted;
}

class TrackListItem {
  TrackListItem({
    required this.id,
    required this.title,
    required this.description,
    required this.coverImageUrl,
    required this.totalItems,
    required this.completedItems,
    required this.enrolled,
    required this.trackEnrollmentId,
    this.completedAt,
    this.dueAt,
  });

  factory TrackListItem.fromJson(Map<String, dynamic> json) => TrackListItem(
    id: json['id'] as String,
    title: json['title'] as String,
    description: json['description'] as String?,
    coverImageUrl: json['coverImageUrl'] as String?,
    totalItems: (json['totalItems'] as num?)?.toInt() ?? 0,
    completedItems: (json['completedItems'] as num?)?.toInt() ?? 0,
    enrolled: json['enrolled'] as bool? ?? false,
    trackEnrollmentId: json['trackEnrollmentId'] as String?,
    completedAt: json['completedAt'] as String?,
    // Optional: an older backend omits it, and the card shows no due line.
    dueAt: json['dueAt'] as String?,
  );

  final String id;
  final String title;
  final String? description;
  final String? coverImageUrl;
  final int totalItems;
  final int completedItems;
  final bool enrolled;
  final String? trackEnrollmentId;
  final String? completedAt;

  /// The organisation's due date for the course (ISO; the end of the chosen
  /// day in the setter's time zone), or null.
  final String? dueAt;
}

/// Roleplay completion logic. Absent or unknown reads as
/// [scoreAndDuration] (the backend default).
enum RoleplayCompletionLogic { score, duration, scoreAndDuration, participation }

RoleplayCompletionLogic? roleplayCompletionLogicFromJson(Object? value) => switch (value) {
  'SCORE' => RoleplayCompletionLogic.score,
  'DURATION' => RoleplayCompletionLogic.duration,
  'SCORE_AND_DURATION' => RoleplayCompletionLogic.scoreAndDuration,
  'PARTICIPATION' => RoleplayCompletionLogic.participation,
  _ => null,
};

/// Derived roleplay type (`roleplayGate.roleplayType`); null when absent or
/// unknown (older backend).
enum RoleplayType { trial, practice, assessment }

RoleplayType? roleplayTypeFromJson(Object? value) => switch (value) {
  'TRIAL' => RoleplayType.trial,
  'PRACTICE' => RoleplayType.practice,
  'ASSESSMENT' => RoleplayType.assessment,
  _ => null,
};

/// The effective roleplay rule (`roleplayGate`) with the platform default
/// already applied; a null threshold means that gate is off.
class RoleplayGate {
  const RoleplayGate({
    required this.completionLogic,
    this.minScore,
    this.minDurationSeconds,
    this.roleplayType,
    this.minLearnerTurns,
  });

  /// Null for a missing/malformed gate (older backend: show no requirement).
  static RoleplayGate? tryParse(Object? json) {
    if (json is! Map) return null;
    return RoleplayGate(
      completionLogic:
          roleplayCompletionLogicFromJson(json['completionLogic']) ?? RoleplayCompletionLogic.scoreAndDuration,
      minScore: (json['minScore'] is num) ? (json['minScore'] as num).toDouble() : null,
      minDurationSeconds: (json['minDurationSeconds'] is num)
          ? (json['minDurationSeconds'] as num).toInt()
          : null,
      roleplayType: roleplayTypeFromJson(json['roleplayType']),
      minLearnerTurns: (json['minLearnerTurns'] is num) ? (json['minLearnerTurns'] as num).toInt() : null,
    );
  }

  final RoleplayCompletionLogic completionLogic;
  final double? minScore;
  final int? minDurationSeconds;

  /// Null on an older backend.
  final RoleplayType? roleplayType;

  /// Assessment only: learner turns needed for an attempt to count.
  final int? minLearnerTurns;
}

enum RoleplayFailureReason { insufficientScore, insufficientDuration, insufficientTurns }

/// `wayForward` (OPP-1050): a practice roleplay's counted misses and whether
/// the learner may mark it incomplete and go on. Null for trial/assessment
/// roleplays and on older backends.
class RoleplayWayForward {
  const RoleplayWayForward({
    required this.countedFailedAttempts,
    required this.attemptsNeeded,
    required this.minTurnsToCount,
    required this.canMoveOn,
    this.movedOnAt,
    this.lastScenarioSessionId,
  });

  static RoleplayWayForward? tryParse(Object? json) {
    if (json is! Map) return null;
    int i(Object? v, int fallback) => v is num ? v.toInt() : fallback;
    return RoleplayWayForward(
      countedFailedAttempts: i(json['countedFailedAttempts'], 0),
      attemptsNeeded: i(json['attemptsNeeded'], 3),
      minTurnsToCount: i(json['minTurnsToCount'], 10),
      canMoveOn: json['canMoveOn'] == true,
      movedOnAt: json['movedOnAt'] is String ? json['movedOnAt'] as String : null,
      lastScenarioSessionId:
          json['lastScenarioSessionId'] is String ? json['lastScenarioSessionId'] as String : null,
    );
  }

  final int countedFailedAttempts;
  final int attemptsNeeded;

  /// Learner turns an attempt needs before it counts.
  final int minTurnsToCount;
  final bool canMoveOn;

  /// When the learner marked it incomplete; null if they have not.
  final String? movedOnAt;
  final String? lastScenarioSessionId;
}

/// `lastRoleplayAttempt`: the latest attempt that missed a gate.
class LastRoleplayAttempt {
  const LastRoleplayAttempt({
    required this.failureReasons,
    this.score,
    this.durationSeconds = 0,
    this.requiredScore,
    this.requiredDurationSeconds,
    this.learnerTurns,
    this.requiredTurns,
  });

  /// Null when absent, malformed, or no known reason is present.
  static LastRoleplayAttempt? tryParse(Object? json) {
    if (json is! Map) return null;
    final reasons = <RoleplayFailureReason>[
      for (final r in (json['failureReasons'] is List ? json['failureReasons'] as List : const []))
        if (r == 'INSUFFICIENT_SCORE')
          RoleplayFailureReason.insufficientScore
        else if (r == 'INSUFFICIENT_DURATION')
          RoleplayFailureReason.insufficientDuration
        else if (r == 'INSUFFICIENT_TURNS')
          RoleplayFailureReason.insufficientTurns,
    ];
    if (reasons.isEmpty) return null;
    double? d(Object? v) => v is num ? v.toDouble() : null;
    return LastRoleplayAttempt(
      failureReasons: reasons,
      score: d(json['score']),
      durationSeconds: (json['durationSeconds'] is num) ? (json['durationSeconds'] as num).toInt() : 0,
      requiredScore: d(json['requiredScore']),
      requiredDurationSeconds: (json['requiredDurationSeconds'] is num)
          ? (json['requiredDurationSeconds'] as num).toInt()
          : null,
      learnerTurns: (json['learnerTurns'] is num) ? (json['learnerTurns'] as num).toInt() : null,
      requiredTurns: (json['requiredTurns'] is num) ? (json['requiredTurns'] as num).toInt() : null,
    );
  }

  final List<RoleplayFailureReason> failureReasons;
  final double? score;
  final int durationSeconds;
  final double? requiredScore;
  final int? requiredDurationSeconds;

  /// Assessment short attempt: turns the learner took vs. the minimum.
  final int? learnerTurns;
  final int? requiredTurns;
}

/// `assessment.phase`: PRE or POST; null when standalone or unknown.
enum AssessmentPhase { pre, post }

AssessmentPhase? assessmentPhaseFromJson(Object? value) => switch (value) {
  'PRE' => AssessmentPhase.pre,
  'POST' => AssessmentPhase.post,
  _ => null,
};

/// The paired pre-assessment a POST waits on.
class PreAssessmentRef {
  const PreAssessmentRef({required this.title, required this.submitted});

  static PreAssessmentRef? tryParse(Object? json) {
    if (json is! Map) return null;
    final title = json['title'];
    return PreAssessmentRef(title: title is String ? title : '', submitted: json['submitted'] == true);
  }

  final String title;
  final bool submitted;
}

/// A submitted assessment attempt (`assessment.submission`).
class AssessmentSubmission {
  const AssessmentSubmission({this.learnerTurns, this.submittedAt, this.score});

  static AssessmentSubmission? tryParse(Object? json) {
    if (json is! Map) return null;
    return AssessmentSubmission(
      learnerTurns: (json['learnerTurns'] is num) ? (json['learnerTurns'] as num).toInt() : null,
      submittedAt: json['submittedAt'] is String ? json['submittedAt'] as String : null,
      score: (json['score'] is num) ? (json['score'] as num).toDouble() : null,
    );
  }

  final int? learnerTurns;
  final String? submittedAt;
  final double? score;
}

/// The learner-facing `assessment` block on a roleplay item (null for
/// trial/practice and on older backends). Parsing never throws.
class RoleplayAssessment {
  const RoleplayAssessment({
    this.phase,
    this.requiredTurns = 10,
    this.showResults = true,
    this.resultsHidden = false,
    this.preAssessment,
    this.incompleteStarts = 0,
    this.submission,
  });

  static RoleplayAssessment? tryParse(Object? json) {
    if (json is! Map) return null;
    return RoleplayAssessment(
      phase: assessmentPhaseFromJson(json['phase']),
      requiredTurns: (json['requiredTurns'] is num) ? (json['requiredTurns'] as num).toInt() : 10,
      showResults: json['showResults'] is bool ? json['showResults'] as bool : true,
      resultsHidden: json['resultsHidden'] == true,
      preAssessment: PreAssessmentRef.tryParse(json['preAssessment']),
      incompleteStarts: (json['incompleteStarts'] is num) ? (json['incompleteStarts'] as num).toInt() : 0,
      submission: AssessmentSubmission.tryParse(json['submission']),
    );
  }

  final AssessmentPhase? phase;
  final int requiredTurns;
  final bool showResults;
  final bool resultsHidden;

  /// POST only.
  final PreAssessmentRef? preAssessment;
  final int incompleteStarts;
  final AssessmentSubmission? submission;

  /// POST whose paired pre-assessment is not yet submitted.
  bool get postLocked => preAssessment != null && !preAssessment!.submitted;
}

enum TrackBlockerReasonCode {
  notFinished,
  belowScore,
  tooShort,
  notScored,
  assessmentFailed,
  gradingPending,
  outOfAttempts,
  watchMore,
  keepReading,
}

enum TrackBlockerAction { retry, open, none }

class TrackBlockerReason {
  const TrackBlockerReason({required this.code, this.actual, this.required});

  final TrackBlockerReasonCode code;
  final double? actual;
  final double? required;
}

/// `blockedBy` on the first LOCKED learner item: what the previous item still
/// needs. Lenient: unknown reason code reads as notFinished, unknown action
/// as none, malformed payload as null.
class TrackBlocker {
  const TrackBlocker({
    required this.itemId,
    required this.title,
    required this.type,
    required this.reasons,
    required this.action,
    this.retryAt,
  });

  static const _codes = {
    'NOT_FINISHED': TrackBlockerReasonCode.notFinished,
    'BELOW_SCORE': TrackBlockerReasonCode.belowScore,
    'TOO_SHORT': TrackBlockerReasonCode.tooShort,
    'NOT_SCORED': TrackBlockerReasonCode.notScored,
    'ASSESSMENT_FAILED': TrackBlockerReasonCode.assessmentFailed,
    'GRADING_PENDING': TrackBlockerReasonCode.gradingPending,
    'OUT_OF_ATTEMPTS': TrackBlockerReasonCode.outOfAttempts,
    'WATCH_MORE': TrackBlockerReasonCode.watchMore,
    'KEEP_READING': TrackBlockerReasonCode.keepReading,
  };

  static TrackBlocker? tryParse(Object? json) {
    if (json is! Map) return null;
    final itemId = json['itemId'];
    if (itemId is! String || itemId.isEmpty) return null;
    final reasons = <TrackBlockerReason>[
      for (final r in (json['reasons'] is List ? json['reasons'] as List : const []))
        if (r is Map)
          TrackBlockerReason(
            code: _codes[r['code']] ?? TrackBlockerReasonCode.notFinished,
            actual: r['actual'] is num ? (r['actual'] as num).toDouble() : null,
            required: r['required'] is num ? (r['required'] as num).toDouble() : null,
          ),
    ];
    if (reasons.isEmpty) return null;
    return TrackBlocker(
      itemId: itemId,
      title: json['title'] is String ? json['title'] as String : '',
      type: json['type'] is String ? json['type'] as String : '',
      reasons: reasons,
      action: switch (json['action']) {
        'RETRY' => TrackBlockerAction.retry,
        'OPEN' => TrackBlockerAction.open,
        _ => TrackBlockerAction.none,
      },
      retryAt: json['retryAt'] is String ? json['retryAt'] as String : null,
    );
  }

  final String itemId;
  final String title;
  final String type;
  final List<TrackBlockerReason> reasons;
  final TrackBlockerAction action;
  final String? retryAt;
}

/// Mirrors RN's `TrackCompletionCriteria` (`src/types/courses.ts:58-66`) —
/// only the two fields `getTrackItemMeta`'s QUIZ/ROLEPLAY branches actually
/// read.
class TrackCompletionCriteria {
  TrackCompletionCriteria({
    this.minScore,
    this.passScore,
    this.assessmentMode = false,
    this.completionLogic,
    this.minLearnerTurns,
    this.showResultsToLearner,
    this.assessmentPhase,
    this.assessmentPairKey,
  });

  factory TrackCompletionCriteria.fromJson(Map<String, dynamic> json) =>
      TrackCompletionCriteria(
        minScore: (json['minScore'] as num?)?.toDouble(),
        passScore: (json['passScore'] as num?)?.toDouble(),
        assessmentMode: json['assessmentMode'] as bool? ?? false,
        completionLogic: roleplayCompletionLogicFromJson(json['completionLogic']),
        minLearnerTurns: json['minLearnerTurns'] is num ? (json['minLearnerTurns'] as num).toInt() : null,
        showResultsToLearner: json['showResultsToLearner'] is bool ? json['showResultsToLearner'] as bool : null,
        assessmentPhase: assessmentPhaseFromJson(json['assessmentPhase']),
        assessmentPairKey: json['assessmentPairKey'] is String ? json['assessmentPairKey'] as String : null,
      );

  final double? minScore;
  final double? passScore;

  /// Roleplay: one attempt only, locked once submitted.
  final bool assessmentMode;

  /// Roleplay only; null = absent (reads as score and duration).
  final RoleplayCompletionLogic? completionLogic;

  /// Assessment only (null = absent).
  final int? minLearnerTurns;
  final bool? showResultsToLearner;
  final AssessmentPhase? assessmentPhase;
  final String? assessmentPairKey;
}

/// Mirrors RN's `TrackItemContentMeta` (`src/types/courses.ts:69-80`) — only
/// the fields `getTrackItemMeta`'s QUIZ/VIDEO/JOURNAL branches read
/// (`source`/`gameKey` aren't used by the meta line itself).
class TrackItemContentMeta {
  TrackItemContentMeta({
    this.questionCount,
    this.passScore,
    this.durationSeconds,
    this.promptCount,
  });

  factory TrackItemContentMeta.fromJson(Map<String, dynamic> json) =>
      TrackItemContentMeta(
        questionCount: (json['questionCount'] as num?)?.toInt(),
        passScore: (json['passScore'] as num?)?.toDouble(),
        durationSeconds: (json['durationSeconds'] as num?)?.toInt(),
        promptCount: (json['promptCount'] as num?)?.toInt(),
      );

  final int? questionCount;
  final double? passScore;
  final int? durationSeconds;
  final int? promptCount;
}

class TrackDetailItem {
  TrackDetailItem({
    required this.id,
    required this.type,
    required this.order,
    required this.title,
    required this.description,
    required this.status,
    required this.score,
    required this.maxWatchedPct,
    this.hasDiscussion = false,
    this.startedAt,
    this.contentMeta,
    this.completionCriteria,
    this.roleplayGate,
    this.lastRoleplayAttempt,
    this.wayForward,
    this.assessment,
    this.assessmentSubmittedAt,
    this.blockedBy,
    this.languageFallbackReason,
    this.completedAt,
  });

  factory TrackDetailItem.fromJson(Map<String, dynamic> json) =>
      TrackDetailItem(
        id: json['id'] as String,
        type: trackItemTypeFromString(json['type'] as String?),
        order: (json['order'] as num?)?.toInt() ?? 0,
        title: json['title'] as String,
        description: json['description'] as String?,
        status: trackItemStatusFromString(json['status'] as String?),
        score: (json['score'] as num?)?.toDouble(),
        maxWatchedPct: (json['maxWatchedPct'] as num?)?.toDouble(),
        hasDiscussion: json['hasDiscussion'] as bool? ?? false,
        startedAt: json['startedAt'] as String?,
        completedAt: json['completedAt'] as String?,
        contentMeta: json['contentMeta'] is Map<String, dynamic>
            ? TrackItemContentMeta.fromJson(json['contentMeta'] as Map<String, dynamic>)
            : null,
        completionCriteria: json['completionCriteria'] is Map<String, dynamic>
            ? TrackCompletionCriteria.fromJson(
                json['completionCriteria'] as Map<String, dynamic>,
              )
            : null,
        roleplayGate: RoleplayGate.tryParse(json['roleplayGate']),
        lastRoleplayAttempt: LastRoleplayAttempt.tryParse(json['lastRoleplayAttempt']),
        wayForward: RoleplayWayForward.tryParse(json['wayForward']),
        assessment: RoleplayAssessment.tryParse(json['assessment']),
        assessmentSubmittedAt: json['assessmentSubmittedAt'] is String ? json['assessmentSubmittedAt'] as String : null,
        blockedBy: TrackBlocker.tryParse(json['blockedBy']),
        // Lenient on purpose (RN: an unknown reason reads as "no notice").
        languageFallbackReason: const {
          'VIDEO_NOT_LOCALISED',
          'SCENARIO_NOT_TRANSLATED',
          'CASE_NOT_TRANSLATED',
        }.contains(json['languageFallbackReason'])
            ? json['languageFallbackReason'] as String
            : null,
      );

  final String id;
  final TrackItemType type;
  final int order;
  final String title;
  final String? description;
  final TrackItemStatus status;
  final double? score;
  final double? maxWatchedPct;
  final bool hasDiscussion;

  /// Set once the learner has opened the item; UNLOCKED + startedAt is RN's
  /// "In progress".
  final String? startedAt;
  final TrackItemContentMeta? contentMeta;
  final TrackCompletionCriteria? completionCriteria;

  /// Effective roleplay rule; null on older backends or non-roleplay items.
  final RoleplayGate? roleplayGate;

  /// Latest roleplay attempt that missed a gate; null once completed.
  final LastRoleplayAttempt? lastRoleplayAttempt;

  /// Practice roleplay way forward (OPP-1050); null otherwise.
  final RoleplayWayForward? wayForward;
  final TrackBlocker? blockedBy;

  /// Assessment roleplay block; null for trial/practice or older backends.
  final RoleplayAssessment? assessment;

  /// When the assessment attempt was submitted; null while open.
  final String? assessmentSubmittedAt;

  /// RN's `TrackLanguageFallbackReason` (why this component reads in
  /// English), or null.
  final String? languageFallbackReason;

  /// When the learner completed the item (the roleplay/case player's
  /// "Completed on {date}" chip).
  final String? completedAt;
}

class TrackSection {
  TrackSection({
    required this.id,
    required this.title,
    required this.order,
    required this.items,
    this.description,
  });

  factory TrackSection.fromJson(Map<String, dynamic> json) => TrackSection(
    id: json['id'] as String,
    title: json['title'] as String,
    description: json['description'] as String?,
    order: (json['order'] as num?)?.toInt() ?? 0,
    items: (json['items'] as List<dynamic>? ?? [])
        .map((e) => TrackDetailItem.fromJson(e as Map<String, dynamic>))
        .toList(),
  );

  final String id;
  final String title;
  final String? description;
  final int order;
  final List<TrackDetailItem> items;
}

/// Mirrors ally-mobile (React Native)'s `getTrackItemMeta`
/// (`src/utils/trackItemMeta.ts`) — the small meta line under a course item
/// title, e.g. "7 questions · pass 70%" or "4 min video". [t] is this app's
/// `ref.t`/`ref.tr`, passed in rather than closed over so this stays a pure
/// function callable from tests.
String trackItemMetaText(
  TrackDetailItem item,
  String Function(String, [Map<String, Object?>?]) t,
) {
  final meta = item.contentMeta;
  final criteria = item.completionCriteria;

  switch (item.type) {
    case TrackItemType.quiz:
      final parts = <String>[];
      final questionCount = meta?.questionCount;
      if (questionCount != null && questionCount > 0) {
        parts.add(
          t(
            questionCount == 1
                ? 'courses.meta.questions_one'
                : 'courses.meta.questions_other',
            {'count': questionCount},
          ),
        );
      }
      // Unlike ROLEPLAY's minScore, a QUIZ passScore of 0 is a real,
      // configured threshold (the quiz's own intro screen shows it
      // unconditionally too), so it must not be dropped as falsy.
      final passScore = meta?.passScore ?? criteria?.passScore;
      if (passScore != null) {
        parts.add(t('courses.meta.passScore', {'score': passScore}));
      }
      return parts.isNotEmpty ? parts.join(' · ') : t('courses.meta.quiz');
    case TrackItemType.video:
      final durationSeconds = meta?.durationSeconds;
      if (durationSeconds != null && durationSeconds > 0) {
        final minutes = (durationSeconds / 60).round().clamp(1, 1 << 30);
        return t(
          minutes == 1 ? 'courses.meta.videoDuration_one' : 'courses.meta.videoDuration_other',
          {'count': minutes, 'minutes': minutes},
        );
      }
      return t('courses.meta.video');
    case TrackItemType.journal:
      final promptCount = meta?.promptCount;
      if (promptCount != null && promptCount > 0) {
        return t(
          promptCount == 1 ? 'courses.meta.prompts_one' : 'courses.meta.prompts_other',
          {'count': promptCount},
        );
      }
      return t('courses.meta.journal');
    case TrackItemType.article:
      return t('courses.meta.article');
    case TrackItemType.roleplay:
      // A minScore of 0 is the unconfigured default and gates nothing (see
      // meetsMinimumScore in ally-be), so only a real threshold is shown —
      // advertising "min score 0" would read as a hurdle that isn't there.
      final minScore = criteria?.minScore;
      if (minScore != null && minScore > 0) {
        return '${t('courses.meta.roleplay')} · ${t('courses.meta.minScore', {'score': minScore})}';
      }
      return t('courses.meta.roleplay');
    case TrackItemType.caseItem:
      return t('courses.meta.case');
    case TrackItemType.game:
      // No score or threshold in the meta line — there isn't one, and
      // hinting at one would make an optional break look like another
      // hurdle.
      return t('courses.meta.game');
    case TrackItemType.branchingScenario:
      return t('courses.meta.branchingScenario');
    case TrackItemType.bucketSort:
      return t('courses.meta.bucketSort');
    case TrackItemType.annotatedArtifact:
      return t('courses.meta.annotatedArtifact');
    case TrackItemType.unknown:
      return '';
  }
}

/// Mirrors RN's `findNextItemId` (`src/utils/trackNavigation.ts`) — the
/// single next-actionable item across the WHOLE course, used to mark the
/// one row that gets the "Next" status chip. First pass: an
/// already-in-progress unlocked item (has `startedAt`), searched section by
/// section in order. Second pass, only if nothing was in progress: the
/// first plain unlocked item, same order.
String? findNextItemId(TrackDetail track) {
  final sections = [...track.sections]..sort((a, b) => a.order.compareTo(b.order));

  for (final section in sections) {
    final items = [...section.items]..sort((a, b) => a.order.compareTo(b.order));
    for (final item in items) {
      if (item.status == TrackItemStatus.unlocked &&
          item.startedAt != null &&
          item.startedAt!.isNotEmpty) {
        return item.id;
      }
    }
  }
  for (final section in sections) {
    final items = [...section.items]..sort((a, b) => a.order.compareTo(b.order));
    for (final item in items) {
      if (item.status == TrackItemStatus.unlocked) return item.id;
    }
  }
  return null;
}

class TrackDetail {
  TrackDetail({
    required this.id,
    required this.title,
    required this.description,
    required this.coverImageUrl,
    required this.status,
    required this.totalItems,
    required this.completedItems,
    required this.enrolled,
    required this.trackEnrollmentId,
    required this.sections,
    this.languageCode,
    this.availableLanguages = const [],
    this.completedAt,
    this.dueAt,
  });

  factory TrackDetail.fromJson(Map<String, dynamic> json) => TrackDetail(
    id: json['id'] as String,
    title: json['title'] as String,
    description: json['description'] as String?,
    coverImageUrl: json['coverImageUrl'] as String?,
    status: json['status'] as String? ?? '',
    totalItems: (json['totalItems'] as num?)?.toInt() ?? 0,
    completedItems: (json['completedItems'] as num?)?.toInt() ?? 0,
    enrolled: json['enrolled'] as bool? ?? false,
    trackEnrollmentId: json['trackEnrollmentId'] as String?,
    sections: (json['sections'] as List<dynamic>? ?? [])
        .map((e) => TrackSection.fromJson(e as Map<String, dynamic>))
        .toList(),
    // Optional on purpose, same released-build reason as RN's own comment
    // on these two fields: an older backend omits them, and the screen
    // then simply shows no language row.
    languageCode: json['languageCode'] as String?,
    availableLanguages: (json['availableLanguages'] as List<dynamic>? ?? [])
        .map((e) => TrackLanguageOption.fromJson(e as Map<String, dynamic>))
        .toList(),
    completedAt: json['completedAt'] as String?,
    dueAt: json['dueAt'] as String?,
  );

  final String id;
  final String title;
  final String? description;
  final String? coverImageUrl;
  final String status;
  final int totalItems;
  final int completedItems;
  final bool enrolled;
  final String? trackEnrollmentId;
  final List<TrackSection> sections;
  final String? languageCode;
  final List<TrackLanguageOption> availableLanguages;
  final String? completedAt;

  /// The organisation's due date for the course (ISO; the end of the chosen
  /// day in the setter's time zone), or null.
  final String? dueAt;
}

/// Mirrors RN's `SkillFeedbackClassification` — how one skill category's
/// averaged score across every evaluated roleplay session in the course
/// nets out.
enum SkillFeedbackClassification { demonstrated, needsPractice, insufficientData }

SkillFeedbackClassification skillFeedbackClassificationFromString(String? value) {
  switch (value) {
    case 'demonstrated':
      return SkillFeedbackClassification.demonstrated;
    case 'needs_practice':
      return SkillFeedbackClassification.needsPractice;
    default:
      return SkillFeedbackClassification.insufficientData;
  }
}

/// Mirrors RN's `TrackProgressSectionSummary`.
class TrackProgressSectionSummary {
  TrackProgressSectionSummary({
    required this.id,
    required this.title,
    required this.order,
    required this.completedItems,
    required this.totalItems,
  });

  factory TrackProgressSectionSummary.fromJson(Map<String, dynamic> json) =>
      TrackProgressSectionSummary(
        id: json['id'] as String,
        title: json['title'] as String,
        order: (json['order'] as num?)?.toInt() ?? 0,
        completedItems: (json['completedItems'] as num?)?.toInt() ?? 0,
        totalItems: (json['totalItems'] as num?)?.toInt() ?? 0,
      );

  final String id;
  final String title;
  final int order;
  final int completedItems;
  final int totalItems;
}

/// Mirrors RN's `TrackSkillCategoryFeedback` — one skillCoverage category,
/// pre-averaged server-side across every evaluated roleplay session in the
/// course. `category` is a raw pass-through label, not a translation key.
class TrackSkillCategoryFeedback {
  TrackSkillCategoryFeedback({
    required this.category,
    required this.averagePercentage,
    required this.sampleSize,
    required this.classification,
  });

  factory TrackSkillCategoryFeedback.fromJson(Map<String, dynamic> json) =>
      TrackSkillCategoryFeedback(
        category: json['category'] as String,
        averagePercentage: (json['averagePercentage'] as num?)?.toDouble(),
        sampleSize: (json['sampleSize'] as num?)?.toInt() ?? 0,
        classification: skillFeedbackClassificationFromString(
          json['classification'] as String?,
        ),
      );

  final String category;
  final double? averagePercentage;
  final int sampleSize;
  final SkillFeedbackClassification classification;
}

/// Mirrors RN's `TrackRoleplaySessionFeedback` — one evaluated (or still
/// pending) roleplay attempt within this course, oldest-first in the
/// dashboard response.
class TrackRoleplaySessionFeedback {
  TrackRoleplaySessionFeedback({
    required this.trackItemId,
    required this.trackItemTitle,
    required this.scenarioSessionId,
    required this.compositeScore,
    required this.occurredAt,
    required this.evaluationMarkdown,
  });

  factory TrackRoleplaySessionFeedback.fromJson(Map<String, dynamic> json) =>
      TrackRoleplaySessionFeedback(
        trackItemId: json['trackItemId'] as String,
        trackItemTitle: json['trackItemTitle'] as String?,
        scenarioSessionId: json['scenarioSessionId'] as String,
        compositeScore: (json['compositeScore'] as num?)?.toDouble(),
        occurredAt: json['occurredAt'] as String?,
        evaluationMarkdown: json['evaluationMarkdown'] as String?,
      );

  final String trackItemId;
  final String? trackItemTitle;
  final String scenarioSessionId;
  final double? compositeScore;
  final String? occurredAt;
  final String? evaluationMarkdown;
}

class TrackProgressDashboard {
  TrackProgressDashboard({
    required this.trackId,
    required this.title,
    required this.totalItems,
    required this.completedItems,
    required this.completionPct,
    this.sections = const [],
    this.evaluatedRoleplaySessionCount = 0,
    this.averageCompositeScore,
    this.skillCategories = const [],
    this.roleplaySessions = const [],
  });

  factory TrackProgressDashboard.fromJson(Map<String, dynamic> json) =>
      TrackProgressDashboard(
        trackId: json['trackId'] as String,
        title: json['title'] as String,
        totalItems: (json['totalItems'] as num?)?.toInt() ?? 0,
        completedItems: (json['completedItems'] as num?)?.toInt() ?? 0,
        completionPct: (json['completionPct'] as num?)?.toDouble() ?? 0,
        sections: (json['sections'] as List<dynamic>? ?? [])
            .map((e) => TrackProgressSectionSummary.fromJson(e as Map<String, dynamic>))
            .toList(),
        evaluatedRoleplaySessionCount:
            (json['evaluatedRoleplaySessionCount'] as num?)?.toInt() ?? 0,
        averageCompositeScore: (json['averageCompositeScore'] as num?)?.toDouble(),
        skillCategories: (json['skillCategories'] as List<dynamic>? ?? [])
            .map((e) => TrackSkillCategoryFeedback.fromJson(e as Map<String, dynamic>))
            .toList(),
        roleplaySessions: (json['roleplaySessions'] as List<dynamic>? ?? [])
            .map((e) => TrackRoleplaySessionFeedback.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  final String trackId;
  final String title;
  final int totalItems;
  final int completedItems;
  final double completionPct;
  final List<TrackProgressSectionSummary> sections;
  final int evaluatedRoleplaySessionCount;
  final double? averageCompositeScore;
  final List<TrackSkillCategoryFeedback> skillCategories;
  final List<TrackRoleplaySessionFeedback> roleplaySessions;
}

/// Mirrors RN's `NextTrackItem` — a [TrackDetailItem] plus which section it
/// lives in, as returned by `GET /learn/tracks/:trackId/next-item`.
class NextTrackItem extends TrackDetailItem {
  NextTrackItem({
    required super.id,
    required super.type,
    required super.order,
    required super.title,
    required super.description,
    required super.status,
    required super.score,
    required super.maxWatchedPct,
    required this.sectionId,
    required this.sectionTitle,
    super.languageFallbackReason,
    super.completionCriteria,
    super.contentMeta,
    super.startedAt,
    super.completedAt,
  });

  factory NextTrackItem.fromJson(Map<String, dynamic> json) {
    final item = TrackDetailItem.fromJson(json);
    return NextTrackItem(
      id: item.id,
      type: item.type,
      order: item.order,
      title: item.title,
      description: item.description,
      status: item.status,
      score: item.score,
      maxWatchedPct: item.maxWatchedPct,
      languageFallbackReason: item.languageFallbackReason,
      completionCriteria: item.completionCriteria,
      contentMeta: item.contentMeta,
      startedAt: item.startedAt,
      completedAt: item.completedAt,
      sectionId: json['sectionId'] as String,
      sectionTitle: json['sectionTitle'] as String,
    );
  }

  final String sectionId;
  final String sectionTitle;
}

/// Mirrors RN's `GetNextTrackItemResponse` — the response of
/// `GET /learn/tracks/:trackId/next-item`, the real backend source of
/// truth for "what should Start/Continue open next" (server-side rules —
/// e.g. section gating, retry cooldowns — that a client-side scan of
/// already-fetched item statuses can't fully replicate).
class GetNextTrackItemResponse {
  GetNextTrackItemResponse({required this.trackCompleted, required this.nextItem});

  factory GetNextTrackItemResponse.fromJson(Map<String, dynamic> json) =>
      GetNextTrackItemResponse(
        trackCompleted: json['trackCompleted'] as bool? ?? false,
        nextItem: json['nextItem'] != null
            ? NextTrackItem.fromJson(json['nextItem'] as Map<String, dynamic>)
            : null,
      );

  final bool trackCompleted;
  final NextTrackItem? nextItem;
}

/// Mirrors RN's `TrackLanguageOption` — one language this course is
/// published in, as offered by `CourseLanguageSheet`.
class TrackLanguageOption {
  TrackLanguageOption({
    required this.languageId,
    required this.languageCode,
    required this.label,
    required this.isSource,
  });

  factory TrackLanguageOption.fromJson(Map<String, dynamic> json) =>
      TrackLanguageOption(
        languageId: (json['languageId'] as num).toInt(),
        languageCode: json['languageCode'] as String,
        label: json['label'] as String,
        isSource: json['isSource'] as bool? ?? false,
      );

  final int languageId;
  final String languageCode;

  /// The backend's own display name — shown only for [isSource] (the
  /// authored language), since every other option prefers the app's own
  /// endonym label (see `getCourseLanguageLabel` in
  /// `course_detail_screen.dart`) for a consistent look with the app-wide
  /// language picker.
  final String label;
  final bool isSource;
}

/// ROLEPLAY/CASE items route through the existing Simulations/Cases screens
/// instead of `CourseItemPlayerScreen` (not wired from the course-player
/// entry points yet) — shared by `CourseDetailScreen`'s item taps and
/// `CourseProgressScreen`'s Continue/PracticeNudge actions.
bool isPlayableTrackItemType(TrackItemType type) =>
    type == TrackItemType.article ||
    type == TrackItemType.video ||
    type == TrackItemType.quiz ||
    type == TrackItemType.journal ||
    type == TrackItemType.game ||
    type == TrackItemType.branchingScenario ||
    type == TrackItemType.bucketSort ||
    type == TrackItemType.annotatedArtifact ||
    type == TrackItemType.roleplay ||
    type == TrackItemType.caseItem;
