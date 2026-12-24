import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:livekit_client/livekit_client.dart'
    show DataStreamRoomMethods, Participant, TextStreamReader;

import '../../../core/realtime/keep_awake.dart';
import '../../../core/realtime/livekit_room_service.dart';
import '../../../core/realtime/microphone_permission.dart';
import '../../../core/theme/app_colors.dart';
import '../data/lab_protocol.dart';
import '../data/lab_roleplay_models.dart';
import '../data/lab_roleplay_repository.dart';
import 'lab_portrait.dart';
import 'lab_strings.dart';

enum _Phase { join, connecting, live, ending }

/// A released Roleplay Lab roleplay's call, on the phone: a join screen (the
/// character's portrait, the brief and focus skills), the call (captions, mute, pause/resume, the live
/// coach with an unread dot and an off switch, the portrait with a ring while
/// the character speaks, end with confirm, elapsed
/// time), then the results screen.
///
/// The worker publishes only the counselor view in this room (captions,
/// coach notes, pause/resume, the report): the character's inner state never
/// reaches the phone, so there is nothing to hide here.
class LabCallScreen extends ConsumerStatefulWidget {
  const LabCallScreen({super.key, required this.scenarioId, this.container = const LabContainer()});

  final int scenarioId;

  /// The course item, case or pathway step it is played as; empty when
  /// standalone.
  final LabContainer container;

  @override
  ConsumerState<LabCallScreen> createState() => _LabCallScreenState();
}

class _LabCallScreenState extends ConsumerState<LabCallScreen> {
  late final LiveKitRoomService _liveKit;
  late final KeepAwake _keepAwake;
  _Phase _phase = _Phase.join;
  String? _error;
  LabSession? _session;
  List<LabCaption> _captions = const [];
  LabCallState _call = const LabCallState();
  bool _micOn = true;
  bool _agentJoined = false;
  bool _characterSpeaking = false;
  bool _coachOpen = false;
  bool _leaving = false;
  final Stopwatch _clock = Stopwatch();
  Timer? _ticker;
  StreamSubscription<LiveKitDataMessage>? _dataSub;
  StreamSubscription<void>? _joinedSub;
  StreamSubscription<List<Participant>>? _speakersSub;
  StreamSubscription<void>? _disconnectedSub;
  final ScrollController _scroll = ScrollController();

  /// The portrait's bytes once fetched (null: none, or still loading).
  Uint8List? _portrait;

  @override
  void initState() {
    super.initState();
    _liveKit = ref.read(liveKitRoomServiceProvider);
    _keepAwake = ref.read(keepAwakeProvider);
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _dataSub?.cancel();
    _joinedSub?.cancel();
    _speakersSub?.cancel();
    _disconnectedSub?.cancel();
    _scroll.dispose();
    unawaited(_keepAwake.deactivate());
    if (_session != null && !_leaving) {
      unawaited(_liveKit.disconnect());
    }
    super.dispose();
  }

  // -- starting ---------------------------------------------------------------

  Future<void> _start() async {
    setState(() {
      _phase = _Phase.connecting;
      _error = null;
    });
    final permission = await requestMicrophonePermission();
    if (!mounted) return;
    if (permission != MicrophonePermissionResult.granted) {
      setState(() {
        _phase = _Phase.join;
        _error = LabStrings.micNeeded;
      });
      if (permission == MicrophonePermissionResult.blocked) {
        await showPermissionSettingsAlert(
          context,
          title: LabStrings.micNeeded,
          message: LabStrings.micNeeded,
          cancelLabel: LabStrings.cancel,
          settingsLabel: LabStrings.openSettings,
        );
      }
      return;
    }
    try {
      final session = await ref
          .read(labRoleplayRepositoryProvider)
          .start(
            widget.scenarioId,
            trackItemProgressId: widget.container.trackItemProgressId,
            caseSessionItemId: widget.container.caseSessionItemId,
            scenarioPathSessionItemId: widget.container.scenarioPathSessionItemId,
          );
      if (!mounted) return;
      _session = session;
      await _connect(session);
    } on DioException catch (error) {
      if (!mounted) return;
      setState(() {
        _phase = _Phase.join;
        _error = _messageOf(error) ?? LabStrings.startFailed;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _phase = _Phase.join;
        _error = LabStrings.startFailed;
      });
    }
  }

  Future<void> _connect(LabSession session) async {
    final room = _liveKit.room;
    room.unregisterTextStreamHandler(transcriptionTopic);
    room.registerTextStreamHandler(transcriptionTopic, (reader, identity) {
      final isYou = identity == room.localParticipant?.identity;
      final info = reader.info;
      final id = info?.attributes[segmentIdAttribute] ?? info?.id ?? 'caption-${DateTime.now().microsecondsSinceEpoch}';
      unawaited(_readCaption(reader, id, isYou));
    });
    _dataSub = _liveKit.dataMessages.listen((message) {
      if (message.topic != labTopic) return;
      final packet = parseLabPacket(message.json);
      if (packet == null || !mounted) return;
      setState(() => _call = _call.apply(packet, coachOpen: _coachOpen));
      _syncClock();
    });
    _joinedSub = _liveKit.participantConnected.listen((_) {
      if (!mounted) return;
      setState(() => _agentJoined = true);
    });
    _speakersSub = _liveKit.activeSpeakers.listen((speakers) {
      final speaking = characterIsSpeaking(
        speakers.map((p) => p.identity),
        room.localParticipant?.identity,
      );
      if (!mounted || speaking == _characterSpeaking) return;
      setState(() => _characterSpeaking = speaking);
    });
    _disconnectedSub = _liveKit.disconnected.listen((_) => _finish());
    await _liveKit.connect(liveKitServerUrl: session.serverUrl, accessToken: session.token);
    await _liveKit.setMicrophoneEnabled(true);
    await _keepAwake.activate();
    if (!mounted) return;
    setState(() {
      _phase = _Phase.live;
      _agentJoined = _liveKit.remoteParticipant != null;
      _call = _call.copyWith(coachEnabled: session.brief.coachOnAtStart);
    });
    _clock.start();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  Future<void> _readCaption(TextStreamReader reader, String id, bool isYou) async {
    try {
      if (isYou) {
        final text = await reader.readAll();
        if (!mounted) return;
        setState(() => _captions = upsertCaption(_captions, id: id, isYou: true, text: text, append: false));
      } else {
        await for (final chunk in reader) {
          if (!mounted) return;
          final piece = utf8.decode(chunk.content);
          setState(() => _captions = upsertCaption(_captions, id: id, isYou: false, text: piece, append: true));
        }
      }
      _scrollToEnd();
    } catch (_) {
      // A dropped caption is not worth interrupting the call for.
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(
          _scroll.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });
  }

  /// The elapsed timer stops while the call is paused.
  void _syncClock() {
    if (_call.paused && _clock.isRunning) _clock.stop();
    if (!_call.paused && !_clock.isRunning && _phase == _Phase.live) _clock.start();
  }

  // -- controls ---------------------------------------------------------------

  Future<void> _toggleMic() async {
    final next = !_micOn;
    setState(() => _micOn = next);
    await _liveKit.setMicrophoneEnabled(next);
  }

  Future<void> _togglePause() async {
    final packet = pauseControl(pause: !_call.paused);
    if (fitsControlLimit(packet)) await _liveKit.publishData(packet, topic: labTopic);
  }

  Future<void> _setCoach(bool enabled) async {
    setState(() => _call = _call.copyWith(coachEnabled: enabled));
    final packet = coachControl(enabled: enabled);
    if (fitsControlLimit(packet)) await _liveKit.publishData(packet, topic: labTopic);
  }

  Future<void> _confirmEnd() async {
    final end = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text(LabStrings.endConfirmTitle),
        content: const Text(LabStrings.endConfirmBody),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text(LabStrings.keepTalking)),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: const Text(LabStrings.end)),
        ],
      ),
    );
    if (end == true) await _finish();
  }

  /// Leaves the room (the worker then sends the call's log and the score is
  /// worked out) and opens the results.
  Future<void> _finish() async {
    if (_leaving) return;
    _leaving = true;
    final session = _session;
    _ticker?.cancel();
    _clock.stop();
    if (mounted) setState(() => _phase = _Phase.ending);
    await _keepAwake.deactivate();
    await _liveKit.disconnect();
    if (!mounted || session == null) return;
    context.pushReplacement('/lab-roleplay-results/${session.scenarioSessionId}');
  }

  Future<void> _openCoach() async {
    setState(() {
      _coachOpen = true;
      _call = _call.copyWith(unreadCoachNotes: 0);
    });
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) => _CoachSheet(
        notes: () => _call.coachNotes,
        enabled: () => _call.coachEnabled,
        onToggle: _setCoach,
      ),
    );
    if (mounted) setState(() => _coachOpen = false);
  }

  // -- views ------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final request = (scenarioId: widget.scenarioId, container: widget.container);
    final briefAsync = ref.watch(labRoleplayBriefProvider(request));
    final hasPortrait = _session?.brief.hasPortrait ?? briefAsync.value?.hasPortrait ?? false;
    _portrait = hasPortrait ? ref.watch(labRoleplayPortraitProvider(request)).value : null;
    if (_phase == _Phase.live || _phase == _Phase.ending) return _buildCall(context);
    return Scaffold(
      appBar: AppBar(title: const Text(LabStrings.labBadge)),
      body: briefAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, _) => Center(
          child: TextButton(
            onPressed: () => ref.invalidate(labRoleplayBriefProvider(request)),
            child: const Text(LabStrings.refresh),
          ),
        ),
        data: _buildJoin,
      ),
    );
  }

  Widget _buildJoin(LabRoleplayBrief brief) {
    final paused = brief.playState == LabPlayState.updating;
    final busy = _phase == _Phase.connecting;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Center(child: LabPortrait(title: brief.title, bytes: _portrait, size: 128)),
          const SizedBox(height: 16),
          Text(brief.title, style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 12),
          Text(brief.summary, style: Theme.of(context).textTheme.bodyLarge),
          if (brief.focusSkills.isNotEmpty) ...[
            const SizedBox(height: 24),
            Text(LabStrings.focusSkills, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            for (final skill in brief.focusSkills)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(skill.name),
                subtitle: skill.definition.isEmpty ? null : Text(skill.definition),
              ),
          ],
          const SizedBox(height: 16),
          const Text(LabStrings.coachNote),
          const SizedBox(height: 24),
          if (_error != null) ...[
            Text(_error!, style: const TextStyle(color: AppColors.error)),
            const SizedBox(height: 12),
          ],
          if (paused)
            const Text(LabStrings.updatingLong, style: TextStyle(color: AppColors.error))
          else
            FilledButton(
              onPressed: busy ? null : _start,
              child: Text(busy ? LabStrings.starting : LabStrings.start),
            ),
        ],
      ),
    );
  }

  Widget _buildCall(BuildContext context) {
    final title = _session?.brief.title ?? '';
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) unawaited(_confirmEnd());
      },
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: false,
          title: Text(title),
          actions: [
            Center(
              child: Padding(
                padding: const EdgeInsets.only(right: 16),
                child: Text(formatElapsed(_clock.elapsed)),
              ),
            ),
          ],
        ),
        body: SafeArea(
          child: Column(
            children: [
              if (!_agentJoined)
                const Padding(padding: EdgeInsets.all(12), child: Text(LabStrings.waiting)),
              if (_call.paused)
                Container(
                  width: double.infinity,
                  color: AppColors.warningContainer,
                  padding: const EdgeInsets.all(8),
                  child: const Text(LabStrings.paused, textAlign: TextAlign.center),
                ),
              Padding(
                padding: const EdgeInsets.only(top: 16, bottom: 4),
                child: LabPortrait(
                  title: title,
                  bytes: _portrait,
                  size: 112,
                  speaking: _agentJoined && !_call.paused && _characterSpeaking,
                ),
              ),
              Expanded(
                child: ListView.builder(
                  controller: _scroll,
                  padding: const EdgeInsets.all(16),
                  itemCount: _captions.length,
                  itemBuilder: (context, index) {
                    final caption = _captions[index];
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Column(
                        crossAxisAlignment:
                            caption.isYou ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                        children: [
                          Text(
                            caption.isYou ? LabStrings.you : LabStrings.character,
                            style: Theme.of(context).textTheme.labelSmall,
                          ),
                          Text(caption.text, textAlign: caption.isYou ? TextAlign.end : TextAlign.start),
                        ],
                      ),
                    );
                  },
                ),
              ),
              _controls(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _controls() {
    final ending = _phase == _Phase.ending;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 16),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          _ControlButton(
            icon: _micOn ? Icons.mic : Icons.mic_off,
            label: _micOn ? LabStrings.mute : LabStrings.unmute,
            onPressed: ending ? null : _toggleMic,
          ),
          _ControlButton(
            icon: _call.paused ? Icons.play_arrow : Icons.pause,
            label: _call.paused ? LabStrings.resume : LabStrings.pause,
            onPressed: ending ? null : _togglePause,
          ),
          Stack(
            clipBehavior: Clip.none,
            children: [
              _ControlButton(
                icon: Icons.tips_and_updates_outlined,
                label: LabStrings.coach,
                onPressed: ending ? null : _openCoach,
              ),
              if (_call.unreadCoachNotes > 0)
                Positioned(
                  right: 8,
                  top: 4,
                  child: Container(
                    width: 10,
                    height: 10,
                    decoration: const BoxDecoration(color: AppColors.error, shape: BoxShape.circle),
                  ),
                ),
            ],
          ),
          _ControlButton(
            icon: Icons.call_end,
            label: LabStrings.end,
            color: AppColors.error,
            onPressed: ending ? null : _confirmEnd,
          ),
        ],
      ),
    );
  }
}

/// The error message ally-be sent back, in its words.
String? _messageOf(DioException error) {
  final data = error.response?.data;
  if (data is Map) {
    final message = data['message'];
    if (message is String && message.isNotEmpty) return message;
    if (message is List && message.isNotEmpty) return message.whereType<String>().join(' ');
  }
  return null;
}

class _ControlButton extends StatelessWidget {
  const _ControlButton({required this.icon, required this.label, this.onPressed, this.color});

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          onPressed: onPressed,
          icon: Icon(icon, color: color),
          tooltip: label,
          iconSize: 30,
        ),
        Text(label, style: Theme.of(context).textTheme.labelSmall),
      ],
    );
  }
}

/// The coach's notes so far, and the switch that turns it off.
class _CoachSheet extends StatefulWidget {
  const _CoachSheet({required this.notes, required this.enabled, required this.onToggle});

  final List<LabActivity> Function() notes;
  final bool Function() enabled;
  final Future<void> Function(bool) onToggle;

  @override
  State<_CoachSheet> createState() => _CoachSheetState();
}

class _CoachSheetState extends State<_CoachSheet> {
  Timer? _refresh;

  @override
  void initState() {
    super.initState();
    // Notes arriving while the sheet is open show up without reopening it.
    _refresh = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _refresh?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final notes = widget.notes();
    final enabled = widget.enabled();
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.6,
        child: Column(
          children: [
            SwitchListTile(
              title: const Text(LabStrings.coachOn),
              value: enabled,
              onChanged: (value) async {
                await widget.onToggle(value);
                if (mounted) setState(() {});
              },
            ),
            const Divider(height: 1),
            Expanded(
              child: notes.isEmpty
                  ? Center(child: Text(enabled ? LabStrings.noCoachNotes : LabStrings.coachOff))
                  : ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: notes.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 12),
                      itemBuilder: (context, index) {
                        final note = notes[notes.length - 1 - index];
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (note.turn != null)
                              Text(LabStrings.turn(note.turn!), style: Theme.of(context).textTheme.labelSmall),
                            Text(note.text),
                          ],
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
