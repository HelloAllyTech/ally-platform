/// Released Roleplay Lab roleplays, as ally-be's learner routes return them
/// (`/learn/lab-roleplays/...`, ally-be `src/roleplay-lab-release/`). A Lab
/// roleplay shows in Learn → Simulations like any Simulation, marked as one,
/// and plays on its own call screen (`lab_call_screen.dart`).
///
/// Parsing is lenient on purpose: released builds are frozen contracts, so a
/// missing or unexpected field degrades to a default instead of throwing.
library;

String _str(Object? value, [String fallback = '']) =>
    value is String ? value : fallback;

int? _int(Object? value) => value is num ? value.toInt() : null;

List<String> _strings(Object? value) =>
    value is List ? value.whereType<String>().toList() : const [];

List<Map<String, dynamic>> _maps(Object? value) => value is List
    ? value.whereType<Map>().map((e) => e.cast<String, dynamic>()).toList()
    : const [];

/// The course item, case step or pathway step a Lab roleplay is played as.
/// Sent with the brief, the portrait and the start: inside one of these the
/// roleplay plays for everyone it reaches, even an organization the Lab never
/// sent it to. Empty for a standalone roleplay from Learn → Simulations.
class LabContainer {
  const LabContainer({
    this.trackItemProgressId,
    this.caseSessionItemId,
    this.scenarioPathSessionItemId,
  });

  /// The ids a route or result carries; blanks are dropped.
  factory LabContainer.fromMap(Map<String, Object?> map) {
    String? id(String key) {
      final value = map[key];
      return value is String && value.isNotEmpty ? value : null;
    }

    return LabContainer(
      trackItemProgressId: id('trackItemProgressId'),
      caseSessionItemId: id('caseSessionItemId'),
      scenarioPathSessionItemId: id('scenarioPathSessionItemId'),
    );
  }

  final String? trackItemProgressId;
  final String? caseSessionItemId;
  final String? scenarioPathSessionItemId;

  bool get isEmpty =>
      trackItemProgressId == null && caseSessionItemId == null && scenarioPathSessionItemId == null;

  /// The set ids, as query parameters (and the start body's fields).
  Map<String, String> toQuery() => {
    'trackItemProgressId': ?trackItemProgressId,
    'caseSessionItemId': ?caseSessionItemId,
    'scenarioPathSessionItemId': ?scenarioPathSessionItemId,
  };

  @override
  bool operator ==(Object other) =>
      other is LabContainer &&
      other.trackItemProgressId == trackItemProgressId &&
      other.caseSessionItemId == caseSessionItemId &&
      other.scenarioPathSessionItemId == scenarioPathSessionItemId;

  @override
  int get hashCode => Object.hash(trackItemProgressId, caseSessionItemId, scenarioPathSessionItemId);
}

/// The Lab call screen's route, carrying the item it is played as.
String labRoleplayLocation(int scenarioId, [LabContainer container = const LabContainer()]) {
  final query = container.toQuery();
  return Uri(path: '/lab-roleplay/$scenarioId', queryParameters: query.isEmpty ? null : query)
      .toString();
}

/// `available`: it can be started. `updating`: paused while its tests are
/// fixed (listed, but can't start). `unavailable`: couldn't be checked.
enum LabPlayState { available, updating, unavailable }

LabPlayState labPlayStateFrom(Object? value) {
  switch (value) {
    case 'available':
      return LabPlayState.available;
    case 'updating':
      return LabPlayState.updating;
    default:
      return LabPlayState.unavailable;
  }
}

/// A focus skill as a counselor may see it.
class LabFocusSkill {
  const LabFocusSkill({required this.code, required this.name, this.definition = ''});

  factory LabFocusSkill.fromJson(Map<String, dynamic> json) => LabFocusSkill(
        code: _str(json['code']),
        name: _str(json['name']),
        definition: _str(json['definition']),
      );

  final String code;
  final String name;
  final String definition;
}

/// What a Lab entry in `GET /v2/learn/scenarios` carries (`labRoleplay`).
class LabRoleplayListInfo {
  const LabRoleplayListInfo({this.code, required this.playState, this.focusSkills = const []});

  factory LabRoleplayListInfo.fromJson(Map<String, dynamic> json) => LabRoleplayListInfo(
        code: json['code'] as String?,
        playState: labPlayStateFrom(json['playState']),
        focusSkills: _maps(json['focusSkills']).map(LabFocusSkill.fromJson).toList(),
      );

  final String? code;
  final LabPlayState playState;
  final List<LabFocusSkill> focusSkills;
}

/// The join screen's brief (`GET /learn/lab-roleplays/:scenarioId`).
class LabRoleplayBrief {
  const LabRoleplayBrief({
    required this.scenarioId,
    this.code,
    required this.title,
    required this.summary,
    required this.setting,
    this.focusSkills = const [],
    required this.playState,
    this.hasPortrait = false,
    this.coachOnAtStart = true,
  });

  factory LabRoleplayBrief.fromJson(Map<String, dynamic> json) => LabRoleplayBrief(
        scenarioId: _int(json['scenarioId']) ?? 0,
        code: json['code'] as String?,
        title: _str(json['title']),
        summary: _str(json['summary']),
        setting: _str(json['setting'], 'phone'),
        focusSkills: _maps(json['focusSkills']).map(LabFocusSkill.fromJson).toList(),
        playState: labPlayStateFrom(json['playState']),
        hasPortrait: json['portrait'] == true,
        coachOnAtStart: (json['coach'] is Map ? (json['coach'] as Map)['onAtStart'] : null) != false,
      );

  final int scenarioId;
  final String? code;
  final String title;
  final String summary;
  final String setting;
  final List<LabFocusSkill> focusSkills;
  final LabPlayState playState;

  /// Whether `GET /learn/lab-roleplays/:scenarioId/portrait` has a picture.
  final bool hasPortrait;
  final bool coachOnAtStart;
}

/// A started call (`POST /learn/lab-roleplays/:scenarioId/sessions`).
class LabSession {
  const LabSession({
    required this.scenarioSessionId,
    required this.token,
    required this.roomName,
    required this.serverUrl,
    required this.brief,
  });

  factory LabSession.fromJson(Map<String, dynamic> json) => LabSession(
        scenarioSessionId: _str(json['scenarioSessionId']),
        token: _str(json['token']),
        roomName: _str(json['roomName']),
        serverUrl: _str(json['serverUrl']),
        brief: LabRoleplayBrief.fromJson(
          (json['roleplay'] as Map?)?.cast<String, dynamic>() ?? const {},
        ),
      );

  final String scenarioSessionId;
  final String token;
  final String roomName;
  final String serverUrl;
  final LabRoleplayBrief brief;
}

class LabUnhelpful {
  const LabUnhelpful({required this.behaviour, this.quote, this.note});

  factory LabUnhelpful.fromJson(Map<String, dynamic> json) => LabUnhelpful(
        behaviour: _str(json['behaviour']),
        quote: json['quote'] as String?,
        note: json['note'] as String?,
      );

  final String behaviour;
  final String? quote;
  final String? note;
}

/// One focus skill's level (1 to 4) with the counselor's words as evidence.
class LabSkillResult {
  const LabSkillResult({
    required this.skill,
    required this.name,
    required this.level,
    required this.levelName,
    this.shown = const [],
    this.missing = const [],
    this.unhelpful = const [],
  });

  factory LabSkillResult.fromJson(Map<String, dynamic> json) => LabSkillResult(
        skill: _str(json['skill']),
        name: _str(json['name']),
        level: _int(json['level']) ?? 0,
        levelName: _str(json['levelName']),
        shown: _strings(json['shown']),
        missing: _strings(json['missing']),
        unhelpful: _maps(json['unhelpful']).map(LabUnhelpful.fromJson).toList(),
      );

  final String skill;
  final String name;
  final int level;
  final String levelName;
  final List<String> shown;
  final List<String> missing;
  final List<LabUnhelpful> unhelpful;
}

class LabTranscriptLine {
  const LabTranscriptLine({required this.seq, required this.t, required this.isYou, required this.text});

  factory LabTranscriptLine.fromJson(Map<String, dynamic> json) => LabTranscriptLine(
        seq: _int(json['seq']) ?? 0,
        t: (json['t'] as num?)?.toDouble() ?? 0,
        isYou: json['speaker'] == 'you',
        text: _str(json['text']),
      );

  final int seq;
  final double t;
  final bool isYou;
  final String text;
}

class LabCoachNote {
  const LabCoachNote({required this.t, this.turn, required this.text});

  factory LabCoachNote.fromJson(Map<String, dynamic> json) => LabCoachNote(
        t: (json['t'] as num?)?.toDouble() ?? 0,
        turn: _int(json['turn']),
        text: _str(json['text']),
      );

  final double t;
  final int? turn;
  final String text;
}

/// `pending`: the report has not arrived. `abandoned`: nobody joined.
enum LabResultStatus { pending, ready, abandoned }

/// The results screen (`GET /learn/lab-roleplays/sessions/:sessionId`).
class LabResult {
  const LabResult({
    required this.scenarioSessionId,
    required this.title,
    required this.status,
    this.score,
    this.capped = false,
    this.cap = 49,
    this.capReason,
    this.safetyAsked = false,
    this.safetyLine,
    this.skills = const [],
    this.transcript = const [],
    this.coachNotes = const [],
    this.durationS,
    this.debrief = true,
    this.scenarioId,
    this.resultsHidden = false,
    this.container = const LabContainer(),
  });

  factory LabResult.fromJson(Map<String, dynamic> json) {
    final safety = (json['safety'] as Map?)?.cast<String, dynamic>() ?? const {};
    final status = switch (json['status']) {
      'ready' => LabResultStatus.ready,
      'abandoned' => LabResultStatus.abandoned,
      _ => LabResultStatus.pending,
    };
    return LabResult(
      scenarioSessionId: _str(json['scenarioSessionId']),
      title: _str(json['title']),
      status: status,
      score: (json['score'] as num?)?.toDouble(),
      capped: json['capped'] == true,
      cap: _int(json['cap']) ?? 49,
      capReason: json['capReason'] as String?,
      safetyAsked: safety['asked'] == true,
      safetyLine: safety['line'] as String?,
      skills: _maps(json['skills']).map(LabSkillResult.fromJson).toList(),
      transcript: _maps(json['transcript']).map(LabTranscriptLine.fromJson).toList(),
      coachNotes: _maps(json['coachNotes']).map(LabCoachNote.fromJson).toList(),
      durationS: (json['durationS'] as num?)?.toDouble(),
      // Absent from an older server: read as on.
      debrief: json['debrief'] != false,
      scenarioId: _int(json['scenarioId']),
      resultsHidden: json['resultsHidden'] == true,
      container: LabContainer.fromMap(json),
    );
  }

  final String scenarioSessionId;
  final String title;
  final LabResultStatus status;
  final double? score;
  final bool capped;
  final int cap;
  final String? capReason;
  final bool safetyAsked;
  final String? safetyLine;
  final List<LabSkillResult> skills;
  final List<LabTranscriptLine> transcript;
  final List<LabCoachNote> coachNotes;
  final double? durationS;

  /// Whether this roleplay gives a debrief (staff switch it at release). The
  /// debrief itself comes from the debrief engine's own learner view.
  final bool debrief;

  final int? scenarioId;

  /// An assessment whose course hides results from the learner: no score,
  /// levels or coach notes, only that it was submitted.
  final bool resultsHidden;

  /// The course item, case or pathway step the call was played as, so
  /// Play again replays as the same one.
  final LabContainer container;
}
