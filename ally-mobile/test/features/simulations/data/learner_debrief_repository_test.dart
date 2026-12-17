import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/features/simulations/data/learner_debrief_repository.dart';

class MockDio extends Mock implements Dio {}

Response<T> _response<T>(T? data) =>
    Response<T>(data: data, statusCode: 200, requestOptions: RequestOptions(path: ''));

/// A full `ready` body, as the backend serves it.
Map<String, dynamic> readyDebriefJson() => {
  'state': 'ready',
  'runId': 'run-1',
  'language': 'en',
  'cards': {
    'opening': 'You stayed with her when it got hard.',
    'important_moment': {
      'turn_index': 7,
      'quote': 'I sometimes think it would be easier not to be here.',
      'handled_well': true,
      'lead': 'You asked about safety directly.',
      'body': 'Asking plainly showed you could hear it.',
      'others': [
        {'turn_index': 12, 'quote': 'Nobody would notice.', 'note': 'Another cue worth checking.'},
      ],
    },
    'what_worked': [
      {'skill': 'Reflection', 'turn_index': 3, 'quote': 'It sounds lonely.', 'lead': 'You named the feeling.', 'body': 'She opened up.'},
      {'skill': 'Pacing', 'turn_index': 5, 'quote': 'Take your time.', 'lead': 'You slowed down.', 'body': 'It gave her room.'},
    ],
    'work_on_this': [
      {
        'skill': 'Open questions',
        'turn_index': 9,
        'quote': 'Did you talk to anyone?',
        'lead': 'A closed question shut the door.',
        'why': 'Yes/no questions end the thread.',
        'try_saying': 'Who have you been able to talk to?',
      },
    ],
    'practise_next': {'skill': 'Open questions', 'reason': 'It came up twice.'},
    'skill_words': [
      {'skill': 'Reflection', 'word': 'strength'},
      {'skill': 'Open questions', 'word': 'keep_practising'},
      {'skill': 'Summarising', 'word': 'didnt_come_up'},
      {'skill': 'Ignored', 'word': 'not_a_word'},
    ],
    'reflective_question': 'What made it hard to ask an open question?',
    'progress_note': 'Your reflections are getting sharper.',
  },
  'corrections': <Object>[],
  'feedback': {'helpful': null, 'flags': <Object>[]},
};

void main() {
  group('LearnerDebriefView.fromJson', () {
    test('parses every card', () {
      final view = LearnerDebriefView.fromJson(readyDebriefJson());
      final cards = view.cards!;
      expect(view.state, LearnerDebriefState.ready);
      expect(view.isShowable, isTrue);
      expect(cards.importantMoment!.others.single.note, 'Another cue worth checking.');
      expect(cards.whatWorked, hasLength(2));
      expect(cards.workOnThis.single.trySaying, 'Who have you been able to talk to?');
      expect(cards.practiseNext!.skill, 'Open questions');
      // An unknown skill word is dropped, not guessed.
      expect(cards.skillWords.map((e) => e.word), [
        DebriefSkillWord.strength,
        DebriefSkillWord.keepPractising,
        DebriefSkillWord.didntComeUp,
      ]);
      expect(cards.progressNote, 'Your reflections are getting sharper.');
      expect(view.helpful, isNull);
    });

    test('distress, support lines, and the roleplays a card may link to', () {
      final json = readyDebriefJson();
      final cards = json['cards'] as Map<String, dynamic>;
      final view = LearnerDebriefView.fromJson({
        ...json,
        'distress': true,
        'supportLines': [
          {'name': 'Tele-MANAS', 'phone': '+91 14416', 'hours': '24 hours', 'isCrisis': true},
          {'name': 'No number', 'phone': ''},
        ],
        'practice': [
          {'id': 42, 'title': 'Grief call'},
          {'id': 'bad', 'title': 'Dropped'},
        ],
        'cards': {
          ...cards,
          'practise_next': {...cards['practise_next'] as Map<String, dynamic>, 'scenario_id': 42},
          'work_on_this': [
            {...(cards['work_on_this'] as List).first as Map<String, dynamic>, 'scenario_id': null},
          ],
        },
      });
      expect(view.distress, isTrue);
      final line = view.supportLines.single;
      expect(line.isCrisis, isTrue);
      expect(line.telUri.toString(), 'tel:+9114416');
      expect(view.practice.single.title, 'Grief call');
      expect(view.cards!.practiseNext!.scenarioId, 42);
      expect(view.practiceFor(42)?.id, 42);
      expect(view.cards!.workOnThis.single.scenarioId, isNull);
      expect(view.practiceFor(null), isNull);
      expect(view.practiceFor(7), isNull);
      // Absent fields: no distress, nothing to link to.
      final plain = LearnerDebriefView.fromJson(readyDebriefJson());
      expect(plain.distress, isFalse);
      expect(plain.supportLines, isEmpty);
      expect(plain.practice, isEmpty);
    });

    test('a practice roleplay says when it is a Lab roleplay; others and older servers say nothing', () {
      final view = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'practice': [
          {'id': 42, 'title': 'Exam stress', 'engine': 'ROLEPLAY_LAB'},
          {'id': 7, 'title': 'Grief call'},
        ],
      });
      expect(view.practiceFor(42)!.isLabRoleplay, isTrue);
      expect(view.practiceFor(7)!.isLabRoleplay, isFalse);
      expect(view.practiceFor(7)!.engine, isNull);
    });

    test('followUp: true only when the server sends true; an older server never sends it', () {
      expect(LearnerDebriefView.fromJson(readyDebriefJson()).followUp, isFalse);
      expect(LearnerDebriefView.fromJson({...readyDebriefJson(), 'followUp': true}).followUp, isTrue);
      expect(LearnerDebriefView.fromJson({...readyDebriefJson(), 'followUp': 'yes'}).followUp, isFalse);
      // A copy made when the learner flags a card keeps it.
      expect(
        LearnerDebriefView.fromJson({...readyDebriefJson(), 'followUp': true}).copyWith(helpful: true).followUp,
        isTrue,
      );
    });

    test('state mapping, and which answers replace today\'s debrief', () {
      LearnerDebriefView of(Map<String, dynamic> json) => LearnerDebriefView.fromJson(json);
      expect(of({'state': 'working', 'steps': ['a', 'b']}).steps, ['a', 'b']);
      expect(of({'state': 'working'}).isShowable, isTrue);
      expect(of({'state': 'on_its_way'}).state, LearnerDebriefState.onItsWay);
      expect(of({'state': 'taking_longer'}).state, LearnerDebriefState.takingLonger);
      expect(of({'state': 'not_available'}).isShowable, isFalse);
      expect(of({'state': 'not_available', 'stopped': true}).isShowable, isTrue);
      expect(of({'state': 'too_short'}).state, LearnerDebriefState.tooShort);
      expect(of({'state': 'not_available'}).isShowable, isFalse);
      expect(of({'state': 'something_new'}).isShowable, isFalse);
      // `ready` without cards has nothing to render.
      expect(of({'state': 'ready'}).isShowable, isFalse);
    });

    test('progress: known keys, guidance topic, revising round; anything else is null', () {
      DebriefProgress? of(Object? progress) =>
          LearnerDebriefView.fromJson({'state': 'working', 'steps': ['a'], 'progress': progress}).progress;
      expect(of({'key': 'past_sessions'})?.key, 'past_sessions');
      expect(of({'key': 'guidance', 'topic': 'safety planning'})?.topic, 'safety planning');
      expect(of({'key': 'guidance'})?.key, 'guidance');
      expect(of({'key': 'guidance'})?.topic, isNull);
      expect(of({'key': 'revising', 'round': 2})?.round, 2);
      expect(of({'key': 'revising'}), isNull);
      expect(of({'key': 'something_new'}), isNull);
      expect(of(null), isNull);
      expect(of('reading'), isNull);
      expect(LearnerDebriefView.fromJson({'state': 'working'}).progress, isNull);
    });

    test('the supervisor\'s view: cards, corrections, flags, helpful, thread', () {
      final view = LearnerDebriefView.fromSupervisorJson({
        'state': 'ready',
        'readOnly': true,
        'cards': readyDebriefJson()['cards'],
        'language': 'hi',
        'corrections': [
          {'section': 'what_worked[0]', 'outcome': 'corrected', 'note': 'Reworded.', 'at': '2026-10-30T12:00:00Z'},
        ],
        'flags': [
          {'section': 'what_worked[0]', 'reason': 'didnt_say', 'note': 'Not mine.', 'status': 'corrected', 'resolutionNote': 'Reworded.'},
          {'section': 'practise_next', 'reason': 'not_a_reason', 'note': null, 'status': 'escalated', 'resolutionNote': null},
        ],
        'helpful': false,
        'thread': [
          {'role': 'learner', 'content': 'Why?', 'at': '2026-10-30T12:00:00Z'},
          {'role': 'ally', 'content': 'Because.', 'at': '2026-10-30T12:00:05Z'},
        ],
      });
      expect(view.state, LearnerDebriefState.ready);
      expect(view.isShowable, isTrue);
      expect(view.language, 'hi');
      expect(view.cards!.whatWorked, hasLength(2));
      expect(view.corrections.single.outcome, DebriefCorrectionOutcome.corrected);
      expect(view.distress, isFalse);
      expect(view.practice, isEmpty);
      final supervisor = view.supervisor!;
      expect(supervisor.helpful, isFalse);
      final flag = supervisor.flagFor('what_worked[0]')!;
      expect(flag.reason, DebriefFlagReason.didntSay);
      expect(flag.note, 'Not mine.');
      expect(flag.status, 'corrected');
      expect(flag.resolutionNote, 'Reworded.');
      expect(supervisor.flagFor('practise_next')!.reason, isNull);
      expect(supervisor.flagFor('important_moment'), isNull);
      expect(supervisor.thread.map((m) => (m.fromLearner, m.content)), [(true, 'Why?'), (false, 'Because.')]);

      final none = LearnerDebriefView.fromSupervisorJson({'state': 'not_available', 'readOnly': true});
      expect(none.isShowable, isFalse);
      expect(none.supervisor!.helpful, isNull);
      expect(none.supervisor!.thread, isEmpty);
    });

    test('corrections and the learner\'s own flags', () {
      final view = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'corrections': [
          {'section': 'what_worked[1]', 'outcome': 'removed', 'note': null, 'at': '2026-10-30T10:00:00Z'},
          {'section': 'practise_next', 'outcome': 'kept', 'note': 'It fits.', 'at': '2026-10-30T10:00:00Z'},
          {'section': 'work_on_this[0]', 'outcome': 'corrected', 'note': 'Reworded.', 'at': '2026-10-31T12:00:00Z'},
        ],
        'feedback': {
          'helpful': true,
          'flags': [
            {'id': 'f1', 'section': 'work_on_this[0]', 'status': 'open', 'canUndoUntil': '2026-10-30T10:10:00Z'},
          ],
        },
      });
      expect(view.corrections.first.removed, isTrue);
      expect(view.corrections[1].outcome, DebriefCorrectionOutcome.kept);
      expect(view.corrections[1].note, 'It fits.');
      final corrected = view.corrections.last;
      expect(corrected.outcome, DebriefCorrectionOutcome.corrected);
      expect(corrected.removed, isFalse);
      expect(corrected.at, DateTime.utc(2026, 10, 31, 12));
      expect(view.helpful, isTrue);
      final flag = view.flags.single;
      expect(flag.canUndoAt(DateTime.utc(2026, 10, 30, 10, 5)), isTrue);
      expect(flag.canUndoAt(DateTime.utc(2026, 10, 30, 10, 11)), isFalse);
    });
  });

  group('flag answers, Ask Ally and course practice (all optional)', () {
    test("a flag's answer parses; an answered flag is no longer open", () {
      final view = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'feedback': {
          'helpful': null,
          'flags': [
            {'id': 'f1', 'section': 'what_worked[0]', 'status': 'open'},
            {
              'id': 'f2',
              'section': 'what_worked[1]',
              'status': 'kept',
              'answer': {'action': 'kept', 'reply': ' You did say it at 2:10. ', 'at': '2026-11-16T10:00:00.000Z'},
            },
            {'id': 'f3', 'section': 'practise_next', 'status': 'open', 'answer': {'action': 'nonsense'}},
          ],
        },
      });
      final flags = view.flags;
      expect(flags[0].answer, isNull);
      expect(flags[0].isOpen, isTrue);
      expect(flags[1].answer!.action, DebriefFlagAnswerAction.kept);
      expect(flags[1].answer!.reply, 'You did say it at 2:10.');
      expect(flags[1].answer!.at, DateTime.utc(2026, 11, 16, 10));
      expect(flags[1].isOpen, isFalse);
      // An unknown action is no answer at all.
      expect(flags[2].answer, isNull);
      expect(view.hasOpenFlag, isTrue);
    });

    test("a card Ally removed counts as removed, with Ally's reply as the reason", () {
      final view = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'corrections': [
          {'section': 'what_worked[0]', 'outcome': 'removed', 'note': 'That line was the client\'s.'},
        ],
        'feedback': {
          'helpful': null,
          'flags': [
            {
              'id': 'f1',
              'section': 'work_on_this[0]',
              'status': 'removed',
              'answer': {'action': 'removed', 'reply': 'You are right, you never asked that.'},
            },
          ],
        },
      });
      expect(view.removedSections, {'what_worked[0]', 'work_on_this[0]'});
      expect(view.removalReason('what_worked[0]'), "That line was the client's.");
      expect(view.removalReason('work_on_this[0]'), 'You are right, you never asked that.');
      expect(view.removalReason('practise_next'), isNull);
    });

    test('askAlly: missing is open (older servers); open:false closes it', () {
      expect(LearnerDebriefView.fromJson(readyDebriefJson()).askAllyOpen, isTrue);
      final closed = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'askAlly': {'open': false, 'reason': 'month'},
      });
      expect(closed.askAllyOpen, isFalse);
      expect(closed.askAlly!.reason, 'month');
      expect(LearnerDebriefView.fromJson({...readyDebriefJson(), 'askAlly': {'open': true}}).askAllyOpen, isTrue);
    });

    test('a practice roleplay may name its course item', () {
      final view = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'practice': [
          {'id': 4, 'title': 'Again', 'trackItemId': 'item-7'},
          {'id': 5, 'title': 'Standalone'},
        ],
      });
      expect(view.practiceFor(4)!.trackItemId, 'item-7');
      expect(view.practiceFor(5)!.trackItemId, isNull);
    });

    test('"Practise this next" falls back to this same roleplay, else nothing', () {
      final view = LearnerDebriefView.fromJson({
        ...readyDebriefJson(),
        'practice': [
          {'id': 5, 'title': 'This one'},
        ],
      });
      expect(view.practiseNextFor(99, thisRoleplay: 5)!.id, 5);
      expect(view.practiseNextFor(null, thisRoleplay: 5)!.id, 5);
      expect(view.practiseNextFor(99), isNull);
      expect(view.practiseNextFor(99, thisRoleplay: 6), isNull);
    });

    test('not_available on a disallowed provider says "not available"', () {
      final view = LearnerDebriefView.fromJson({'state': 'not_available', 'stopped': true, 'reason': 'provider_not_allowed'});
      expect(view.reason, LearnerDebriefView.providerNotAllowed);
      expect(view.isShowable, isTrue);
      // Even without `stopped`.
      expect(LearnerDebriefView.fromJson({'state': 'not_available', 'reason': 'provider_not_allowed'}).stopped, isTrue);
    });
  });

  group('LearnerDebriefRepository', () {
    late MockDio dio;
    late LearnerDebriefRepository repository;

    setUp(() {
      dio = MockDio();
      repository = LearnerDebriefRepository(dio);
    });

    test('GET the session\'s debrief (AuthInterceptor adds /v1)', () async {
      when(() => dio.get<Map<String, dynamic>>('/debriefs/sessions/s-1'))
          .thenAnswer((_) async => _response({'state': 'not_available'}));
      final view = await repository.getDebrief('s-1');
      expect(view.state, LearnerDebriefState.notAvailable);
    });

    test('GET the supervisor\'s view', () async {
      when(() => dio.get<Map<String, dynamic>>(any()))
          .thenAnswer((_) async => _response({'state': 'not_available', 'readOnly': true}));
      final view = await repository.getSupervisorDebrief('s-1');
      expect(view.state, LearnerDebriefState.notAvailable);
      verify(() => dio.get<Map<String, dynamic>>('/debriefs/sessions/s-1/supervisor')).called(1);
    });

    test('PUT helpful', () async {
      when(() => dio.put<void>(any(), data: any(named: 'data'))).thenAnswer((_) async => _response<void>(null));
      await repository.setHelpful('s-1', helpful: false);
      verify(() => dio.put<void>('/debriefs/sessions/s-1/helpful', data: {'helpful': false})).called(1);
    });

    test('POST a flag (note only when given) and read back its undo window', () async {
      when(() => dio.post<Map<String, dynamic>>(any(), data: any(named: 'data')))
          .thenAnswer((_) async => _response({'id': 'f9', 'undoUntil': '2026-10-30T10:10:00Z'}));
      final result = await repository.flagCard('s-1', section: 'what_worked[0]', reason: DebriefFlagReason.didntSay);
      expect(result.id, 'f9');
      expect(result.undoUntil, DateTime.utc(2026, 10, 30, 10, 10));
      verify(
        () => dio.post<Map<String, dynamic>>(
          '/debriefs/sessions/s-1/flags',
          data: {'section': 'what_worked[0]', 'reason': 'didnt_say'},
        ),
      ).called(1);

      await repository.flagCard('s-1', section: 'practise_next', reason: DebriefFlagReason.somethingElse, note: 'Hm');
      verify(
        () => dio.post<Map<String, dynamic>>(
          '/debriefs/sessions/s-1/flags',
          data: {'section': 'practise_next', 'reason': 'something_else', 'note': 'Hm'},
        ),
      ).called(1);
    });

    test('GET a card\'s audio (section URL-encoded), POST read and opened', () async {
      when(() => dio.get<Map<String, dynamic>>(any()))
          .thenAnswer((_) async => _response({'url': 'https://signed/mp3', 'cached': true}));
      expect(await repository.getCardAudioUrl('s-1', 'work_on_this[0]'), 'https://signed/mp3');
      verify(() => dio.get<Map<String, dynamic>>('/debriefs/sessions/s-1/audio/work_on_this%5B0%5D')).called(1);

      when(() => dio.post<void>(any())).thenAnswer((_) async => _response<void>(null));
      when(() => dio.post<void>(any(), data: any(named: 'data'))).thenAnswer((_) async => _response<void>(null));
      await repository.markRead('s-1');
      verify(() => dio.post<void>('/debriefs/sessions/s-1/read')).called(1);
      await repository.markOpened('s-1');
      // Flutter tests run as Android unless told otherwise.
      verify(() => dio.post<void>('/debriefs/sessions/s-1/opened', data: {'platform': 'android'})).called(1);
      expect(LearnerDebriefRepository.replyStreamPath('s-1'), '/debriefs/sessions/s-1/reply/stream');
    });

    test('POST a learner event with the platform', () async {
      when(() => dio.post<void>(any(), data: any(named: 'data'))).thenAnswer((_) async => _response<void>(null));
      await repository.recordEvent('s-1', DebriefLearnerEvent.practiseNextClick);
      verify(
        () => dio.post<void>('/debriefs/sessions/s-1/events', data: {'kind': 'practise_next_click', 'platform': 'android'}),
      ).called(1);

      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      await repository.recordEvent('s-1', DebriefLearnerEvent.leftBeforeReady);
      verify(
        () => dio.post<void>('/debriefs/sessions/s-1/events', data: {'kind': 'left_before_ready', 'platform': 'ios'}),
      ).called(1);
      debugDefaultTargetPlatformOverride = null;
    });

    test('DELETE a flag to undo it', () async {
      when(() => dio.delete<void>(any())).thenAnswer((_) async => _response<void>(null));
      await repository.undoFlag('s-1', 'f9');
      verify(() => dio.delete<void>('/debriefs/sessions/s-1/flags/f9')).called(1);
    });
  });
}
