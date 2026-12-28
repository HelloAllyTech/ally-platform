import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_roleplay_models.dart';
import 'package:ally_mobile_flutter/features/simulations/data/simulation_models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('a Lab entry in the Simulations list is marked, with its play state', () {
    final scenario = Scenario.fromJson({
      'id': 42,
      'title': 'Exam stress',
      'engine': 'ROLEPLAY_LAB',
      'labRoleplay': {'code': 'LAB-001', 'playState': 'updating', 'focusSkills': []},
    });
    expect(scenario.isLabRoleplay, isTrue);
    expect(scenario.labRoleplay!.playState, LabPlayState.updating);

    final simulation = Scenario.fromJson({'id': 1, 'title': 'Sim', 'engine': 'SIMULATION'});
    expect(simulation.isLabRoleplay, isFalse);
  });

  test('an unknown play state is unavailable, not a crash', () {
    expect(labPlayStateFrom('later'), LabPlayState.unavailable);
  });

  test('the brief keeps the coach on unless the server says otherwise', () {
    final brief = LabRoleplayBrief.fromJson({
      'scenarioId': 42,
      'title': 'Exam stress',
      'summary': 'A student who cannot sleep.',
      'setting': 'phone',
      'focusSkills': [
        {'code': 'MS-02', 'name': 'Reflecting feelings', 'definition': 'd'},
      ],
      'playState': 'available',
    });
    expect(brief.coachOnAtStart, isTrue);
    expect(brief.focusSkills.single.name, 'Reflecting feelings');
  });

  test('the brief says whether there is a portrait, and defaults to none', () {
    expect(LabRoleplayBrief.fromJson({'title': 'Priya', 'portrait': true}).hasPortrait, isTrue);
    expect(LabRoleplayBrief.fromJson({'title': 'Priya', 'portrait': false}).hasPortrait, isFalse);
    expect(LabRoleplayBrief.fromJson({'title': 'Priya'}).hasPortrait, isFalse);
    expect(LabRoleplayBrief.fromJson({'title': 'Priya', 'portrait': 'yes'}).hasPortrait, isFalse);
  });

  test('results carry the score, the cap and why, levels and coach notes', () {
    final result = LabResult.fromJson({
      'scenarioSessionId': 'ss-1',
      'title': 'Exam stress',
      'status': 'ready',
      'score': 49,
      'capped': true,
      'cap': 49,
      'capReason': "You didn't ask about safety in this call, so the score is capped at 49.",
      'safety': {'asked': false, 'line': 'No one asked Priya about their safety.'},
      'skills': [
        {
          'skill': 'MS-02',
          'name': 'Reflecting',
          'level': 4,
          'levelName': 'Advanced',
          'shown': ['Reflected a feeling'],
          'missing': [],
          'unhelpful': [
            {'behaviour': 'Rushed', 'quote': 'So anyway'},
          ],
        },
      ],
      'transcript': [
        {'seq': 1, 't': 1, 'speaker': 'you', 'text': 'Hi'},
        {'seq': 2, 't': 2, 'speaker': 'character', 'text': 'Hey'},
      ],
      'coachNotes': [
        {'t': 3, 'turn': 1, 'text': 'Try a reflection'},
      ],
      'durationS': 300,
    });
    expect(result.status, LabResultStatus.ready);
    expect(result.score, 49);
    expect(result.capped, isTrue);
    expect(result.safetyAsked, isFalse);
    expect(result.skills.single.unhelpful.single.quote, 'So anyway');
    expect(result.transcript.first.isYou, isTrue);
    expect(result.coachNotes.single.turn, 1);
  });

  test('a result says whether a debrief is coming; an older server reads as on', () {
    expect(LabResult.fromJson(const {'status': 'ready'}).debrief, isTrue);
    expect(LabResult.fromJson(const {'status': 'ready', 'debrief': true}).debrief, isTrue);
    expect(LabResult.fromJson(const {'status': 'ready', 'debrief': false}).debrief, isFalse);
  });

  test('a pending result is pending', () {
    expect(LabResult.fromJson({'status': 'pending'}).status, LabResultStatus.pending);
    expect(LabResult.fromJson(const {}).status, LabResultStatus.pending);
  });
  test('a container keeps only the ids it has, and compares by value', () {
    final container = LabContainer.fromMap({'caseSessionItemId': 'csi-1', 'trackItemProgressId': '', 'other': 'x'});
    expect(container.toQuery(), {'caseSessionItemId': 'csi-1'});
    expect(container, const LabContainer(caseSessionItemId: 'csi-1'));
    expect(container.hashCode, const LabContainer(caseSessionItemId: 'csi-1').hashCode);
    expect(const LabContainer().isEmpty, isTrue);
  });

  test('the Lab call route carries the item, and none without one', () {
    expect(labRoleplayLocation(7), '/lab-roleplay/7');
    expect(
      labRoleplayLocation(7, const LabContainer(trackItemProgressId: 'tip-1')),
      '/lab-roleplay/7?trackItemProgressId=tip-1',
    );
  });

  test('a withheld assessment result says so and keeps the item it was played as', () {
    final result = LabResult.fromJson({
      'scenarioSessionId': 'ss-1',
      'scenarioId': 7,
      'title': 'Exam stress',
      'status': 'ready',
      'resultsHidden': true,
      'score': null,
      'skills': [],
      'coachNotes': [],
      'caseSessionItemId': 'csi-1',
    });
    expect(result.resultsHidden, isTrue);
    expect(result.scenarioId, 7);
    expect(result.container, const LabContainer(caseSessionItemId: 'csi-1'));
    expect(LabResult.fromJson({'scenarioSessionId': 'ss-1', 'status': 'ready'}).resultsHidden, isFalse);
  });
}
