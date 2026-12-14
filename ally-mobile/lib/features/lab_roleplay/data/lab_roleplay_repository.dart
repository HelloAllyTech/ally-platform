import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import 'lab_roleplay_models.dart';

/// Released Roleplay Lab roleplays: the join brief, starting a call and its
/// results (ally-be `src/roleplay-lab-release/`, `/api/v1/learn/lab-roleplays`).
/// Every route is scoped to the counselor's organization and own sessions.
class LabRoleplayRepository {
  LabRoleplayRepository(this._dio);

  final Dio _dio;

  Future<LabRoleplayBrief> getBrief(int scenarioId) async {
    final response = await _dio.get<Map<String, dynamic>>('/learn/lab-roleplays/$scenarioId');
    return LabRoleplayBrief.fromJson(response.data ?? const {});
  }

  /// Same start checks as a Simulation (credits, one active session, the
  /// course item when [trackItemProgressId] is set), plus the Lab's own.
  Future<LabSession> start(
    int scenarioId, {
    String? trackItemProgressId,
    String? caseSessionItemId,
    String? scenarioPathSessionItemId,
    String platform = 'mobile',
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/learn/lab-roleplays/$scenarioId/sessions',
      data: {
        'trackItemProgressId': ?trackItemProgressId,
        'caseSessionItemId': ?caseSessionItemId,
        'scenarioPathSessionItemId': ?scenarioPathSessionItemId,
        'platform': platform,
      },
    );
    return LabSession.fromJson(response.data ?? const {});
  }

  Future<LabResult> getResult(String scenarioSessionId) async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/learn/lab-roleplays/sessions/$scenarioSessionId',
    );
    return LabResult.fromJson(response.data ?? const {});
  }
}

final labRoleplayRepositoryProvider = Provider<LabRoleplayRepository>((ref) {
  return LabRoleplayRepository(ref.watch(apiClientProvider));
});

final labRoleplayBriefProvider =
    FutureProvider.autoDispose.family<LabRoleplayBrief, int>((ref, scenarioId) {
  return ref.watch(labRoleplayRepositoryProvider).getBrief(scenarioId);
});
