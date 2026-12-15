/// Words on the Lab call and results screens. Lab roleplays are English only
/// (as the roleplays themselves are), so these are not in the locale files.
class LabStrings {
  LabStrings._();

  static const labBadge = 'Lab roleplay';
  static String portraitOf(String name) => "$name's portrait";
  static const updating = 'Being updated';
  static const updatingLong = 'This roleplay is being updated. Try again later.';
  static const focusSkills = 'What you will practise';
  static const coachNote = 'A live coach gives short notes during the call. You can turn it off.';
  static const start = 'Start the call';
  static const starting = 'Connecting…';
  static const micNeeded = 'Allow the microphone to talk with the character.';
  static const openSettings = 'Open settings';
  static const cancel = 'Cancel';
  static const startFailed = "Couldn't start the call. Try again.";
  static const waiting = 'Waiting for the character to join…';
  static const mute = 'Mute';
  static const unmute = 'Unmute';
  static const pause = 'Pause';
  static const resume = 'Resume';
  static const paused = 'Paused';
  static const coach = 'Coach';
  static const coachOn = 'Live coach';
  static const coachOff = 'The coach is off.';
  static const noCoachNotes = 'No notes yet.';
  static const end = 'End call';
  static const endConfirmTitle = 'End the call?';
  static const endConfirmBody = 'Your results will be ready in a moment.';
  static const keepTalking = 'Keep talking';
  static const you = 'You';
  static const character = 'Character';
  static const results = 'Results';
  static const preparing = 'Preparing your results…';
  static const stillPreparing = 'Your results are taking longer than usual. Check back in a minute.';
  static const refresh = 'Refresh';
  static const notJoined = 'The call ended before it started, so there are no results.';
  static const score = 'Score';
  static const levels = 'Your levels';
  static const shown = 'What you did well';
  static const missing = 'Still to show';
  static const unhelpful = 'What got in the way';
  static const safety = 'Safety';
  static const transcript = 'Conversation';
  static const coachNotes = 'Coach notes';
  static const done = 'Done';
  static String level(int level, String name) => 'Level $level of 4 · $name';
  static String turn(int turn) => 'After turn $turn';
}
