import { CostAlertKind } from '../../enum/billing.enum';
import { CostAlertService } from '../cost-alert.service';

/** FX2 M6: a rebuild that corrected balances alerts Ally like every cost alert. */
describe('CostAlertService: the nightly rebuild corrected balances (FX2 M6)', () => {
  const make = () => {
    const service = new CostAlertService({} as never, {} as never);
    const fire = jest.spyOn(service, 'fire').mockResolvedValue(true);
    return { service, fire };
  };

  it('raises one ledger_drift alert naming how many and the first few', async () => {
    const { service, fire } = make();
    await service.onLedgerDrift({
      drift: [
        {
          subject: 'account',
          id: 'acct-b',
          field: 'builder_spent',
          storedMicros: -1_000_000,
          fromRowsMicros: 0,
        },
        {
          subject: 'budget',
          id: 'bud-1',
          field: 'spent',
          storedMicros: 0,
          fromRowsMicros: 5_265.21,
        },
      ],
    });
    expect(fire).toHaveBeenCalledTimes(1);
    const [kind, key, , message, detail] = fire.mock.calls[0];
    expect(kind).toBe(CostAlertKind.LEDGER_DRIFT);
    expect(key).toBe('nightly-rebuild');
    expect(message).toContain('corrected 2 balances');
    expect(message).toContain(
      'account acct-b builder_spent: stored -1.000000 USD',
    );
    expect(detail).toMatchObject({ count: 2 });
  });

  it('says nothing when nothing was corrected', async () => {
    const { service, fire } = make();
    await service.onLedgerDrift({ drift: [] });
    expect(fire).not.toHaveBeenCalled();
  });
});
