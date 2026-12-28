import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../../../../core/localization/translate_ref.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/toast/toast_controller.dart';
import '../../../../core/widgets/html_rich_text.dart';
import '../../data/course_models.dart';
import '../../data/courses_repository.dart';
import '../../data/start_item_payload.dart';
import '../../../calllog/presentation/voice_note_recorder.dart';
import '../course_button.dart';
import '../course_styles.dart';

/// Port of ally-mobile (React Native)'s `JournalPlayer` — one card per
/// prompt with a debounced draft autosave and a Submit that completes the
/// item once every required prompt is answered. Mirrors ally-web's
/// `JournalItemPlayer`.
class JournalPlayer extends ConsumerStatefulWidget {
  const JournalPlayer({
    super.key,
    required this.payload,
    required this.itemId,
    required this.alreadyCompleted,
    required this.onCompleted,
    this.recorderFactory,
  });

  final StartItemPayload payload;
  final String itemId;
  final bool alreadyCompleted;
  final void Function(TrackItemCompletionResult result) onCompleted;

  /// Tests swap in a fake recorder; the app records a WAV with `record`.
  @visibleForTesting
  final VoiceNoteRecorder Function()? recorderFactory;

  @override
  ConsumerState<JournalPlayer> createState() => _JournalPlayerState();
}

enum _AutosaveStatus { saved, saving, failed }

class _JournalPlayerState extends ConsumerState<JournalPlayer> {
  static const _autosaveDelay = Duration(seconds: 1);

  late final Map<String, TextEditingController> _controllers;
  Timer? _debounce;
  _AutosaveStatus _autosaveStatus = _AutosaveStatus.saved;
  bool _submitted = false;
  bool _submitting = false;

  /// OPP-0628: speaking an answer. One prompt's mic at a time; the clip is
  /// turned into text, added to the answer box, and the file deleted.
  static const _voiceMaxSeconds = 118; // the server refuses clips over 2 minutes
  VoiceNoteRecorder? _recorder;
  String? _voicePromptId;
  bool _transcribing = false;

  List<JournalPrompt> get _prompts => widget.payload.journalPrompts ?? [];

  @override
  void initState() {
    super.initState();
    final saved = widget.payload.journalSavedResponses ?? [];
    _submitted = widget.alreadyCompleted && saved.isNotEmpty;
    _controllers = {
      for (final prompt in _prompts)
        prompt.id: TextEditingController(
          text:
              saved
                  .where((r) => r.promptId == prompt.id)
                  .firstOrNull
                  ?.response ??
              '',
        ),
    };
  }

  @override
  void dispose() {
    final recorder = _recorder;
    if (recorder != null) {
      recorder.removeListener(_onRecorderChanged);
      unawaited(recorder.reset().whenComplete(recorder.dispose));
    }
    _debounce?.cancel();
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  bool get _allRequiredAnswered => _prompts.every(
    (p) => !p.required || _controllers[p.id]!.text.trim().isNotEmpty,
  );

  void _onChanged(String _) {
    if (_submitted) return;
    setState(() {});
    _debounce?.cancel();
    _debounce = Timer(_autosaveDelay, _persist);
  }

  Future<void> _persist() async {
    setState(() => _autosaveStatus = _AutosaveStatus.saving);
    try {
      await ref
          .read(coursesRepositoryProvider)
          .saveJournalDraft(
            itemId: widget.itemId,
            responses: [
              for (final prompt in _prompts)
                (promptId: prompt.id, response: _controllers[prompt.id]!.text),
            ],
          );
      if (mounted) setState(() => _autosaveStatus = _AutosaveStatus.saved);
    } catch (_) {
      if (mounted) setState(() => _autosaveStatus = _AutosaveStatus.failed);
    }
  }

  VoiceNoteRecorder _ensureRecorder() {
    return _recorder ??= (widget.recorderFactory?.call() ??
        VoiceNoteRecorder(maxRecordingBytes: _voiceMaxSeconds * VoiceNoteRecorder.bytesPerSecond))
      ..addListener(_onRecorderChanged);
  }

  Future<void> _startVoice(String promptId) async {
    if (_voicePromptId != null || _submitted) return;
    setState(() => _voicePromptId = promptId);
    await _ensureRecorder().start();
  }

  void _onRecorderChanged() {
    final recorder = _recorder;
    if (!mounted || recorder == null) return;
    final error = recorder.error;
    if (error != null) {
      showToast(
        ref.tr(error == VoiceRecorderError.permission
            ? 'courses.journal.voice.micBlocked'
            : 'courses.journal.voice.micUnavailable'),
        type: ToastType.error,
      );
      setState(() => _voicePromptId = null);
      unawaited(recorder.reset());
      return;
    }
    if (recorder.status == VoiceRecorderStatus.stopped && !_transcribing) {
      unawaited(_transcribe());
      return;
    }
    setState(() {});
  }

  Future<void> _transcribe() async {
    final recorder = _recorder!;
    final promptId = _voicePromptId;
    final path = recorder.filePath;
    if (promptId == null || path == null) {
      await recorder.reset();
      return;
    }
    setState(() => _transcribing = true);
    try {
      final text = await ref
          .read(coursesRepositoryProvider)
          .dictateJournal(
            itemId: widget.itemId,
            audioFilePath: path,
            durationMs: recorder.durationMs < 1 ? 1 : recorder.durationMs,
          );
      if (!mounted) return;
      if (text.isEmpty) {
        showToast(ref.tr('courses.journal.voice.nothingHeard'), type: ToastType.error);
      } else {
        // Spoken words go after whatever the learner already wrote.
        final controller = _controllers[promptId]!;
        final current = controller.text.trimRight();
        controller.text = current.isEmpty ? text : '$current $text';
        _onChanged(controller.text);
      }
    } catch (_) {
      if (mounted) showToast(ref.tr('courses.journal.voice.failed'), type: ToastType.error);
    } finally {
      await recorder.reset();
      if (mounted) {
        setState(() {
          _transcribing = false;
          _voicePromptId = null;
        });
      }
    }
  }

  String _clock(int ms) {
    final total = ms ~/ 1000;
    return '${total ~/ 60}:${(total % 60).toString().padLeft(2, '0')}';
  }

  Widget _voiceButton(String promptId) {
    final mine = _voicePromptId == promptId;
    final recording = mine && _recorder?.status == VoiceRecorderStatus.recording;
    if (recording) {
      return CourseButton(
        key: Key('journal-voice-stop-$promptId'),
        label: ref.t('courses.journal.voice.stop', {'time': _clock(_recorder!.durationMs)}),
        variant: CourseButtonVariant.secondary,
        iconLeft: const Icon(Icons.stop_rounded, size: 18, color: AppColors.red400),
        onPressed: () => unawaited(_recorder!.stop()),
      );
    }
    return CourseButton(
      key: Key('journal-voice-start-$promptId'),
      label: mine && _transcribing
          ? ref.t('courses.journal.voice.transcribing')
          : ref.t('courses.journal.voice.speak'),
      variant: CourseButtonVariant.secondary,
      iconLeft: const Icon(Icons.mic_none_rounded, size: 18, color: AppColors.highEmphasis),
      isLoading: mine && _transcribing,
      isDisabled: _voicePromptId != null && !mine,
      onPressed: () => unawaited(_startVoice(promptId)),
    );
  }

  Future<void> _submit() async {
    if (!_allRequiredAnswered || _submitting || _submitted) return;
    setState(() => _submitting = true);
    try {
      _debounce?.cancel();
      await _persist();
      final result = await ref
          .read(coursesRepositoryProvider)
          .submitJournal(widget.itemId);
      setState(() {
        _submitted = true;
        _submitting = false;
      });
      widget.onCompleted(result);
    } catch (_) {
      // Submit stays available so the learner can retry, same as the RN
      // screen.
      if (mounted) setState(() => _submitting = false);
    }
  }

  String get _autosaveLabel {
    if (_submitted) return ref.t('courses.journal.submitted');
    switch (_autosaveStatus) {
      case _AutosaveStatus.saving:
        return ref.t('courses.journal.saving');
      case _AutosaveStatus.failed:
        return ref.t('courses.journal.saveFailed');
      case _AutosaveStatus.saved:
        return ref.t('courses.journal.saved');
    }
  }

  /// RN autosaveDefault / autosaveSubmitted / autosaveFailed.
  Color get _autosaveColor {
    if (_submitted) return AppColors.green700;
    if (_autosaveStatus == _AutosaveStatus.failed) return AppColors.red400;
    return AppColors.lowEmphasis;
  }

  @override
  Widget build(BuildContext context) {
    final inputStyle = CourseType.bodyMedium.copyWith(fontFamily: courseSystemFont, color: AppColors.highEmphasis);
    final inputBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(10),
      borderSide: const BorderSide(color: AppColors.strokePrimary),
    );
    final requiredTag = CourseType.bodyTiny.copyWith(fontFamily: courseSystemFont, color: AppColors.red400);
    return Column(
      children: [
        Expanded(
          // styles.scrollContent: padding 16, gap 16; each card adds its
          // own marginBottom 16.
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Align(
                alignment: Alignment.centerRight,
                child: Text(
                  _autosaveLabel,
                  key: const Key('journal-autosave-status'),
                  style: CourseType.bodyTiny.copyWith(fontFamily: courseSystemFont, color: _autosaveColor),
                ),
              ),
              for (var i = 0; i < _prompts.length; i++)
                Container(
                  key: Key('journal-card-${_prompts[i].id}'),
                  margin: const EdgeInsets.only(top: 16, bottom: 16),
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    border: Border.all(color: AppColors.strokePrimary),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 28,
                            height: 28,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: AppColors.primary, shape: BoxShape.circle),
                            child: Text(
                              '${i + 1}',
                              style: CourseText.serifMedium(CourseType.bodySmall, Colors.white, weight: FontWeight.w500),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: (_prompts[i].promptHtml ?? '').isNotEmpty
                                ? Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      HtmlRichText(html: _prompts[i].promptHtml),
                                      if (_prompts[i].required)
                                        Text('(${ref.t('courses.journal.required')})', style: requiredTag),
                                    ],
                                  )
                                : Text.rich(
                                    TextSpan(
                                      style: CourseText.serif(
                                        CourseType.bodyMedium,
                                        AppColors.highEmphasis,
                                        weight: FontWeight.w500,
                                      ),
                                      children: [
                                        TextSpan(text: _prompts[i].prompt),
                                        if (_prompts[i].required)
                                          TextSpan(
                                            text: ' (${ref.t('courses.journal.required')})',
                                            style: requiredTag.copyWith(fontWeight: FontWeight.w400),
                                          ),
                                      ],
                                    ),
                                  ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 96),
                        child: TextField(
                          key: Key('journal-response-${_prompts[i].id}'),
                          controller: _controllers[_prompts[i].id],
                          onChanged: _onChanged,
                          minLines: 4,
                          maxLines: null,
                          keyboardType: TextInputType.multiline,
                          enabled: !_submitted,
                          style: inputStyle,
                          cursorColor: AppColors.primary,
                          decoration: InputDecoration(
                            isDense: true,
                            hintText: _prompts[i].placeholder ?? ref.t('courses.journal.placeholder'),
                            hintStyle: inputStyle.copyWith(color: AppColors.iosPlaceholder),
                            contentPadding: const EdgeInsets.all(10),
                            border: inputBorder,
                            enabledBorder: inputBorder,
                            focusedBorder: inputBorder,
                            disabledBorder: inputBorder,
                          ),
                        ),
                      ),
                      if (!_submitted) ...[
                        const SizedBox(height: 10),
                        _voiceButton(_prompts[i].id),
                      ],
                    ],
                  ),
                ),
            ],
          ),
        ),
        // styles.footer: borderTop 0.5, padding 16, centred.
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          alignment: Alignment.center,
          decoration: const BoxDecoration(
            border: Border(top: BorderSide(color: AppColors.strokePrimary, width: 0.5)),
          ),
          child: _submitted
              ? Row(
                  key: const Key('journal-submitted-chip'),
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SvgPicture.asset('assets/icons/tickRound.svg', width: 16, height: 16),
                    const SizedBox(width: 6),
                    Text(
                      ref.t('courses.journal.submitted'),
                      style: const TextStyle(fontFamily: courseSystemFont, fontSize: 14, color: AppColors.green700),
                    ),
                  ],
                )
              : CourseButton(
                  key: const Key('journal-submit'),
                  label: ref.t('courses.journal.submit'),
                  isDisabled: !_allRequiredAnswered || _voicePromptId != null,
                  isLoading: _submitting,
                  onPressed: _submit,
                ),
        ),
      ],
    );
  }
}
