import { ChatbotMemberRole } from '../../enum/chatbot.enum';
import { ROLE_CAPABILITIES } from '../chatbot-roles';
import { allowedActionsOf, toolsAllowed } from './action-catalogue';

const facts = (
  role: ChatbotMemberRole,
  extra: { isCreator?: boolean; costLocked?: boolean } = {},
) =>
  allowedActionsOf({
    capabilities: ROLE_CAPABILITIES[role],
    role,
    isCreator: extra.isCreator ?? false,
    costLocked: extra.costLocked ?? false,
  });

describe('AF1 action catalogue', () => {
  it('gives an editor settings but not money, people or going live', () => {
    const a = facts(ChatbotMemberRole.EDITOR);
    expect(a.allowed).toEqual(
      expect.arrayContaining(['bot.read', 'field.write', 'cost.write']),
    );
    expect(a.denied['limit.set']).toEqual({
      reason: 'creator_only',
      who: 'creator',
    });
    expect(a.denied['team.manage']?.reason).toBe('role');
    expect(a.denied.publish?.reason).toBe('role');
  });

  it('leaves going live and the terms to the owner by hand', () => {
    const a = facts(ChatbotMemberRole.OWNER, { isCreator: true });
    expect(a.allowed).toContain('limit.set');
    expect(a.denied.publish).toEqual({ reason: 'by_hand', who: 'owner' });
  });

  it('applies the cost lock to editors only', () => {
    expect(
      facts(ChatbotMemberRole.EDITOR, { costLocked: true }).denied[
        'cost.write'
      ],
    ).toEqual({ reason: 'cost_locked', who: 'owner' });
    expect(
      facts(ChatbotMemberRole.OWNER, { costLocked: true }).allowed,
    ).toContain('cost.write');
  });

  it('gives a viewer only the look tools', () => {
    const a = facts(ChatbotMemberRole.VIEWER);
    expect(
      toolsAllowed(['read_bot', 'get_usage', 'set_field', 'undo_change'], a),
    ).toEqual(['read_bot', 'get_usage']);
  });
});
