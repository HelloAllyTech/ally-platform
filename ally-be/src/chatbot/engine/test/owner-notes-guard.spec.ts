import { withoutOwnerNotes } from '../owner-notes-guard';

const NOTE =
  'This session is for young adults in Lucknow who are scared to call a helpline, and the link is shared on Instagram';

describe('withoutOwnerNotes (TE1 findings 5a)', () => {
  it('drops the sentence that reads out the owner’s note, and keeps the rest', () => {
    const reply =
      "I don't have the next session step here. This session is for young adults in Lucknow who are scared to call a helpline, and the link is shared on Instagram. You can write Start again to begin.";
    expect(withoutOwnerNotes(reply, [NOTE])).toBe(
      "I don't have the next session step here. You can write Start again to begin.",
    );
  });

  it('leaves a reply that uses the note in its own words', () => {
    const reply =
      'Many young people feel nervous about calling a helpline. That is completely okay.';
    expect(withoutOwnerNotes(reply, [NOTE])).toBe(reply);
  });

  it('leaves the reply alone with no notes, or notes too short to quote', () => {
    const reply = 'We are open 9 to 5.';
    expect(withoutOwnerNotes(reply, [null, undefined, ''])).toBe(reply);
    expect(withoutOwnerNotes(reply, ['open 9 to 5'])).toBe(reply);
  });

  it('can empty a reply that is only the note (the decline text then goes out)', () => {
    expect(withoutOwnerNotes(`${NOTE}.`, [null, NOTE])).toBe('');
  });

  it('reads the audience note too, across line breaks', () => {
    const audience =
      'Widows over sixty in Jaipur who need help filling pension forms';
    const reply =
      'Hello!\nWe help widows over sixty in Jaipur who need help filling pension forms.\nAsk me anything.';
    expect(withoutOwnerNotes(reply, [null, audience])).toBe(
      'Hello!\nAsk me anything.',
    );
  });
});
