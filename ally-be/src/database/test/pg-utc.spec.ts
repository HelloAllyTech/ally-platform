/**
 * FX20 J (TR-23): message times on the chat page were 5.5 hours early on a host in India. A
 * `timestamp` column filled by `now()` holds the UTC wall time; node-postgres read it as the
 * host's local time. Run here in India's zone, whatever the machine's own.
 */
describe('timestamp columns are UTC on every host (FX20 J)', () => {
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata';
  });
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it('the data sources load it', () => {
    jest.isolateModules(() => {
      require('../data-source');
      const { types } = require('pg');
      expect(types.getTypeParser(1114)('2026-12-21 08:40:00')).toEqual(
        new Date('2026-12-21T08:40:00Z'),
      );
    });
  });

  it('reads a time `now()` wrote as the instant it was written', () => {
    jest.isolateModules(() => {
      require('../pg-utc');
      const { types } = require('pg');
      const read = types.getTypeParser(1114);
      // Sent at 08:40Z, stored by now() in UTC: never 03:10Z.
      expect((read('2026-12-21 08:40:00.123456') as Date).toISOString()).toBe(
        '2026-12-21T08:40:00.123Z',
      );
      // A zone-aware column is unchanged.
      expect(
        (
          types.getTypeParser(1184)('2026-12-21 08:40:00+00') as Date
        ).toISOString(),
      ).toBe('2026-12-21T08:40:00.000Z');
      expect(read('infinity')).toBe(Infinity);
    });
  });

  it('writes a Date as UTC, so it reads back the same', () => {
    jest.isolateModules(() => {
      require('../pg-utc');
      const { prepareValue } = require('pg/lib/utils');
      const { types } = require('pg');
      const sent = new Date('2026-12-21T08:40:00Z');
      const written = String(prepareValue(sent));
      expect(written).toBe('2026-12-21T08:40:00.000+00:00');
      // Postgres keeps a `timestamp` column's wall time and drops the offset.
      const stored = written.slice(0, 23).replace('T', ' ');
      expect(types.getTypeParser(1114)(stored)).toEqual(sent);
    });
  });
});
