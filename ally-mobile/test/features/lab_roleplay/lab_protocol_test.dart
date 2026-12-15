import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_protocol.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('parseLabPacket', () {
    test('reads the hello coach settings', () {
      final packet = parseLabPacket({
        'type': 'hello',
        'coach': {'enabled': true, 'maxNotes': 10},
      });
      expect(packet, isA<LabHello>());
      expect((packet as LabHello).coachEnabled, isTrue);
      expect(packet.maxCoachNotes, 10);
    });

    test('reads a coach note with its turn', () {
      final packet = parseLabPacket({
        'type': 'activity',
        'seq': 4,
        't': 12.5,
        'agent': 'coach',
        'kind': 'note',
        'text': 'Try reflecting her feeling',
        'data': {'turn': 3},
      }) as LabActivity;
      expect(packet.isCoachNote, isTrue);
      expect(packet.turn, 3);
      expect(packet.t, 12.5);
    });

    test('ignores anything else without failing', () {
      expect(parseLabPacket(null), isNull);
      expect(parseLabPacket({'type': 'inner'}), isNull);
      expect(parseLabPacket({'type': 'report', 'data': 'nope'}), isNull);
    });
  });

  group('LabCallState', () {
    LabActivity note(int seq) =>
        LabActivity(seq: seq, t: seq.toDouble(), agent: 'coach', kind: 'note', text: 'n$seq');

    test('counts unread coach notes until the panel is open', () {
      var state = const LabCallState();
      state = state.apply(note(1));
      state = state.apply(note(2));
      expect(state.unreadCoachNotes, 2);
      state = state.apply(note(3), coachOpen: true);
      expect(state.unreadCoachNotes, 0);
      expect(state.coachNotes.length, 3);
    });

    test('keeps a repeated note once', () {
      final state = const LabCallState().apply(note(1)).apply(note(1));
      expect(state.coachNotes.length, 1);
    });

    test('follows pause and resume from the session', () {
      var state = const LabCallState();
      state = state.apply(const LabActivity(seq: 1, t: 1, agent: 'session', kind: 'paused', text: ''));
      expect(state.paused, isTrue);
      state = state.apply(const LabActivity(seq: 2, t: 2, agent: 'session', kind: 'resumed', text: ''));
      expect(state.paused, isFalse);
    });

    test('a coach turned off at hello stays off', () {
      expect(const LabCallState().apply(const LabHello(coachEnabled: false)).coachEnabled, isFalse);
    });
  });

  group('controls', () {
    test('pause, resume and coach packets match the worker protocol', () {
      expect(pauseControl(pause: true), {'type': 'control', 'action': 'pause'});
      expect(pauseControl(pause: false), {'type': 'control', 'action': 'resume'});
      expect(coachControl(enabled: false), {'type': 'control', 'action': 'coach', 'enabled': false});
      expect(fitsControlLimit(coachControl(enabled: true)), isTrue);
    });
  });

  group('captions', () {
    test('replaces the counselor and appends the character', () {
      var captions = upsertCaption(const [], id: 'a', isYou: true, text: 'Hi', append: false);
      captions = upsertCaption(captions, id: 'a', isYou: true, text: 'Hi there', append: false);
      captions = upsertCaption(captions, id: 'b', isYou: false, text: 'Hey', append: true);
      captions = upsertCaption(captions, id: 'b', isYou: false, text: ' you', append: true);
      expect(captions.map((c) => c.text).toList(), ['Hi there', 'Hey you']);
    });

    test('keeps the newest lines', () {
      var captions = <LabCaption>[];
      for (var i = 0; i < 5; i++) {
        captions = upsertCaption(captions, id: '$i', isYou: false, text: '$i', append: true, max: 3);
      }
      expect(captions.map((c) => c.id).toList(), ['2', '3', '4']);
    });
  });

  test('formats elapsed time', () {
    expect(formatElapsed(const Duration(seconds: 245)), '4:05');
    expect(formatElapsed(Duration.zero), '0:00');
  });

  group('characterIsSpeaking', () {
    test('is the other participant speaking, not the counselor', () {
      expect(characterIsSpeaking(['agent-1'], 'me'), isTrue);
      expect(characterIsSpeaking(['me', 'agent-1'], 'me'), isTrue);
      expect(characterIsSpeaking(['me'], 'me'), isFalse);
      expect(characterIsSpeaking(const [], 'me'), isFalse);
    });
  });
}
