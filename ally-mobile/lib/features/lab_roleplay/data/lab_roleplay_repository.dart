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

  /// [container]: the course item, case or pathway step it is played as —
  /// inside one, the roleplay is visible even where the Lab never sent it.
  Future<LabRoleplayBrief> getBrief(
    int scenarioId, [
    LabContainer container = const LabContainer(),
  ]) async {
    final query = container.toQuery();
    final response = await _dio.get<Map<String, dynamic>>(
      '/learn/lab-roleplays/$scenarioId',
      queryParameters: query.isEmpty ? null : query,
    );
    return LabRoleplayBrief.fromJson(response.data ?? const {});
  }

  /// The roleplay's portrait (a webp), fetched with the counselor's token
  /// because the route checks the roleplay is visible to them. `null` when it
  /// has none (404); other failures throw.
  Future<Uint8List?> getPortrait(
    int scenarioId, [
    LabContainer container = const LabContainer(),
  ]) async {
    final query = container.toQuery();
    try {
      final response = await _dio.get<List<int>>(
        '/learn/lab-roleplays/$scenarioId/portrait',
        queryParameters: query.isEmpty ? null : query,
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

/// A Lab roleplay as one screen asks for it: the roleplay, and the course
/// item, case or pathway step it is played as (empty when standalone).
typedef LabRoleplayRequest = ({int scenarioId, LabContainer container});

final labRoleplayBriefProvider =
    FutureProvider.autoDispose.family<LabRoleplayBrief, LabRoleplayRequest>((ref, request) {
  return ref.watch(labRoleplayRepositoryProvider).getBrief(request.scenarioId, request.container);
});

/// The portrait's bytes, kept while the join and call screens use it. A
/// failed fetch shows the initials instead of an error: the call still works.
final labRoleplayPortraitProvider =
    FutureProvider.autoDispose.family<Uint8List?, LabRoleplayRequest>((ref, request) async {
  try {
    return await ref
        .watch(labRoleplayRepositoryProvider)
        .getPortrait(request.scenarioId, request.container);
  } catch (_) {
    return null;
  }
});
