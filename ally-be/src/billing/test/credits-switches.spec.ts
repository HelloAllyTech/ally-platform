import { LedgerService } from '../service/ledger.service';

/**
 * CR4 (decided 4 Dec): credits are the only limit, so they fail CLOSED. A missing
 * `assistant_credits` row means enforcement ON in every environment, production included; only a
 * row that says `enforcement: false` turns it off.
 */
describe('Credits switches fail closed (CR4)', () => {
  const env = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = env;
  });
  const ledgerWith = (query: jest.Mock) =>
    new LedgerService({ query } as never);

  it.each(['production', 'development', 'test'])(
    'no row in %s: enforcement and warning emails are on',
    async (nodeEnv) => {
      process.env.NODE_ENV = nodeEnv;
      const ledger = ledgerWith(jest.fn().mockResolvedValue([]));
      expect(await ledger.switches()).toEqual({
        enforcement: true,
        warningEmails: true,
      });
    },
  );

  it('an unreadable row keeps them on', async () => {
    process.env.NODE_ENV = 'production';
    const ledger = ledgerWith(jest.fn().mockRejectedValue(new Error('down')));
    expect((await ledger.switches()).enforcement).toBe(true);
  });

  it('only a row that says off turns enforcement off', async () => {
    process.env.NODE_ENV = 'production';
    const ledger = ledgerWith(
      jest.fn().mockResolvedValue([{ value: { enforcement: false } }]),
    );
    expect(await ledger.switches()).toEqual({
      enforcement: false,
      warningEmails: true,
    });
  });
});
