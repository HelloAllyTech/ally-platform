import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/core/permissions/permissions_repository.dart';
import 'package:ally_mobile_flutter/core/settings/settings_repository.dart';
import 'package:ally_mobile_flutter/core/widgets/app_button.dart';
import 'package:ally_mobile_flutter/features/account/data/account_repository.dart';
import 'package:ally_mobile_flutter/features/account/data/user_profile.dart';
import 'package:ally_mobile_flutter/features/calllog/data/call_log_repository.dart';
import 'package:ally_mobile_flutter/features/calllog/data/call_summary_fields.dart';
import 'package:ally_mobile_flutter/features/calllog/data/custom_fields_repository.dart';
import 'package:ally_mobile_flutter/features/calllog/presentation/call_summary_screen.dart';

import '../../../support/pump_app.dart';

class MockCallLogRepository extends Mock implements CallLogRepository {}

class MockCustomFieldsRepository extends Mock implements CustomFieldsRepository {}

final _log = CallLogItem(
  id: 1001,
  startedAt: '2026-01-01T10:00:00Z',
  endedAt: '2026-01-01T10:10:00Z',
  status: 'generated',
  sessionName: 'Walk-in #1',
  score: 88,
);

UserProfile _user(int id) =>
    UserProfile(id: id, email: 'me@example.com', name: 'Me', phone: '', profileImageUrl: null, profileCompleted: true);

void main() {
  testWidgets(
    'custom fields: render per section, respect edit permission, and save through upsertValues',
    (tester) async {
      final repository = MockCallLogRepository();
      final customFieldsRepository = MockCustomFieldsRepository();
      final summary = CallSummaryDetails(counselorId: 7, fields: {'callId': 1001});

      when(() => repository.getCallSummary(1001)).thenAnswer((_) async => summary);
      when(() => repository.getChatMessages(1001)).thenAnswer((_) async => []);

      when(() => customFieldsRepository.getDefinitions()).thenAnswer(
        (_) async => [
          const CustomFieldDefinition(
            id: 'cf-referral',
            name: 'Referral Source',
            fieldType: CustomFieldType.text,
            sectionKey: 'featuresAndDemographics',
            editPermission: CustomFieldEditPermission.both,
          ),
          const CustomFieldDefinition(
            id: 'cf-billing-code',
            name: 'Billing Code',
            fieldType: CustomFieldType.text,
            sectionKey: 'featuresAndDemographics',
            editPermission: CustomFieldEditPermission.adminOnly,
          ),
        ],
      );
      when(() => customFieldsRepository.getValues(1001)).thenAnswer(
        (_) async => const [
          CustomFieldValue(fieldDefinitionId: 'cf-referral', value: 'Phone'),
          CustomFieldValue(fieldDefinitionId: 'cf-billing-code', value: 'BC-42'),
        ],
      );
      when(() => customFieldsRepository.upsertValues(1001, any())).thenAnswer((_) async {});

      await pumpApp(
        tester,
        CallSummaryScreen(log: _log),
        overrides: [
          callLogRepositoryProvider.overrideWithValue(repository),
          customFieldsRepositoryProvider.overrideWithValue(customFieldsRepository),
          customFieldsEnabledProvider.overrideWith((ref) async => true),
          summaryVisibleFieldsProvider.overrideWith((ref) async => [for (final f in summaryFieldDefs) f.key]),
          // The call's own counsellor (counselorId: 7), but not an admin —
          // RN's `SectionWrapper.tsx` gates the section's whole edit-mode
          // toggle on `sectionConfig.canEdit && (isAdmin || isCounsellorForCall)`;
          // a custom field's own BOTH/ADMIN_ONLY/COUNSELLOR_ONLY permission
          // only decides which fields become editable INSIDE an
          // already-unlocked section, it can never unlock edit mode by
          // itself for a user who is neither admin nor the call's
          // counsellor. Needs counsellor-or-admin access to prove the
          // ADMIN_ONLY-vs-BOTH distinction below at all.
          userPermissionsProvider.overrideWith((ref) async => const <String>[]),
          currentUserProvider.overrideWith((ref) async => _user(7)),
        ],
      );

      await tester.tap(find.text('Features & Demographics'));
      await tester.pumpAndSettle();

      // Both custom fields render under their tenant-configured name, in the
      // section their sectionKey maps to.
      expect(find.text('Referral Source:'), findsOneWidget);
      expect(find.text('Billing Code:'), findsOneWidget);

      // Not yet editing this section: both fields show as plain text,
      // regardless of their own per-field permission.
      expect(find.byKey(const ValueKey('cf-referral')), findsNothing);
      expect(find.byKey(const ValueKey('cf-billing-code')), findsNothing);
      expect(find.text('Phone'), findsOneWidget);
      expect(find.text('BC-42'), findsOneWidget);

      // Enter edit mode via the section's pencil button (counsellor-for-call
      // grants section-level edit access).
      await tester.tap(find.byKey(const ValueKey('section-edit-featuresAndDemographics')));
      await tester.pumpAndSettle();

      // ADMIN_ONLY, current user is the counsellor but not an admin: stays
      // read-only (no text input) even while the section is editing.
      expect(find.byKey(const ValueKey('cf-billing-code')), findsNothing);
      expect(find.text('BC-42'), findsOneWidget);

      // BOTH permission: renders as a real, editable text input seeded
      // with its current value.
      final referralField = find.byKey(const ValueKey('cf-referral'));
      expect(referralField, findsOneWidget);
      expect(tester.widget<TextField>(find.descendant(of: referralField, matching: find.byType(TextField))).controller!.text, 'Phone');

      await tester.enterText(referralField, 'Walk-in');
      await tester.pumpAndSettle();

      // Scribe v2: a dirty custom field alone shows the global Save button
      // (it now saves custom fields too). The section tick still saves them.
      expect(find.byType(AppButton), findsOneWidget, reason: 'a custom field is dirty');
      // Invoke onPressed directly rather than a pixel-coordinate tap — like
      // this file's sibling test, focusing the text field above scrolled
      // the list to keep it visible, which can carry the tick button
      // off-screen for a real hit-test.
      final tickButton = tester.widget<GestureDetector>(
        find.byKey(const ValueKey('section-tick-featuresAndDemographics')),
      );
      tickButton.onTap!();
      await tester.pumpAndSettle();

      // Only the dirty custom field is sent, through upsertValues — not
      // updateCallSummary, which is never called since no built-in field
      // changed.
      verifyNever(() => repository.updateCallSummary(any(), any()));
      final captured = verify(() => customFieldsRepository.upsertValues(1001, captureAny())).captured.single
          as List<({String fieldDefinitionId, String? value})>;
      expect(captured, [(fieldDefinitionId: 'cf-referral', value: 'Walk-in')]);

      // The tick exits edit mode — fields show as plain text again.
      expect(find.byKey(const ValueKey('cf-referral')), findsNothing);
      expect(find.text('Walk-in'), findsOneWidget);
    },
  );

  testWidgets(
    'custom fields: the global Save persists a picked value without the section tick',
    (tester) async {
      // The reported bug: a counsellor picked Ongoing Risk → Running Away,
      // pressed the bottom Save (not the section tick), and the value was
      // never sent — reopening the note showed it blank.
      final repository = MockCallLogRepository();
      final customFieldsRepository = MockCustomFieldsRepository();
      final summary = CallSummaryDetails(counselorId: 7, fields: {'callId': 1001});

      when(() => repository.getCallSummary(1001)).thenAnswer((_) async => summary);
      when(() => repository.getChatMessages(1001)).thenAnswer((_) async => []);
      when(() => customFieldsRepository.getDefinitions()).thenAnswer(
        (_) async => [
          const CustomFieldDefinition(
            id: 'cf-referral',
            name: 'Referral Source',
            fieldType: CustomFieldType.text,
            sectionKey: 'featuresAndDemographics',
            editPermission: CustomFieldEditPermission.both,
          ),
        ],
      );
      when(() => customFieldsRepository.getValues(1001)).thenAnswer(
        (_) async => const [CustomFieldValue(fieldDefinitionId: 'cf-referral', value: 'Phone')],
      );
      when(() => customFieldsRepository.upsertValues(1001, any())).thenAnswer((_) async {});

      await pumpApp(
        tester,
        CallSummaryScreen(log: _log),
        overrides: [
          callLogRepositoryProvider.overrideWithValue(repository),
          customFieldsRepositoryProvider.overrideWithValue(customFieldsRepository),
          customFieldsEnabledProvider.overrideWith((ref) async => true),
          summaryVisibleFieldsProvider.overrideWith((ref) async => [for (final f in summaryFieldDefs) f.key]),
          userPermissionsProvider.overrideWith((ref) async => const <String>[]),
          currentUserProvider.overrideWith((ref) async => _user(7)),
        ],
      );

      // Bundled translations load once per file; a later test may see raw keys.
      final header = find.text('Features & Demographics').evaluate().isNotEmpty
          ? find.text('Features & Demographics')
          : find.text('summary.sections.featuresAndDemographics');
      await tester.tap(header);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('section-edit-featuresAndDemographics')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey('cf-referral')), 'Walk-in');
      await tester.pumpAndSettle();

      final save = tester.widget<AppButton>(find.byType(AppButton));
      save.onPressed!();
      await tester.pumpAndSettle();

      final captured = verify(() => customFieldsRepository.upsertValues(1001, captureAny())).captured.single
          as List<({String fieldDefinitionId, String? value})>;
      expect(captured, [(fieldDefinitionId: 'cf-referral', value: 'Walk-in')]);
    },
  );

  testWidgets('custom fields: nothing renders when the tenant toggle is off', (tester) async {
    final repository = MockCallLogRepository();
    final customFieldsRepository = MockCustomFieldsRepository();
    final summary = CallSummaryDetails(counselorId: 7, fields: {'callId': 1001});

    when(() => repository.getCallSummary(1001)).thenAnswer((_) async => summary);
    when(() => repository.getChatMessages(1001)).thenAnswer((_) async => []);

    await pumpApp(
      tester,
      CallSummaryScreen(log: _log),
      overrides: [
        callLogRepositoryProvider.overrideWithValue(repository),
        customFieldsRepositoryProvider.overrideWithValue(customFieldsRepository),
        customFieldsEnabledProvider.overrideWith((ref) async => false),
        summaryVisibleFieldsProvider.overrideWith((ref) async => [for (final f in summaryFieldDefs) f.key]),
      ],
    );
    await tester.pumpAndSettle();

    // The enabled-toggle gate lives in _SummaryTabState.build itself (not
    // inside a per-section widget), so this holds regardless of which
    // section is expanded — no need to expand one to prove it.
    verifyNever(() => customFieldsRepository.getDefinitions());
    verifyNever(() => customFieldsRepository.getValues(any()));
  });

  // Last: bundled translations load once per file, and the tests above
  // expect English text.
  _requiredFieldTests();
}

void _requiredFieldTests() {
  group('a required custom field', () {
    Future<(MockCallLogRepository, MockCustomFieldsRepository)> pumpWithRequired(
      WidgetTester tester, {
      String? riskValue,
    }) async {
      final repository = MockCallLogRepository();
      final customFieldsRepository = MockCustomFieldsRepository();
      when(() => repository.getCallSummary(1001))
          .thenAnswer((_) async => CallSummaryDetails(counselorId: 7, fields: {'callId': 1001}));
      when(() => repository.getChatMessages(1001)).thenAnswer((_) async => []);
      when(() => customFieldsRepository.getDefinitions()).thenAnswer(
        (_) async => [
          const CustomFieldDefinition(
            id: 'cf-referral',
            name: 'Referral Source',
            fieldType: CustomFieldType.text,
            sectionKey: 'featuresAndDemographics',
            editPermission: CustomFieldEditPermission.both,
          ),
          const CustomFieldDefinition(
            id: 'cf-risk',
            name: 'Risk of running away',
            fieldType: CustomFieldType.boolean,
            sectionKey: 'featuresAndDemographics',
            editPermission: CustomFieldEditPermission.both,
            required: true,
          ),
        ],
      );
      when(() => customFieldsRepository.getValues(1001)).thenAnswer(
        (_) async => [
          const CustomFieldValue(fieldDefinitionId: 'cf-referral', value: 'Phone'),
          if (riskValue != null) CustomFieldValue(fieldDefinitionId: 'cf-risk', value: riskValue),
        ],
      );
      when(() => customFieldsRepository.upsertValues(1001, any())).thenAnswer((_) async {});

      await pumpApp(
        tester,
        CallSummaryScreen(log: _log),
        overrides: [
          callLogRepositoryProvider.overrideWithValue(repository),
          customFieldsRepositoryProvider.overrideWithValue(customFieldsRepository),
          customFieldsEnabledProvider.overrideWith((ref) async => true),
          summaryVisibleFieldsProvider.overrideWith((ref) async => [for (final f in summaryFieldDefs) f.key]),
          userPermissionsProvider.overrideWith((ref) async => const <String>[]),
          currentUserProvider.overrideWith((ref) async => _user(7)),
        ],
      );
      // Bundled translations load once per file; a later test may see raw keys.
      final header = find.text('Features & Demographics').evaluate().isNotEmpty
          ? find.text('Features & Demographics')
          : find.text('summary.sections.featuresAndDemographics');
      await tester.tap(header);
      await tester.pumpAndSettle();
      return (repository, customFieldsRepository);
    }

    // The message, or its raw key when this file's translations aren't loaded.
    Finder missingToast() {
      final english = find.text('Answer Risk of running away before you finish');
      return english.evaluate().isNotEmpty ? english : find.text('summary.requiredMissing');
    }

    Future<void> editAndSave(WidgetTester tester) async {
      await tester.tap(find.byKey(const ValueKey('section-edit-featuresAndDemographics')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey('cf-referral')), 'Walk-in');
      await tester.pumpAndSettle();
      tester.widget<AppButton>(find.byType(AppButton)).onPressed!();
      await tester.pumpAndSettle();
    }

    testWidgets('is marked with an asterisk', (tester) async {
      await pumpWithRequired(tester);
      expect(find.text('Risk of running away *:'), findsOneWidget);
    });

    testWidgets('Save keeps the edit but stops and names the unanswered field', (tester) async {
      final (_, customFields) = await pumpWithRequired(tester);
      await editAndSave(tester);

      // What was typed is still saved...
      verify(() => customFields.upsertValues(1001, any())).called(1);
      // ...but the counsellor is told what is missing instead of moving on.
      expect(missingToast(), findsOneWidget);
      // Let the toast's 3s timer run out: a timer left pending fails the test.
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
    });

    testWidgets('Save finishes normally once it is answered, even with No', (tester) async {
      await pumpWithRequired(tester, riskValue: 'false');
      await editAndSave(tester);

      expect(missingToast(), findsNothing);
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
    });
  });

  test('blank answers: nothing, empty text and an empty multi-select', () {
    expect(isBlankCustomFieldAnswer(null), isTrue);
    expect(isBlankCustomFieldAnswer('  '), isTrue);
    expect(isBlankCustomFieldAnswer('[]'), isTrue);
    expect(isBlankCustomFieldAnswer('false'), isFalse);
  });

  test('required is read from the API and defaults to false', () {
    final base = {
      'id': 'x',
      'name': 'X',
      'fieldType': 'BOOLEAN',
      'sectionKey': 's',
      'editPermission': 'BOTH',
    };
    expect(CustomFieldDefinition.fromJson({...base, 'required': true}).required, isTrue);
    expect(CustomFieldDefinition.fromJson(base).required, isFalse);
  });
}
