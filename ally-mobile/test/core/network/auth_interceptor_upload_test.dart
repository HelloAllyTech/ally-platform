import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'package:ally_mobile_flutter/core/network/auth_interceptor.dart';
import 'package:ally_mobile_flutter/core/network/token_storage.dart';

class MockTokenStorage extends Mock implements TokenStorage {}

String _jwt(DateTime expiresAt, String id) {
  String part(Object json) => base64Url.encode(utf8.encode(jsonEncode(json))).replaceAll('=', '');
  return '${part({'alg': 'HS256'})}.${part({'exp': expiresAt.millisecondsSinceEpoch ~/ 1000, 'jti': id})}.sig';
}

/// Uploads (dictated notes, audio journals) with a stale access token, over
/// a real local server: a mocked Dio never consumes a FormData, so it can't
/// show either failure.
void main() {
  late HttpServer server;
  late Dio dio;
  late MockTokenStorage storage;
  late String stored;
  late List<String> requests;
  late int uploadedBytes;
  late int refreshStatus;
  late int unrecoverableCalls;

  /// True: refuse like production does, dropping the connection with the
  /// body unread. False: read the body, then answer a clean 401.
  late bool dropOnUnauthorized;

  final fresh = _jwt(DateTime.now().add(const Duration(days: 1)), 'fresh');
  final expired = _jwt(DateTime.now().subtract(const Duration(hours: 1)), 'expired');
  // Unexpired by its own claim, but the server refuses it (e.g. revoked).
  final refused = _jwt(DateTime.now().add(const Duration(days: 1)), 'refused');

  setUp(() async {
    requests = [];
    uploadedBytes = 0;
    refreshStatus = 200;
    unrecoverableCalls = 0;
    dropOnUnauthorized = false;
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((request) async {
      final response = request.response..headers.contentType = ContentType.json;
      if (request.uri.path.endsWith('/auth/refresh')) {
        requests.add('refresh');
        await request.drain<void>();
        response.statusCode = refreshStatus;
        response.write(jsonEncode({'accessToken': fresh, 'refreshToken': 'refresh-2'}));
        await response.close();
        return;
      }
      final authorised = request.headers.value('authorization') == 'Bearer $fresh';
      requests.add(authorised ? 'upload ok' : 'upload 401');
      if (!authorised && dropOnUnauthorized) {
        (await response.detachSocket(writeHeaders: false)).destroy();
        return;
      }
      final body = await request.fold<int>(0, (total, chunk) => total + chunk.length);
      if (authorised) uploadedBytes = body;
      response.statusCode = authorised ? 201 : 401;
      response.write('{}');
      await response.close();
    });

    storage = MockTokenStorage();
    when(() => storage.accessToken).thenAnswer((_) async => stored);
    when(() => storage.refreshToken).thenAnswer((_) async => 'refresh-1');
    when(
      () => storage.storeTokens(accessToken: any(named: 'accessToken'), refreshToken: any(named: 'refreshToken')),
    ).thenAnswer((call) async => stored = call.namedArguments[#accessToken] as String);

    final options = BaseOptions(baseUrl: 'http://127.0.0.1:${server.port}/api');
    dio = Dio(options);
    dio.interceptors.add(
      AuthInterceptor(
        refreshDio: Dio(options),
        tokenStorage: storage,
        onUnrecoverable: () async {
          unrecoverableCalls++;
          return 'Session expired';
        },
      ),
    );
  });

  tearDown(() => server.close(force: true));

  // About 26 seconds of 16 kHz mono WAV.
  const audioBytes = 832000;
  Future<Response<dynamic>> upload() => dio.post<dynamic>(
    '/chats/note/generate-from-audio',
    data: FormData.fromMap({'audio': MultipartFile.fromBytes(List.filled(audioBytes, 1), filename: 'dictation.wav')}),
  );

  test('an expired token is refreshed before the upload, so a dropped connection never happens', () async {
    stored = expired;
    dropOnUnauthorized = true;

    expect((await upload()).statusCode, 201);
    expect(requests, ['refresh', 'upload ok']);
    expect(uploadedBytes, greaterThan(audioBytes));
  });

  test('a 401 on an upload refreshes and re-sends the whole body', () async {
    stored = refused;

    expect((await upload()).statusCode, 201);
    expect(requests, ['upload 401', 'refresh', 'upload ok']);
    expect(uploadedBytes, greaterThan(audioBytes));
  });

  test('a valid token uploads without a refresh', () async {
    stored = fresh;

    expect((await upload()).statusCode, 201);
    expect(requests, ['upload ok']);
  });

  test('a rejected refresh ends the session once and sends no upload', () async {
    stored = expired;
    refreshStatus = 401;

    await expectLater(upload(), throwsA(isA<DioException>().having((e) => e.message, 'message', 'Session expired')));
    expect(requests, ['refresh']);
    expect(unrecoverableCalls, 1);
  });
}
