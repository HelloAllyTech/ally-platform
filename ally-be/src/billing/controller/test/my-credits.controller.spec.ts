import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MyCreditsController } from '../my-credits.controller';

/**
 * FX2 D2/D4 (decided 3 Dec): only the account that pays sees dollars and moves money. A co-owner
 * sees Enough / Running low / Used up and "Ask {creator} to add more."; editors, responders and
 * viewers don't see the budget; non-members get 404 as on every assistant route.
 */
describe('MyCreditsController: who sees and moves money (FX2 D2/D4)', () => {
  const CREATOR = 1;
  const CO_OWNER = 2;
  const EDITOR = 3;
  const OUTSIDER = 4;
  const BOT = '6d1a5366-cf34-4e82-bdc7-94d05fa6652c';

  const setup = () => {
    const roles: Record<number, string[]> = {
      [CREATOR]: ['owner'],
      [CO_OWNER]: ['owner'],
      [EDITOR]: ['editor'],
    };
    const access = {
      assertCan: jest.fn(async (_bot: string, _cap: string, userId: number) => {
        if (!roles[userId]) throw new NotFoundException();
      }),
      rolesOn: jest.fn(
        async (_bot: string, userId: number) => roles[userId] ?? [],
      ),
    };
    const ledger = {
      creditsFor: jest.fn().mockResolvedValue({ grantedUsd: 5 }),
      pausedForUser: jest.fn().mockResolvedValue([]),
      findAccount: jest.fn().mockResolvedValue(null),
      budgetView: jest
        .fn()
        .mockResolvedValue({ setAsideUsd: 2, remainingUsd: 0.3 }),
      budgetStatus: jest.fn().mockResolvedValue('running_low'),
      setBudget: jest.fn().mockResolvedValue({ clamped: false }),
      topUpBudget: jest.fn().mockResolvedValue({ clamped: false }),
      setUserLimits: jest.fn().mockResolvedValue({}),
    };
    const plans = { isCreator: jest.fn(async (id: number) => id === CREATOR) };
    const dataSource = {
      query: jest
        .fn()
        .mockResolvedValue([{ createdBy: CREATOR, creatorName: 'Asha' }]),
    };
    const moduleRef = { get: () => access };
    const controller = new MyCreditsController(
      ledger as never,
      moduleRef as never,
      plans as never,
      dataSource as never,
    );
    return { controller, ledger, plans };
  };
  const user = (id: number) => ({ id }) as never;

  it('the creator sees the budget in dollars and can top it up', async () => {
    const h = setup();
    expect(await h.controller.budget(BOT, user(CREATOR))).toEqual({
      setAsideUsd: 2,
      remainingUsd: 0.3,
    });
    await h.controller.topUp(BOT, { amountUsd: 1 }, user(CREATOR));
    expect(h.ledger.topUpBudget).toHaveBeenCalledWith(BOT, 1, CREATOR);
  });

  it('a co-owner sees the status and who to ask, with no amounts', async () => {
    const h = setup();
    const view = await h.controller.budget(BOT, user(CO_OWNER));
    expect(view).toEqual({
      readOnly: true,
      status: 'running_low',
      creatorName: 'Asha',
      askCreator: 'Ask Asha to add more.',
    });
    expect(JSON.stringify(view)).not.toMatch(/Usd|\$/);
  });

  it.each([
    [
      'top up',
      (c: MyCreditsController) =>
        c.topUp(BOT, { amountUsd: 1 }, user(CO_OWNER)),
    ],
    [
      'set the budget',
      (c: MyCreditsController) =>
        c.setBudget(BOT, { setAsideUsd: 1 }, user(CO_OWNER)),
    ],
    [
      'set per-person limits',
      (c: MyCreditsController) =>
        c.setUserLimits(BOT, {} as never, user(CO_OWNER)),
    ],
    [
      'read per-person limits',
      (c: MyCreditsController) => c.userLimits(BOT, user(CO_OWNER)),
    ],
  ])('a co-owner can’t %s: only the creator', async (_, act) => {
    const h = setup();
    await expect(act(h.controller)).rejects.toMatchObject({
      response: {
        errorCode: 'only_creator',
        message:
          "Only Asha can change this assistant's budget. Ask Asha to add more.",
      },
    });
    expect(h.ledger.topUpBudget).not.toHaveBeenCalled();
    expect(h.ledger.setBudget).not.toHaveBeenCalled();
    expect(h.ledger.setUserLimits).not.toHaveBeenCalled();
  });

  it('an editor sees no budget at all', async () => {
    const h = setup();
    await expect(h.controller.budget(BOT, user(EDITOR))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('someone not on the team gets 404, as on every assistant route', async () => {
    const h = setup();
    await expect(
      h.controller.budget(BOT, user(OUTSIDER)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('Plan and credits: the payer sees it in their own view; people added are refused', async () => {
    const h = setup();
    await h.controller.mine(user(CREATOR));
    expect(h.ledger.creditsFor).toHaveBeenCalledWith(CREATOR, {
      forOwner: true,
    });
    await expect(h.controller.mine(user(EDITOR))).rejects.toMatchObject({
      response: { errorCode: 'not_a_payer' },
    });
  });

  it('someone Ally gave an account to, before building anything, still sees their credits', async () => {
    const h = setup();
    h.ledger.findAccount.mockResolvedValue('acct-1');
    await expect(h.controller.mine(user(EDITOR))).resolves.toBeDefined();
  });
});
