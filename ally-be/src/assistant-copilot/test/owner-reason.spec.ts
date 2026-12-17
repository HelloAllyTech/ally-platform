import { OWNER_REASON, ownerReason } from '../config/owner-reason';
import { AssistantCopilotActionsService } from '../service/assistant-copilot-actions.service';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';

/**
 * FX15 B-C14: the card and the history said "The author gave the opening hours" and "something
 * the assistant knows". A tool's `reason` is read by the owner: every tool asks for it in one
 * field that says so, and a reason that still talks about them is not kept.
 */
const present = new Proxy({}, { get: () => () => [] });

const toolsService = (): AssistantCopilotToolsService => {
  const actions = new (AssistantCopilotActionsService as unknown as new (
    ...args: unknown[]
  ) => AssistantCopilotActionsService)(
    ...Array.from({ length: 20 }, () => present),
  );
  const tools = new (AssistantCopilotToolsService as unknown as new (
    ...args: unknown[]
  ) => AssistantCopilotToolsService)(
    ...Array.from({ length: 20 }, () => present),
  );
  Object.assign(tools as object, { actions });
  return tools;
};

describe('A reason the owner reads (FX15 B-C14)', () => {
  it.each([
    'The author gave the opening hours exactly.',
    'The author said who the service is for.',
    'Added something the assistant knows about fees.',
    'Set from the author’s own words.',
  ])('not kept: "%s"', (reason) => {
    expect(ownerReason(reason)).toBeNull();
  });

  it.each([
    'You gave the opening hours exactly.',
    'So your good bot gives the fee for the first session.',
    'Authorised by you for the history.',
  ])('kept: "%s"', (reason) => {
    expect(ownerReason(reason)).toBe(reason);
  });

  it('every free-text reason a tool asks for is the owner’s line', () => {
    const tools = toolsService();
    const loose: string[] = [];
    for (const interview of [false, true]) {
      for (const book of [false, true]) {
        for (const d of tools.definitions({ interview, book })) {
          const reason = d.input_schema?.properties?.reason;
          // The refusal's reason is a fixed choice, not words.
          if (reason && !reason.enum && reason !== OWNER_REASON)
            loose.push(d.name);
        }
      }
    }
    expect(loose).toEqual([]);
  });

  it('a tool call keeps the change and drops a reason about the owner', () => {
    const tools = toolsService() as unknown as {
      withOwnerReason: (
        name: string,
        input: Record<string, unknown>,
      ) => Record<string, unknown>;
    };
    expect(
      tools.withOwnerReason('change_setting', {
        field: 'greeting',
        value: 'Hi',
        reason: 'The author gave the greeting.',
      }),
    ).toEqual({ field: 'greeting', value: 'Hi', reason: undefined });
    expect(
      tools.withOwnerReason('change_setting', {
        field: 'greeting',
        reason: 'You gave the greeting.',
      }).reason,
    ).toBe('You gave the greeting.');
    // A refusal's reason is a code, never touched.
    expect(
      tools.withOwnerReason('refuse', { reason: 'crisis_floor' }).reason,
    ).toBe('crisis_floor');
  });
});
