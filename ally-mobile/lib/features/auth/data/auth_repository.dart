import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_routes.dart';

/// Mirrors ally-mobile (React Native)'s `src/constants/general.ts`
/// `ALLOWED_ROLES` — exactly which roles this client is allowed to sign in
/// as. Keep in sync with that file.
const _allowedRoles = [
  'COUNSELOR',
  'LEARNER',
  'SIMULATION_REVIEWER',
  'SCRIBE_REVIEWER',
];

/// One organisation an email has an account in (ally-be
/// docs/multi-org-login.md).
class OrgChoice {
  const OrgChoice({required this.tenantId, required this.name});

  final String tenantId;
  final String name;
}

/// Thrown by the sign-in calls when the email has accounts in several
/// organisations: the person picks one ([organisations]) and the app
/// finishes with [AuthRepository.selectOrganisation] and [selectionToken]
/// (single use, 5 minutes). Someone with one account never sees it.
class OrgSelectionRequired implements Exception {
  const OrgSelectionRequired({required this.selectionToken, required this.organisations});

  final String selectionToken;
  final List<OrgChoice> organisations;
}

typedef _Tokens = (String accessToken, String refreshToken);

/// Tokens from a sign-in answer, or [OrgSelectionRequired] when it lists
/// organisations instead.
_Tokens _tokensOrChoice(Map<String, dynamic>? data) {
  if (data?['requiresOrgSelection'] == true) {
    final orgs = (data!['organisations'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map((o) => OrgChoice(tenantId: '${o['tenantId']}', name: o['name'] as String? ?? ''))
        .toList();
    throw OrgSelectionRequired(selectionToken: data['selectionToken'] as String, organisations: orgs);
  }
  return (data!['accessToken'] as String, data['refreshToken'] as String);
}

/// Ported from ally-mobile (React Native)'s `src/services/authApi.ts`.
/// Email+OTP, Google, and Apple all hit the same real backend contract.
///
/// Google/Apple sign-in still can't complete an actual round-trip on a
/// released build of this app until its own distinct package name/bundle ID
/// has an OAuth client registered (SHA-1 fingerprint for Android, bundle ID
/// for iOS) in Google Cloud/Apple Developer Portal — that's console setup,
/// not something fixable in code. `AppConfig.googleWebClientId` being empty
/// is how the login screen detects that and disables the button rather
/// than launching a flow that can only fail. OTP needs none of that —
/// plain REST calls — so it remains the fast path to a real session for
/// testing every other screen in the meantime.
class AuthRepository {
  AuthRepository(this._dio);

  final Dio _dio;

  /// Returns the OTP's real server-side expiry in seconds, when the backend
  /// sends one — RN's `GenerateOtpResponse.expiresIn`, used to show "this
  /// code expires in N minutes" rather than always assuming the default.
  Future<int?> generateOtp(String email) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiRoutes.authGenerateOtp,
      data: {'email': email, 'allowedRoles': _allowedRoles, 'appType': 'APP'},
    );
    return (response.data?['expiresIn'] as num?)?.toInt();
  }

  /// Returns the real accessToken/refreshToken pair on success; throws
  /// [OrgSelectionRequired] when the email has accounts in several
  /// organisations.
  Future<(String accessToken, String refreshToken)> verifyOtp({
    required String email,
    required String otp,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiRoutes.authVerifyOtp,
      data: {'email': email, 'otp': otp, 'allowedRoles': _allowedRoles, 'supportsOrgSelection': true},
    );
    return _tokensOrChoice(response.data);
  }

  Future<(String accessToken, String refreshToken)> loginWithGoogle(String idToken) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiRoutes.authGoogleLogin,
      data: {'idToken': idToken, 'allowedRoles': _allowedRoles, 'supportsOrgSelection': true},
    );
    return _tokensOrChoice(response.data);
  }

  Future<(String accessToken, String refreshToken)> loginWithApple({
    required String identityToken,
    String? authorizationCode,
    String? givenName,
    String? familyName,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiRoutes.authAppleLogin,
      data: {
        'identityToken': identityToken,
        'authorizationCode': ?authorizationCode,
        if (givenName != null || familyName != null)
          'fullName': {
            'givenName': ?givenName,
            'familyName': ?familyName,
          },
        'allowedRoles': _allowedRoles,
        'supportsOrgSelection': true,
      },
    );
    return _tokensOrChoice(response.data);
  }

  /// Finishes a sign-in that listed organisations: the tokens for the
  /// account in [tenantId].
  Future<(String accessToken, String refreshToken)> selectOrganisation({
    required String selectionToken,
    required String tenantId,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiRoutes.authSelectOrganisation,
      data: {'selectionToken': selectionToken, 'tenantId': tenantId},
    );
    return (
      response.data!['accessToken'] as String,
      response.data!['refreshToken'] as String,
    );
  }
}

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(ref.watch(apiClientProvider));
});
