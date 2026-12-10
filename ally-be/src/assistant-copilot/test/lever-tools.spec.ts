import { ForbiddenException } from '@nestjs/common';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { versionOf } from 'src/bot-draft/home/home-fields';
import { HELPLINE_NO_NUMBER } from 'src/chatbot/service/chatbot-settings.service';
import {
  AssistantCopilotActionsService,
  loosensHelplines,
} from '../service/assistant-copilot-actions.service';
import { OWNER_ONLY_LOOSEN_MESSAGE } from '../config/safety-write-rule';
import { isAssistantCopilotEdit } from '../util/assistant-copilot-turn.util';

const { EDITOR, OWNER } = ChatbotMemberRole;

/** The screens' own services, faked: each records what Approve asked it to write. */
function setup(
  options: {
    roles?: ChatbotMemberRole[];
    live?: boolean;
    settings?: Record<string, unknown>;
  } = {},
) {
  const roles = options.roles ?? [OWNER];
  const chatbot = { id: 'bot', settings: options.settings ?? {} };
  const access = {
    assert: jest.fn(async (_bot: string, min: ChatbotMemberRole) => {
      const rank = { viewer: 1, responder: 1, editor: 2, owner: 3 };
      if (Math.max(0, ...roles.map((r) => rank[r])) < rank[min]) {
        throw new ForbiddenException('No.');
      }
      return { chatbot, roles };
    }),
  };
  const workingCopy = {
    forChatbot: jest.fn(async () => ({ live: Boolean(options.live) })),
  };
  const replies = [
    {
      id: 'q1',
      name: 'Fees',
      patterns: ['fee', 'cost'],
      responseText: 'A session is ₹500.',
      active: true,
      required: false,
      state: 'own',
      locked: false,
    },
    {
      id: 'q2',
      name: 'Crisis',
      patterns: ['suicide'],
      responseText: 'Please call 14416.',
      active: true,
      required: true,
      state: 'default',
      locked: true,
    },
  ];
  const homeLists = {
    read: jest.fn(async () => ({ items: replies, version: 'v-replies' })),
    change: jest.fn(async () => ({})),
  };
  const facts = [
    { id: 'f1', text: 'Sessions cost ₹2,000.' },
    { id: 'f2', text: 'The clinic opens at 9 am on weekdays.' },
  ];
  const drafts = {
    findByChatbot: jest.fn(async () => ({ learned: { facts } })),
  };
  const home = { correctFact: jest.fn(async () => ({})) };
  const media = {
    list: jest.fn(async () => ({
      items: [
        {
          id: 'm1',
          title: 'Fee chart',
          sendWhen: 'When asked about fees',
          status: 'live',
        },
      ],
    })),
    update: jest.fn(async () => ({})),
    staged: jest.fn(async () => Boolean(options.live)),
  };
  const settings = { updateChatbotSettings: jest.fn(async () => ({})) };
  const service = new AssistantCopilotActionsService(
    access as never,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    workingCopy as never,
    homeLists as never,
    drafts as never,
    home as never,
    media as never,
    settings as never,
  );
  return { service, access, homeLists, drafts, home, media, settings, chatbot };
}

const cardOf = (proposal: any) => {
  expect(proposal.ok).toBe(true);
  return proposal.card;
};

describe('Good Bots phase 2: the levers outside the registry, through their own screens', () => {
  it('offers all four, each counted as an edit', () => {
    const names = setup()
      .service.definitions()
      .map((d) => d.name);
    for (const name of [
      'set_quick_replies',
      'fix_learned_fact',
      'set_media_when',
      'set_helplines',
    ]) {
      expect(names).toContain(name);
      expect(isAssistantCopilotEdit(name)).toBe(true);
    }
  });

  describe('set_quick_replies', () => {
    it('proposes a new reply as a card and adds it on Approve, against the list it showed', async () => {
      const t = setup();
      const card = cardOf(
        await t.service.propose(
          'set_quick_replies',
          {
            op: 'add',
            name: 'Hours',
            words: ['open', 'timing'],
            text: 'We open at 9.',
          },
          'bot',
          1,
        ),
      );
      expect(card).toMatchObject({
        field: 'quickReplies',
        kind: 'change',
        before: null,
      });
      expect(t.homeLists.change).not.toHaveBeenCalled();
      await t.service.apply('bot', card.action, 1);
      expect(t.homeLists.change).toHaveBeenCalledWith('bot', 'quickReplies', {
        op: 'add',
        item: {
          name: 'Hours',
          patterns: ['open', 'timing'],
          responseText: 'We open at 9.',
        },
        version: 'v-replies',
      });
    });

    it('refuses what the screen refuses: a safety reply’s wording, removing Ally’s reply', async () => {
      const t = setup();
      expect(
        await t.service.propose(
          'set_quick_replies',
          { op: 'edit', reply: 'Crisis', text: 'Call me.' },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, error: 'locked_reply' });
      expect(
        await t.service.propose(
          'set_quick_replies',
          { op: 'remove', reply: 'Crisis' },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, error: 'default_reply' });
      expect(
        await t.service.propose(
          'set_quick_replies',
          { op: 'edit', reply: 'Crisis', active: false },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, error: 'required_reply' });
    });

    it('is not offered as a card on a live good bot (it would go live without Apply)', async () => {
      const t = setup({ live: true });
      expect(
        await t.service.propose(
          'set_quick_replies',
          { op: 'edit', reply: 'Fees', text: 'A session is ₹600.' },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, error: 'live_bot' });
      expect(t.homeLists.read).not.toHaveBeenCalled();
    });

    it('refuses a viewer with the fixed line', async () => {
      const t = setup({ roles: [ChatbotMemberRole.VIEWER] });
      expect(
        await t.service.propose(
          'set_quick_replies',
          { op: 'remove', reply: 'Fees' },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, refuse: 'no_access' });
    });
  });

  describe('fix_learned_fact', () => {
    it('proposes the correction and runs the screen’s own correction on Approve', async () => {
      const t = setup();
      const card = cardOf(
        await t.service.propose(
          'fix_learned_fact',
          { fact: 'f1', text: 'Sessions cost ₹2,500.' },
          'bot',
          1,
          'It is 2,500 now',
        ),
      );
      expect(card).toMatchObject({
        field: 'learnedFact',
        before: 'Sessions cost ₹2,000.',
        after: 'Sessions cost ₹2,500.',
      });
      await t.service.apply('bot', card.action, 1);
      expect(t.home.correctFact).toHaveBeenCalledWith('bot', 'f1', {
        text: 'Sessions cost ₹2,500.',
        version: versionOf('Sessions cost ₹2,000.'),
      });
    });

    it('never puts in a number the person did not give', async () => {
      const t = setup();
      expect(
        await t.service.propose(
          'fix_learned_fact',
          { fact: 'Sessions cost ₹2,000.', text: 'Sessions cost ₹3,000.' },
          'bot',
          1,
          'the fee went up',
        ),
      ).toMatchObject({ ok: false, error: 'facts_not_given' });
    });

    it('is not offered as a card on a live good bot', async () => {
      const t = setup({ live: true });
      expect(
        await t.service.propose(
          'fix_learned_fact',
          { fact: 'f1', text: 'x' },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, error: 'live_bot' });
    });
  });

  describe('set_media_when', () => {
    it('proposes the line and saves it through the media library, waiting for Apply once live', async () => {
      const t = setup({ live: true });
      const card = cardOf(
        await t.service.propose(
          'set_media_when',
          { item: 'Fee chart', sendWhen: 'When someone asks what it costs' },
          'bot',
          1,
        ),
      );
      expect(card).toMatchObject({
        field: 'media',
        before: 'When asked about fees',
        after: 'When someone asks what it costs',
      });
      const applied = await t.service.apply('bot', card.action, 1);
      expect(t.media.update).toHaveBeenCalledWith('bot', 'm1', {
        sendWhen: 'When someone asks what it costs',
      });
      expect(applied.staged).toBe(true);
    });

    it('keeps the screen’s limit of 160 characters', async () => {
      const t = setup();
      expect(
        await t.service.propose(
          'set_media_when',
          { item: 'm1', sendWhen: 'x'.repeat(161) },
          'bot',
          1,
        ),
      ).toMatchObject({ ok: false, error: 'too_long' });
    });
  });

  describe('set_helplines', () => {
    it('is always a confirm card, saved the way Settings → Safety confirms a helpline', async () => {
      const t = setup({ settings: { tone: 'warm' } });
      const card = cardOf(
        await t.service.propose(
          'set_helplines',
          { numbers: 'Clinic helpline +91 20 4860 2525' },
          'bot',
          1,
          'Our helpline is +91 20 4860 2525',
        ),
      );
      expect(card.kind).toBe('confirm');
      await t.service.apply('bot', card.action, 1);
      expect(t.settings.updateChatbotSettings).toHaveBeenCalledWith(
        t.chatbot,
        {
          tone: 'warm',
          helplineNumbers: 'Clinic helpline +91 20 4860 2525',
          helplineConfirm: true,
        },
        { byOwner: true },
      );
    });

    it('never carries a number the person did not type', async () => {
      const t = setup();
      expect(
        await t.service.propose(
          'set_helplines',
          { numbers: 'Tele-MANAS 14416' },
          'bot',
          1,
          'add a helpline please',
        ),
      ).toMatchObject({ ok: false, error: 'numbers_not_given' });
      expect(
        await t.service.propose(
          'set_helplines',
          { numbers: 'call us anytime' },
          'bot',
          1,
          '',
        ),
      ).toMatchObject({
        ok: false,
        error: 'helpline_no_number',
        message: HELPLINE_NO_NUMBER,
      });
    });

    it('leaves replacing a confirmed number to an owner, on the card and again on Approve', async () => {
      const confirmed = {
        helplineNumbers: '9000012345',
        helplineSource: 'owner',
      };
      const editor = setup({ roles: [EDITOR], settings: confirmed });
      expect(
        await editor.service.propose(
          'set_helplines',
          { numbers: '02048602525' },
          'bot',
          1,
          'use 02048602525 instead',
        ),
      ).toMatchObject({
        ok: false,
        error: 'owner_only_loosen',
        message: OWNER_ONLY_LOOSEN_MESSAGE,
      });
      await expect(
        editor.service.apply(
          'bot',
          {
            tool: 'set_helplines',
            op: 'set',
            args: { numbers: '02048602525' },
          },
          1,
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'owner_only_loosen' }),
      });
      expect(loosensHelplines(confirmed, '9000012345\n02048602525')).toBe(
        false,
      );
      expect(loosensHelplines(confirmed, '')).toBe(true);
    });

    it('is not offered as a card on a live good bot', async () => {
      const t = setup({ live: true });
      expect(
        await t.service.propose(
          'set_helplines',
          { numbers: '14416' },
          'bot',
          1,
          '14416',
        ),
      ).toMatchObject({ ok: false, error: 'live_bot' });
    });
  });
});
