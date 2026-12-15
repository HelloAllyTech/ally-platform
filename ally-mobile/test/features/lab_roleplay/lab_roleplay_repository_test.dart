import 'package:ally_mobile_flutter/features/lab_roleplay/data/lab_roleplay_repository.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class MockDio extends Mock implements Dio {}

DioException _status(int code) {
  final options = RequestOptions(path: '');
  return DioException(
    requestOptions: options,
    response: Response<void>(statusCode: code, requestOptions: options),
  );
}

void main() {
  setUpAll(() => registerFallbackValue(Options()));

  late MockDio dio;
  late LabRoleplayRepository repository;

  setUp(() {
    dio = MockDio();
    repository = LabRoleplayRepository(dio);
  });

  group('getPortrait', () {
    test('fetches the bytes from the learner route', () async {
      when(() => dio.get<List<int>>(any(), options: any(named: 'options'))).thenAnswer(
        (_) async => Response<List<int>>(
          data: [1, 2, 3],
          statusCode: 200,
          requestOptions: RequestOptions(path: ''),
        ),
      );

      final bytes = await repository.getPortrait(42);

      expect(bytes, [1, 2, 3]);
      final captured = verify(
        () => dio.get<List<int>>(captureAny(), options: captureAny(named: 'options')),
      ).captured;
      expect(captured[0], '/learn/lab-roleplays/42/portrait');
      expect((captured[1] as Options).responseType, ResponseType.bytes);
    });

    test('is null when the roleplay has no portrait (404) or it is empty', () async {
      when(() => dio.get<List<int>>(any(), options: any(named: 'options')))
          .thenThrow(_status(404));
      expect(await repository.getPortrait(42), isNull);

      when(() => dio.get<List<int>>(any(), options: any(named: 'options'))).thenAnswer(
        (_) async => Response<List<int>>(
          data: const [],
          statusCode: 200,
          requestOptions: RequestOptions(path: ''),
        ),
      );
      expect(await repository.getPortrait(42), isNull);
    });

    test('other failures still throw', () async {
      when(() => dio.get<List<int>>(any(), options: any(named: 'options')))
          .thenThrow(_status(403));
      expect(repository.getPortrait(42), throwsA(isA<DioException>()));
    });
  });
}
