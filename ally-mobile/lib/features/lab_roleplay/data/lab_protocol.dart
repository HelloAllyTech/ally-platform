import 'dart:convert';

/// The Roleplay Lab call's data channel, as the worker speaks it in a
/// counselor's room (ally-ai-learn `app/core/roleplay_lab/activity.py`;
/// the counselor view publishes only captions, coach notes, pause/resume and
/// the report — never the character's inner state).
///
/// Pure, so it is tested without a room.

/// Topic of the Lab's own packets (`hello`, `activity`, `report`).
const labTopic = 'roleplay-lab';

/// Topic LiveKit agents send captions on, as text streams.
const transcriptionTopic = 'lk.transcription';

/// Text-stream attribute that names a caption segment.
const segmentIdAttribute = 'lk.segment_id';

/// Control packets the client may send stay well under this.
const maxControlBytes = 1024;

sealed class LabPacket {
  const LabPacket();
}

/// Once, when the counselor is in the room.
class LabHello extends LabPacket {
  const LabHello({this.coachEnabled = true, this.maxCoachNotes});
  final bool coachEnabled;
  final int? maxCoachNotes;
}

/// One thing the coach or the session did.
class LabActivity extends LabPacket {
  const LabActivity({
    required this.seq,
    required this.t,
    required this.agent,
    required this.kind,
    required this.text,
    this.turn,
  });
  final int seq;
  final double t;
  final String agent;
  final String kind;
  final String text;
  final int? turn;

  bool get isCoachNote => agent == 'coach' && kind == 'note';
  bool get isPaused => agent == 'session' && kind == 'paused';
  bool get isResumed => agent == 'session' && kind == 'resumed';
}

/// The latest skills report (levels, evidence, safety line), whole.
class LabReport extends LabPacket {
  const LabReport(this.data);
  final Map<String, dynamic> data;
}

/// The packet in a decoded `roleplay-lab` message, or null for anything
/// else (an unknown type is ignored, never an error).
LabPacket? parseLabPacket(Map<String, dynamic>? json) {
  if (json == null) return null;
  switch (json['type']) {
    case 'hello':
      final coach = json['coach'];
      return LabHello(
        coachEnabled: coach is Map ? coach['enabled'] != false : true,
        maxCoachNotes: coach is Map && coach['maxNotes'] is num
            ? (coach['maxNotes'] as num).toInt()
            : null,
      );
    case 'activity':
      final data = json['data'];
      final turn = data is Map ? data['turn'] : null;
      return LabActivity(
        seq: (json['seq'] as num?)?.toInt() ?? 0,
        t: (json['t'] as num?)?.toDouble() ?? 0,
        agent: json['agent'] is String ? json['agent'] as String : '',
        kind: json['kind'] is String ? json['kind'] as String : '',
        text: json['text'] is String ? json['text'] as String : '',
        turn: turn is num ? turn.toInt() : null,
      );
    case 'report':
      final data = json['data'];
      return data is Map ? LabReport(data.cast<String, dynamic>()) : null;
    default:
      return null;
  }
}

/// Pause or resume the call (`{type: control, action: pause|resume}`).
Map<String, dynamic> pauseControl({required bool pause}) =>
    {'type': 'control', 'action': pause ? 'pause' : 'resume'};

/// Turn the live coach on or off (`{type: control, action: coach, enabled}`).
Map<String, dynamic> coachControl({required bool enabled}) =>
    {'type': 'control', 'action': 'coach', 'enabled': enabled};

/// Whether a control packet fits the worker's limit.
bool fitsControlLimit(Map<String, dynamic> packet) =>
    utf8.encode(jsonEncode(packet)).length <= maxControlBytes;

/// One caption line.
class LabCaption {
  const LabCaption({required this.id, required this.isYou, required this.text});
  final String id;
  final bool isYou;
  final String text;
}

/// Adds or updates a caption: the counselor's arrive whole, each a better
/// guess than the last (`append: false`); the character's arrive in pieces
/// (`append: true`). Keeps at most [max] lines, newest last.
List<LabCaption> upsertCaption(
  List<LabCaption> captions, {
  required String id,
  required bool isYou,
  required String text,
  required bool append,
  int max = 200,
}) {
  final index = captions.indexWhere((c) => c.id == id);
  final next = [...captions];
  if (index >= 0) {
    final old = next[index];
    next[index] = LabCaption(id: id, isYou: isYou, text: append ? old.text + text : text);
  } else {
    next.add(LabCaption(id: id, isYou: isYou, text: text));
  }
  return next.length > max ? next.sublist(next.length - max) : next;
}

/// What the call screen shows, folded from the packets.
class LabCallState {
  const LabCallState({
    this.coachNotes = const [],
    this.unreadCoachNotes = 0,
    this.paused = false,
    this.coachEnabled = true,
    this.report,
  });

  final List<LabActivity> coachNotes;
  final int unreadCoachNotes;
  final bool paused;
  final bool coachEnabled;
  final Map<String, dynamic>? report;

  LabCallState copyWith({
    List<LabActivity>? coachNotes,
    int? unreadCoachNotes,
    bool? paused,
    bool? coachEnabled,
    Map<String, dynamic>? report,
  }) =>
      LabCallState(
        coachNotes: coachNotes ?? this.coachNotes,
        unreadCoachNotes: unreadCoachNotes ?? this.unreadCoachNotes,
        paused: paused ?? this.paused,
        coachEnabled: coachEnabled ?? this.coachEnabled,
        report: report ?? this.report,
      );

  /// Folds one packet in. [coachOpen]: the counselor is reading the coach
  /// panel, so a new note is not unread.
  LabCallState apply(LabPacket packet, {bool coachOpen = false}) {
    switch (packet) {
      case LabHello():
        return copyWith(coachEnabled: packet.coachEnabled);
      case LabActivity():
        if (packet.isCoachNote) {
          if (coachNotes.any((n) => n.seq == packet.seq)) return this;
          return copyWith(
            coachNotes: [...coachNotes, packet],
            unreadCoachNotes: coachOpen ? 0 : unreadCoachNotes + 1,
          );
        }
        if (packet.isPaused) return copyWith(paused: true);
        if (packet.isResumed) return copyWith(paused: false);
        return this;
      case LabReport():
        return copyWith(report: packet.data);
    }
  }
}

/// `4:05` for an elapsed call.
String formatElapsed(Duration elapsed) {
  final seconds = elapsed.inSeconds < 0 ? 0 : elapsed.inSeconds;
  return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
}

/// Whether the character is speaking: anyone in LiveKit's active speakers
/// other than the counselor (the room holds only the two of them).
bool characterIsSpeaking(Iterable<String> speakerIdentities, String? localIdentity) =>
    speakerIdentities.any((identity) => identity != localIdentity);
