import { keptPageAccess } from '../service/bot-draft-publish.service';
import { whoCanChat } from '../home/checklist';
import { BotPageAccess } from '../../chatbot/enum/bot-page.enum';

// SV3-13 (E-19): Turn on never silently closes a page that is open to anyone
// with the link. SV3-15 (E-28): one who-can-chat rule for home, cards and
// checklist.
describe('SV3-13 keptPageAccess', () => {
  it('keeps an open page open when Turn on asks for invite-only', () => {
    expect(
      keptPageAccess(BotPageAccess.INVITE, BotPageAccess.PUBLIC, true),
    ).toBe(BotPageAccess.PUBLIC);
  });

  it('closes it when the platform no longer allows open pages', () => {
    expect(
      keptPageAccess(BotPageAccess.INVITE, BotPageAccess.PUBLIC, false),
    ).toBe(BotPageAccess.INVITE);
  });

  it('a new page takes what was asked', () => {
    expect(keptPageAccess(BotPageAccess.INVITE, null, true)).toBe(
      BotPageAccess.INVITE,
    );
  });
});

describe('SV3-15 whoCanChat', () => {
  it('an open page counts as someone who can chat', () => {
    expect(whoCanChat.pageOpen('public')).toBe(true);
    expect(whoCanChat.pageOpen('invite')).toBe(false);
    expect(whoCanChat.someone({ people: 0, pageOpen: true })).toBe(true);
    expect(whoCanChat.someone({ people: 0, pageOpen: false })).toBe(false);
    expect(whoCanChat.someone({ people: 2 })).toBe(true);
  });
});
