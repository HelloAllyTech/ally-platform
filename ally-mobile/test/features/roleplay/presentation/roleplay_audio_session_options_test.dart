// ignore_for_file: experimental_member_use

import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';

import 'package:ally_mobile_flutter/features/roleplay/presentation/roleplay_audio_session.dart';

void main() {
  // Android's echo canceller only works in communication mode. With the media
  // preset the character hears itself and answers itself.
  test('role-play audio runs in the mode Android echo cancellation needs', () {
    final android = roleplayAudioSessionOptions.android;
    expect(android.audioMode, AndroidAudioMode.inCommunication);
    expect(
      android.usageType,
      AndroidAudioAttributesUsageType.voiceCommunication,
    );
  });
}
