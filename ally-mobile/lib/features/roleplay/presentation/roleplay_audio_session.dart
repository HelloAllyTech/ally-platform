// LiveKit marks its audio-session option types experimental; they are the
// only way to state the Android audio mode.
// ignore_for_file: experimental_member_use

import 'dart:io' show Platform;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livekit_client/livekit_client.dart';

/// The audio session of a role-play call. The learner hears the character on
/// the loudspeaker while their microphone is open, so this must be the
/// communication preset: on Android the phone's echo canceller only works in
/// that mode, and LiveKit turns WebRTC's own one off in its favour.
///
/// RN used the `media` preset. Ported here, it sent the character's voice back
/// through the microphone: the character was cut off by itself and answered
/// itself, and the learner could not get a word in (session d78d4047).
const roleplayAudioSessionOptions = AudioSessionOptions.communication();

/// Port of RN `SimulationAssistantScreen.configureAudioSession`, run right
/// before `room.connect`: loudspeaker by default, a connected Bluetooth device
/// or headset first. Differs from RN in the Android preset, see
/// [roleplayAudioSessionOptions].
///
/// Without it the call can come out of the earpiece. A seam so widget tests
/// (no LiveKit/WebRTC plugin registered) can skip the native calls.
abstract class RoleplayAudioSession {
  /// Throws on failure; the screen shows RN's `errors.audioSession` and
  /// still connects, as RN does.
  Future<void> configure();
}

class LiveKitRoleplayAudioSession implements RoleplayAudioSession {
  /// WebRTC reads the Android playout attributes once, when it creates its
  /// audio device module; later `initialize` calls are ignored natively, so
  /// this only needs to run before the first role-play of the process.
  static bool _webRtcInitialized = false;

  @override
  Future<void> configure() async {
    if (Platform.isAndroid && !_webRtcInitialized) {
      _webRtcInitialized = true;
      await LiveKitClient.initialize(
        initialAudioSessionOptions: roleplayAudioSessionOptions,
      );
    }
    // iOS `defaultOutput: 'speaker'` / Android `preferredOutputList`
    // bluetooth → headset → speaker → earpiece: the speaker is preferred,
    // but a connected headset or Bluetooth device still wins (not forced).
    await AudioManager.instance.setSpeakerOutputPreferred(true);
  }
}

/// Does nothing — the default under `flutter test`, where the LiveKit and
/// WebRTC plugins aren't registered.
class NoopRoleplayAudioSession implements RoleplayAudioSession {
  const NoopRoleplayAudioSession();

  @override
  Future<void> configure() async {}
}

final roleplayAudioSessionProvider = Provider<RoleplayAudioSession>((ref) {
  if (Platform.environment.containsKey('FLUTTER_TEST')) {
    return const NoopRoleplayAudioSession();
  }
  return LiveKitRoleplayAudioSession();
});
