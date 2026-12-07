import { BadRequestException } from '@nestjs/common';
import { SendMediaTool } from '../send-media.tool';

const CONVERSATION = '6c1f3a52-1b1e-4c55-9d6c-6a8a2f1f3e01';
const ctx = (conversationId = CONVERSATION) => ({
  chatbotId: 'bot-1',
  conversationId,
  runId: 'run-1',
  contactId: null,
});
const MAP = {
  ref: 'mabcd1',
  id: 'media-1',
  kind: 'image' as const,
  title: 'Map to the clinic',
  sendWhen: 'someone asks where we are',
};

function setup(opts: {
  atRisk?: boolean;
  attachedEarlier?: boolean;
  sentBefore?: boolean;
  item?: typeof MAP | null;
}) {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FROM tool_runs')) return opts.attachedEarlier ? [{}] : [];
    return opts.atRisk ? [{}] : [];
  });
  const library = {
    resolveRef: jest.fn(async () => ({
      item: opts.item === undefined ? MAP : opts.item,
      offered: [MAP],
    })),
    sentIn: jest.fn(async () => Boolean(opts.sentBefore)),
  };
  const tool = new SendMediaTool({ query } as never, library as never);
  return { tool, library, query };
}

describe('send_media (MM1)', () => {
  describe('parse', () => {
    const { tool } = setup({});
    it('takes a reference and an optional asked_again', () => {
      expect(tool.parse({ ref: ' MABCD1 ' })).toEqual({
        ref: 'mabcd1',
        askedAgain: false,
      });
      expect(tool.parse({ ref: 'mabcd1', asked_again: true })).toEqual({
        ref: 'mabcd1',
        askedAgain: true,
      });
    });
    it.each([
      [{}],
      [{ ref: '' }],
      [{ ref: 'map' }],
      [{ ref: 'mabcd1', url: 'https://evil' }],
      [{ ref: 'mabcd1', media_id: 'other-bot-file' }],
    ])('refuses %p', (input) => {
      expect(() => tool.parse(input as never)).toThrow(BadRequestException);
    });
  });

  it('attaches an offered item, saying so in the approved words', async () => {
    const { tool } = setup({});
    await expect(
      tool.run(ctx(), { ref: 'mabcd1', askedAgain: false }),
    ).resolves.toEqual({
      ok: true,
      result: {
        media_id: 'media-1',
        title: 'Map to the clinic',
        kind: 'image',
        will_send: true,
        message:
          'Attached "Map to the clinic". It is sent just after your reply.',
      },
    });
  });

  it("refuses a reference it wasn't offered, listing what it can send", async () => {
    const { tool } = setup({ item: null });
    await expect(
      tool.run(ctx(), { ref: 'mffff', askedAgain: false }),
    ).resolves.toEqual({
      ok: false,
      error: 'no_such_item',
      result: {
        message:
          'There is no file mffff. You can send: mabcd1 "Map to the clinic".',
      },
    });
  });

  it('refuses a second file in the same reply', async () => {
    const { tool } = setup({ attachedEarlier: true });
    await expect(
      tool.run(ctx(), { ref: 'mabcd1', askedAgain: false }),
    ).resolves.toMatchObject({
      ok: false,
      error: 'already_attached',
    });
  });

  it('refuses a file already sent in this conversation, unless asked again', async () => {
    const { tool } = setup({ sentBefore: true });
    await expect(
      tool.run(ctx(), { ref: 'mabcd1', askedAgain: false }),
    ).resolves.toMatchObject({
      ok: false,
      error: 'already_sent',
      result: {
        message:
          '"Map to the clinic" was already sent in this conversation. Don\'t send it again unless they ask for it again.',
      },
    });
    await expect(
      tool.run(ctx(), { ref: 'mabcd1', askedAgain: true }),
    ).resolves.toMatchObject({
      ok: true,
    });
  });

  it('refuses anything to someone flagged at risk, before looking at the library', async () => {
    const { tool, library } = setup({ atRisk: true });
    await expect(
      tool.run(ctx(), { ref: 'mabcd1', askedAgain: false }),
    ).resolves.toMatchObject({
      ok: false,
      error: 'not_now',
    });
    expect(library.resolveRef).not.toHaveBeenCalled();
  });

  it("tests Try it's unpublished changes", async () => {
    const { tool, library } = setup({});
    await tool.run(ctx('preview-6c1f3a52-1b1e-4c55-9d6c-6a8a2f1f3e01'), {
      ref: 'mabcd1',
      askedAgain: false,
    });
    expect(library.resolveRef).toHaveBeenCalledWith('bot-1', 'mabcd1', {
      draft: true,
    });
  });
});
