import { recordedWebhook } from '../../test/fixtures/recorded';
import { parseQualityWarnings } from '../campaign-quality';

describe('WA-C quality warnings from the webhook', () => {
  it('reads a flag as a warning for that account', () => {
    expect(parseQualityWarnings(recordedWebhook('quality-flagged'))).toEqual([
      {
        wabaId: '102290129340398',
        field: 'phone_number_quality_update',
        event: 'FLAGGED',
        displayPhoneNumber: '919800000000',
      },
    ]);
  });

  it('ignores an upgrade, other fields and junk', () => {
    expect(parseQualityWarnings(recordedWebhook('quality-upgrade'))).toEqual(
      [],
    );
    expect(
      parseQualityWarnings(recordedWebhook('template-status-paused')),
    ).toEqual([]);
    expect(parseQualityWarnings(null)).toEqual([]);
    expect(parseQualityWarnings({ entry: [{ changes: 'x' }] })).toEqual([]);
  });

  it('reads an account restriction as a warning', () => {
    const body = {
      entry: [
        {
          id: 'waba-1',
          changes: [
            {
              field: 'account_update',
              value: { event: 'ACCOUNT_RESTRICTION' },
            },
          ],
        },
      ],
    };
    expect(parseQualityWarnings(body)).toMatchObject([
      {
        wabaId: 'waba-1',
        field: 'account_update',
        event: 'ACCOUNT_RESTRICTION',
      },
    ]);
  });
});
