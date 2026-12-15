import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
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

  /// The roleplay's portrait (a webp), fetched with the counselor's token
  /// because the route checks the roleplay is visible to them. `null` when it
  /// has none (404); other failures throw.
  Future<Uint8List?> getPortrait(int scenarioId) async {
    try {
      final response = await _dio.get<List<int>>(
        '/learn/lab-roleplays/$scenarioId/portrait',
        options: Options(responseType: ResponseType.bytes),
      );
      final bytes = response.data;
      return bytes == null || bytes.isEmpty ? null : Uint8List.fromList(bytes);
    } on DioException catch (error) {
      if (error.response?.statusCode == 404) return null;
      rethrow;
    }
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

/// The portrait's bytes, kept while the join and call screens use it. A
/// failed fetch shows the initials instead of an error: the call still works.
final labRoleplayPortraitProvider =
    FutureProvider.autoDispose.family<Uint8List?, int>((ref, scenarioId) async {
  try {
    return await ref.watch(labRoleplayRepositoryProvider).getPortrait(scenarioId);
  } catch (_) {
    return null;
  }
});
