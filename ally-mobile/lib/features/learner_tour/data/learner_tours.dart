import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../account/data/account_repository.dart';
import '../../account/data/user_profile.dart';

/// Learner tours (OPP-0508): a short welcome tour on the Learn tab, and a
/// two-card tour the first time a learner opens each kind of course item.
/// The server remembers which tours each learner has seen (per account, so
/// the web and this app agree); the words live in `assets/locales` under
/// `learnerTour`.
const String welcomeTour = 'welcome';

String itemTourKey(String itemType) => 'item:$itemType';

/// The course item kinds that have a tour; the same list as the backend's.
const List<String> tourItemTypes = [
  'ROLEPLAY',
  'CASE',
  'QUIZ',
  'ARTICLE',
  'VIDEO',
  'JOURNAL',
  'ANNOTATED_ARTIFACT',
  'GAME',
  'BRANCHING_SCENARIO',
  'BUCKET_SORT',
];

/// Locale key stems for a tour's cards, in order; null for a tour this
/// build has no words for (a newer item kind), which then never shows.
List<String>? tourStepKeys(String tourKey) {
  if (tourKey == welcomeTour) {
    return const ['welcome', 'learn', 'progress', 'help'].map((s) => 'learnerTour.welcome.$s').toList();
  }
  if (!tourKey.startsWith('item:')) return null;
  final type = tourKey.substring('item:'.length);
  if (!tourItemTypes.contains(type)) return null;
  return const ['what', 'how'].map((s) => 'learnerTour.item.$type.$s').toList();
}

// Anyone who also runs, reviews or supervises is not new to the app.
const Set<String> _staffRoles = {
  'ADMIN',
  'HELPLINE_SUPERVISOR',
  'SIMULATION_REVIEWER',
  'SCRIBE_REVIEWER',
  'SUPER_ADMIN',
  'SUPER_DUPER_ADMIN',
  'MULTI_TENANT_ADMIN',
  'PLATFORM_ADMIN',
};

/// Tours are for learners only, for now: a learner role and no staff role.
/// Reads `roles`, falling back to the single legacy `role`.
bool isLearnerOnly(UserProfile? user) {
  if (user == null) return false;
  final held = user.roles.isNotEmpty ? user.roles : [if (user.role != null) user.role!];
  return held.contains('LEARNER') && !held.any(_staffRoles.contains);
}

class LearnerTourRepository {
  LearnerTourRepository(this._dio);

  final Dio _dio;

  static const _mine = '/learner-tours/me';

  static Set<String> _seenOf(Response<Map<String, dynamic>> response) =>
      ((response.data?['seen'] as List<dynamic>?) ?? const []).whereType<String>().toSet();

  Future<Set<String>> seen() async => _seenOf(await _dio.get<Map<String, dynamic>>(_mine));

  Future<Set<String>> markSeen(String tourKey) async =>
      _seenOf(await _dio.put<Map<String, dynamic>>('$_mine/${Uri.encodeComponent(tourKey)}'));

  Future<void> reset() => _dio.delete<void>(_mine);
}

final learnerTourRepositoryProvider = Provider<LearnerTourRepository>(
  (ref) => LearnerTourRepository(ref.watch(apiClientProvider)),
);

/// The tours this learner has seen. Null while loading, for anyone who is
/// not a learner, or when the list could not be loaded: no tour shows then,
/// rather than one flashing up for someone who has already seen it.
class LearnerToursController extends AsyncNotifier<Set<String>?> {
  @override
  Future<Set<String>?> build() async {
    final user = await ref.watch(currentUserProvider.future);
    if (!isLearnerOnly(user)) return null;
    try {
      return await ref.read(learnerTourRepositoryProvider).seen();
    } catch (_) {
      return null;
    }
  }

  /// Closed is closed (Done, Skip or back): hidden at once, whatever the
  /// network does. A failed save only means it may show once more next time.
  Future<void> markSeen(String tourKey) async {
    final current = state.value;
    if (current == null || current.contains(tourKey)) return;
    state = AsyncData({...current, tourKey});
    try {
      await ref.read(learnerTourRepositoryProvider).markSeen(tourKey);
    } catch (_) {}
  }

  /// "Replay the tours": every tour shows again, the next time it applies.
  Future<void> reset() async {
    await ref.read(learnerTourRepositoryProvider).reset();
    if (state.value != null) state = const AsyncData(<String>{});
  }
}

final learnerToursProvider =
    AsyncNotifierProvider<LearnerToursController, Set<String>?>(LearnerToursController.new);

/// Whether this tour should open now.
final learnerTourOpenProvider = Provider.family<bool, String>((ref, tourKey) {
  final seen = ref.watch(learnerToursProvider).value;
  return seen != null && !seen.contains(tourKey) && tourStepKeys(tourKey) != null;
});

/// Whether to offer "Replay the tours" (learners only).
final canReplayToursProvider = Provider<bool>(
  (ref) => isLearnerOnly(ref.watch(currentUserProvider).value),
);
