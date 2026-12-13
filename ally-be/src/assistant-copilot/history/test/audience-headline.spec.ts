import { CONFIG_FIELDS } from '../../config/config-fields';
import { ChangeArea } from '../../enum/assistant-copilot.enum';
import { headlineOf } from '../change-sentence';

/**
 * RX1 C5: "audience" names two things: the access list (an activity row when someone is taken
 * off it) and the registry's "Who it serves", which the interview saves. The headline says each
 * by what it is.
 */
describe('audience headlines (RX1 C5)', () => {
  it('the interview’s answer reads as who it serves', () => {
    const headline = headlineOf({
      area: ChangeArea.SETTING,
      field: 'audience',
      before: '',
      after: 'youth 15-24',
    });
    expect(headline.text).not.toMatch(/list of who can chat/);
    expect(headline.text).toBe('Who it serves written: “youth 15-24”');
  });

  it('a removal from the access list still reads as one', () => {
    const headline = headlineOf({
      area: ChangeArea.ACTIVITY,
      field: 'audience',
      before: 'Asha',
      after: null,
    });
    expect(headline.text).toBe('Took “Asha” off the list of who can chat');
  });

  it('no other registry field shares a name with an activity row', () => {
    // Activity rows say these by name alone; a registry field of the same name would read as one.
    const activityFields = [
      'status',
      'helpline',
      'rules',
      'costLocked',
      'fact',
    ];
    const names = CONFIG_FIELDS.map((f) => f.name);
    expect(activityFields.filter((f) => names.includes(f))).toEqual([]);
  });
});
